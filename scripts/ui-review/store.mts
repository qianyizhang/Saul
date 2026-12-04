import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorCode, isRecord } from '../../apps/saul/shared/model/value.mts';
import { runCommand } from '../setup.mts';
import { describeCapture, sharedAnswer } from './catalog.mts';
import { surfaceId, variantId } from './model.mts';
import type {
  Dimensions,
  Frame,
  Manifest,
  ReviewImage,
  ReviewRun,
  Revision,
  Scope,
} from './model.mts';

const encoder = fileURLToPath(new URL('encode.py', import.meta.url));
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

export type Capture = {
  scope: Scope;
  name: string;
  path: string;
  expectedHash?: string;
  measured?: { viewport: Dimensions; pixelRatio: number };
};
type Encoding = Omit<Frame, 'variant' | 'run' | 'source' | 'revision' | 'capturedAt'> &
  Omit<ReviewImage, 'path'>;

export function emptyManifest(): Manifest {
  return {
    version: 1,
    cases: [structuredClone(sharedAnswer)],
    variants: {},
    frames: {},
    images: {},
    before: {},
    after: {},
    runs: {},
    promotions: [],
    legacy: null,
  };
}

export async function readManifest(directory: string): Promise<Manifest> {
  try {
    const data: unknown = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    if (
      !isRecord(data) ||
      data.version !== 1 ||
      !Array.isArray(data.cases) ||
      !['variants', 'frames', 'images', 'before', 'after', 'runs'].every((key) =>
        isRecord(data[key]),
      ) ||
      !Array.isArray(data.promotions)
    ) {
      throw new Error('Unsupported or damaged UI Review manifest.');
    }
    return data as Manifest;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return emptyManifest();
    throw error;
  }
}

export async function writeAtomic(directory: string, name: string, contents: string) {
  const temporary = join(directory, `.${name}-${randomUUID()}`);
  try {
    await writeFile(temporary, contents, { flag: 'wx' });
    await rename(temporary, join(directory, name));
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function publish(directory: string, manifest: Manifest) {
  await writeAtomic(directory, 'manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}

// The fingerprint describes the checkout at producer start, including local edits.
export async function sourceRevision(root: string): Promise<Revision> {
  const git = (args: string[]) => runCommand('git', args, { cwd: root, capture: true });
  const [commit, patch, untracked] = await Promise.all([
    git(['rev-parse', 'HEAD']),
    git(['diff', '--no-ext-diff', '--binary', 'HEAD']),
    runCommand('git', ['ls-files', '--others', '--exclude-standard', '-z'], {
      cwd: root,
      capture: true,
      trimOutput: false,
    }),
  ]);
  const paths = untracked.split('\0').filter(Boolean);
  // Git accepts C-quoted lines on stdin, including paths containing newlines.
  const extra = paths.length
    ? await runCommand('git', ['hash-object', '--stdin-paths'], {
        cwd: root,
        capture: true,
        input: paths
          .map(
            (file) =>
              '"' +
              file.replace(/[\\"\n\r]/g, (character) => {
                if (character === '\n') return '\\n';
                if (character === '\r') return '\\r';
                return '\\' + character;
              }) +
              '"\n',
          )
          .join(''),
      })
    : '';
  return { commit, worktree: patch || extra ? hash(JSON.stringify([patch, paths, extra])) : null };
}

export async function encodeReady() {
  await runCommand('python3', [encoder], { capture: true });
}

export async function importCaptures(
  root: string,
  directory: string,
  manifest: Manifest,
  run: string,
  captures: Capture[],
  revision: Revision | null,
  capturedAt: string | null,
) {
  const prepared = captures.map((capture) => ({
    capture,
    ...describeCapture(capture.scope, capture.name),
  }));
  const ids = prepared.map(({ variant }) => variantId(variant));
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const errors: { capture: Capture; message: string }[] = [];
  const unique = prepared.filter(({ capture, variant }, index) => {
    if (counts.get(ids[index]) === 1) return true;
    errors.push({ capture, message: `Ambiguous capture for ${variantId(variant)}.` });
    return false;
  });
  if (!unique.length) return { imported: [], errors };
  const images = join(directory, 'images');
  await mkdir(images, { recursive: true });
  const request = join(directory, `.encode-${randomUUID()}.json`);
  let encoded: (Encoding | { error: string })[];
  try {
    await writeFile(
      request,
      JSON.stringify(
        unique.map(({ capture, viewport }) => ({
          path: capture.path,
          expectedHash: capture.expectedHash,
          app: capture.scope.app,
          viewport: capture.measured?.viewport ?? viewport,
          pixelRatio: capture.measured?.pixelRatio,
        })),
      ),
      { flag: 'wx' },
    );
    encoded = JSON.parse(
      await runCommand('python3', [encoder, request, images], { capture: true }),
    );
    if (encoded.length !== unique.length) throw new Error('Incomplete WebP encoder response.');
  } finally {
    await rm(request, { force: true });
  }

  const imported: Capture[] = [];
  for (const [index, { capture, reviewCase, page, variant }] of unique.entries()) {
    const result = encoded[index];
    if ('error' in result) {
      errors.push({ capture, message: result.error });
      continue;
    }
    const { image, bytes, width, height, ...source } = result;
    const id = variantId(variant);
    const frame = hash(`${run}\n${id}\n${image}`);
    let entry = manifest.cases.find(({ id }) => id === reviewCase.id);
    if (!entry) {
      entry = { ...reviewCase, pages: [] };
      manifest.cases.push(entry);
    }
    if (!entry.pages.some(({ id }) => id === page.id)) entry.pages.push(page);
    entry.pages.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, 'en'));
    manifest.variants[id] = variant;
    manifest.images[image] = { path: `images/${image}.webp`, bytes, width, height };
    manifest.frames[frame] = {
      ...source,
      variant: id,
      run,
      image,
      revision,
      capturedAt,
      source: relative(root, capture.path),
    };
    manifest.after[id] = frame;
    manifest.before[id] ??= frame;
    imported.push(capture);
  }
  return { imported, errors };
}

export function promote(manifest: Manifest, surfaces: Scope[]) {
  const selected = new Set(surfaces.map(surfaceId));
  let count = 0;
  for (const [id, frame] of Object.entries(manifest.after)) {
    if (!selected.has(surfaceId(manifest.variants[id])) || manifest.before[id] === frame) continue;
    manifest.before[id] = frame;
    count++;
  }
  if (count) manifest.promotions.push({ at: new Date().toISOString(), surfaces, count });
  return count;
}

export function reportInterrupted(manifest: Manifest) {
  let count = 0;
  for (const run of Object.values(manifest.runs)) {
    if (run.finishedAt) continue;
    for (const scope of run.scopes.filter(({ status }) => status === 'pending')) {
      scope.status = 'interrupted';
      scope.error = 'Capture stopped before this surface was published.';
      count++;
    }
    run.finishedAt = new Date().toISOString();
  }
  return count;
}

export function startRun(
  manifest: Manifest,
  runId: string,
  kind: ReviewRun['kind'],
  scopes: Scope[],
  revision: Revision | null,
) {
  const run: ReviewRun = {
    kind,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    revision,
    scopes: scopes.map((scope) => ({ ...scope, status: 'pending', count: 0 })),
  };
  manifest.runs[runId] = run;
  return run;
}
