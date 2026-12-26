import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorCode, isRecord } from '../apps/saul/shared/model/value.mts';
import { browserSurfaces, nativeSurfaces } from './ui-review/catalog.mts';
import { serve, viewerURL } from './ui-review/server.mts';
import {
  encodeReady,
  importCaptures,
  promote,
  publish,
  readManifest,
  reportInterrupted,
  sourceRevision,
  startRun,
} from './ui-review/store.mts';
import type { Capture } from './ui-review/store.mts';
import type { App, Manifest, ReviewRun, Scope } from './ui-review/model.mts';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, '.artifacts/shared/screenshots');
const lock = join(directory, '.capture');
const apps = ['saul', 'ez'] as const;
let interruption: NodeJS.Signals | undefined;
let activeProducer: number | undefined;

function interrupt(signal: NodeJS.Signals) {
  interruption = signal;
  if (!activeProducer) return;
  try {
    process.kill(-activeProducer, signal);
  } catch (error) {
    if (errorCode(error) !== 'ESRCH') throw error;
  }
}

function runProducer(program: string, args: string[], cwd: string, env = {}) {
  return new Promise<string | undefined>((resolve) => {
    if (interruption) return resolve(`Interrupted by ${interruption}.`);
    const child = spawn(program, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: 'inherit',
      detached: true,
    });
    activeProducer = child.pid;
    child.once('error', (error) => {
      activeProducer = undefined;
      resolve(error.message);
    });
    child.once('close', (code, signal) => {
      if (activeProducer === child.pid) activeProducer = undefined;
      resolve(code === 0 ? undefined : `${program} stopped (${signal ?? code}).`);
    });
  });
}

async function takeLock() {
  await mkdir(directory, { recursive: true });
  const ticket = `${lock}-${randomUUID()}`;
  try {
    await writeFile(
      ticket,
      JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }),
      { flag: 'wx' },
    );
    await link(ticket, lock);
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') throw error;
    throw new Error(
      `Screenshot capture is active or was interrupted. Use make ss SURFACE=recover to check ${lock}.`,
      { cause: error },
    );
  } finally {
    await rm(ticket, { force: true });
  }
}

async function releaseStaleLock() {
  const guard = `${lock}-recovery`;
  await mkdir(guard);
  try {
    let pid: number;
    try {
      ({ pid } = JSON.parse(await readFile(lock, 'utf8')));
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return;
      if (errorCode(error) === 'EISDIR')
        throw new Error(
          `The old gallery left a lock directory at ${lock}. Follow the legacy recovery instructions in docs/artifacts.md.`,
          { cause: error },
        );
      throw error;
    }
    if (!Number.isSafeInteger(pid) || pid < 1)
      throw new Error(`Unreadable capture owner in ${lock}.`);
    try {
      process.kill(pid, 0);
      throw new Error(`Capture process ${pid} is still active.`);
    } catch (error) {
      if (errorCode(error) !== 'ESRCH') throw error;
    }
    await unlink(lock);
  } finally {
    await rm(guard, { recursive: true });
  }
}

async function pngFiles(path: string) {
  try {
    const entries = await readdir(path, { recursive: true, withFileTypes: true });
    return entries
      .filter(
        (entry) =>
          entry.isFile() && entry.name.endsWith('.png') && !/^page-\d+\.png$/.test(entry.name),
      )
      .sort((a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name), 'en'));
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
    return [];
  }
}

type PlaywrightSuite = {
  file?: string;
  suites?: PlaywrightSuite[];
  specs?: { tests: { status: string }[] }[];
};

async function failedSpecs(directory: string, expected: string[]) {
  const report: { suites: PlaywrightSuite[]; errors?: unknown[] } = JSON.parse(
    await readFile(join(directory, 'results.json'), 'utf8'),
  );
  if (report.errors?.length) return new Set(expected);
  const failures = new Set(expected);
  for (const { file, suites, specs } of report.suites) {
    if (!file) continue;
    const statuses = [...(specs ?? [])].flatMap(({ tests }) => tests.map(({ status }) => status));
    const nested = [...(suites ?? [])];
    while (nested.length) {
      const suite = nested.pop()!;
      nested.push(...(suite.suites ?? []));
      for (const spec of suite.specs ?? [])
        statuses.push(...spec.tests.map(({ status }) => status));
    }
    if (
      statuses.includes('expected') &&
      statuses.every((status) => status === 'expected' || status === 'skipped')
    ) {
      failures.delete(basename(file, '.spec.ts'));
    }
  }
  return failures;
}

async function panelBounds(path: string): Promise<Capture['measured']> {
  const data: unknown = JSON.parse(await readFile(path + '.json', 'utf8'));
  if (!isRecord(data) || !isRecord(data.viewport)) throw new Error('Missing side panel viewport.');
  const { width, height } = data.viewport;
  const { pixelRatio } = data;
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    typeof pixelRatio !== 'number' ||
    ![width, height, pixelRatio].every((value) => Number.isFinite(value) && value > 0)
  ) {
    throw new Error('Invalid side panel viewport.');
  }
  return { viewport: { width, height }, pixelRatio };
}

async function captureApp(app: App, runId: string, run: ReviewRun, manifest: Manifest) {
  const scopes = run.scopes.filter((scope) => scope.app === app);
  const source = join(root, app === 'saul' ? '.artifacts/saul/e2e' : '.artifacts/ez', runId);
  const evidence = relative(root, source);
  for (const scope of scopes) scope.source = evidence;
  const issues = new Map<string, string[]>();
  const issue = (surface: string, error: string) =>
    issues.set(surface, [...(issues.get(surface) ?? []), error]);

  const started = new Date().toISOString();
  const revision = await sourceRevision(root);
  const captures: Capture[] = [];
  if (app === 'saul') {
    const selected = browserSurfaces.filter(({ id }) =>
      scopes.some(({ surface }) => surface === id),
    );
    const specs = [...new Set<string>(selected.flatMap(({ specs }) => [...specs]))];
    const error = await runProducer(
      'pnpm',
      [
        'test:e2e',
        ...specs.map((spec) => `tests/e2e/${spec}.spec.ts`),
        '--grep',
        selected.map(({ id }) => `@capture-${id}\\b`).join('|'),
      ],
      root,
      { SAUL_TEST_RUN: runId, SAUL_CAPTURE_REVIEW: '1', SAUL_JSON_REPORT_ONLY: '1', HEADED: '' },
    );
    const failed = error
      ? await failedSpecs(source, specs).catch(() => new Set(specs))
      : new Set<string>();
    if (error && !failed.size) for (const spec of specs) failed.add(spec);
    const files = await pngFiles(join(source, 'results'));
    for (const { id, specs, files: declared } of selected) {
      const missing = new Set(declared.keys());
      const bad = specs.filter((spec) => failed.has(spec));
      if (bad.length) issue(id, `Fixtures failed or did not finish: ${bad.join(', ')}. ${error}`);
      for (const { name, parentPath } of files) {
        const spec = declared.get(name);
        if (spec && !failed.has(spec) && basename(parentPath).startsWith(spec + '-')) {
          missing.delete(name);
          const path = join(parentPath, name);
          let measured: Capture['measured'];
          if (id === 'side-panel') {
            try {
              measured = await panelBounds(path);
            } catch (error) {
              issue(id, `${name}: ${error instanceof Error ? error.message : String(error)}`);
              continue;
            }
          }
          captures.push({ scope: { app, surface: id }, name, path, measured });
        }
      }
      for (const name of missing) {
        if (!failed.has(declared.get(name)!)) issue(id, 'Missing declared capture: ' + name);
      }
    }
  } else {
    await mkdir(source, { recursive: true });
    const error = await runProducer(
      'bash',
      ['scripts/preview.sh', '--capture', source, scopes.length > 1 ? 'all' : scopes[0].surface],
      join(root, 'apps/ez'),
    );
    for (const { surface } of scopes) {
      if (error) issue(surface, `Native preview did not finish. ${error}`);
      const missing = new Set(nativeSurfaces.find(({ id }) => id === surface)!.files);
      for (const { name, parentPath } of await pngFiles(join(source, surface))) {
        missing.delete(name);
        captures.push({ scope: { app, surface }, name, path: join(parentPath, name) });
      }
      if (!error && missing.size)
        issue(surface, 'Missing declared captures: ' + [...missing].join(', '));
    }
  }
  if (interruption) {
    reportInterrupted(manifest);
    return;
  }
  const endRevision = await sourceRevision(root);
  const sourceChanged =
    revision.commit !== endRevision.commit || revision.worktree !== endRevision.worktree;
  const { imported, errors } = await importCaptures(
    root,
    directory,
    manifest,
    runId,
    captures,
    revision,
    started,
  );
  for (const { capture, message } of errors)
    issue(capture.scope.surface, `${capture.name}: ${message}`);
  for (const scope of scopes) {
    if (sourceChanged) scope.sourceChanged = true;
    scope.count = imported.filter(({ scope: { surface } }) => surface === scope.surface).length;
    const messages = issues.get(scope.surface);
    if (messages?.length || !scope.count) {
      scope.status = 'failed';
      scope.error = messages?.join(' ') ?? 'The fixture produced no review images.';
      console.error(`${app}/${scope.surface}: ${scope.error} Raw evidence: ${source}`);
    } else {
      scope.status = 'complete';
    }
  }
}

async function main(app: string, selection: string, promotion: boolean) {
  if (app !== 'all' && !apps.some((value) => value === app)) {
    throw new Error('APP must be all, saul, or ez.');
  }
  const allowed = (candidate: App) => app === 'all' || app === candidate;
  if (!promotion && selection === 'list') {
    if (allowed('saul')) console.log('Saul:', browserSurfaces.map(({ id }) => id).join(', '));
    if (allowed('ez')) console.log('EZ:', nativeSurfaces.map(({ id }) => id).join(', '));
    return;
  }
  if (!promotion && selection === 'view') return serve(directory);

  const scopes: Scope[] = [
    ...(allowed('saul')
      ? browserSurfaces.map(({ id }) => ({ app: 'saul' as const, surface: id }))
      : []),
    ...(allowed('ez') ? nativeSurfaces.map(({ id }) => ({ app: 'ez' as const, surface: id })) : []),
  ].filter(({ surface }) => selection === 'all' || surface === selection);
  const recovery = !promotion && selection === 'recover';
  if (!scopes.length && !recovery) {
    throw new Error('Unknown surface for this APP. Run make ss SURFACE=list.');
  }
  if (recovery) await releaseStaleLock();
  await takeLock();
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  try {
    const manifest = await readManifest(directory);
    const interrupted = reportInterrupted(manifest);
    if (interrupted) await publish(directory, manifest);
    if (recovery) {
      console.log(`Recovered UI Review. ${interrupted} unfinished surface(s) marked interrupted.`);
      return;
    }
    if (!promotion) await encodeReady();
    if (promotion) {
      const count = promote(manifest, scopes);
      if (count) await publish(directory, manifest);
      console.log(`Promoted ${count} After frame(s) to Before.`);
    } else {
      const runId = `review-${randomUUID()}`;
      const run = startRun(manifest, runId, 'capture', scopes, await sourceRevision(root));
      await publish(directory, manifest);
      for (const candidate of apps) {
        if (interruption) break;
        if (!scopes.some(({ app }) => app === candidate)) continue;
        try {
          await captureApp(candidate, runId, run, manifest);
        } catch (error) {
          for (const scope of run.scopes.filter(({ app }) => app === candidate)) {
            scope.status = 'failed';
            scope.error = error instanceof Error ? error.message : String(error);
          }
          console.error(error);
        }
        await publish(directory, manifest);
      }
      if (interruption) reportInterrupted(manifest);
      run.finishedAt = new Date().toISOString();
      await publish(directory, manifest);
      if (interruption || run.scopes.some(({ status }) => status !== 'complete')) {
        process.exitCode = interruption === 'SIGINT' ? 130 : interruption === 'SIGTERM' ? 143 : 1;
      }
    }
    console.log(`UI Review: ${viewerURL()} (start with make ss SURFACE=view)`);
    console.log(`Manifest: ${join(directory, 'manifest.json')}`);
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    await unlink(lock);
  }
}

try {
  if (!['', '0', '1'].includes(process.env.PROMOTE ?? ''))
    throw new Error('PROMOTE must be 0 or 1.');
  await main(process.argv[2] ?? 'all', process.argv[3] ?? 'all', process.env.PROMOTE === '1');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
