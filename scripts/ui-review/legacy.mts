import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { errorCode, isRecord } from '../../apps/saul/shared/model/value.mts';
import { browserSurfaces, nativeSurfaces } from './catalog.mts';
import { importCaptures, startRun, writeAtomic } from './store.mts';
import type { Capture } from './store.mts';
import type { Manifest } from './model.mts';

const legacyPath = 'legacy.html';
const baselinePattern = /<script type="application\/json" id="baseline">([^<]*)<\/script>/;

async function legacyGallery(directory: string) {
  for (const name of [legacyPath, 'index.html']) {
    try {
      const html = await readFile(join(directory, name), 'utf8');
      const data = baselinePattern.exec(html);
      if (!data) continue;
      const index: unknown = JSON.parse(data[1]);
      if (!isRecord(index)) throw new Error('Invalid legacy screenshot index.');
      if (name !== legacyPath) await writeAtomic(directory, legacyPath, html);
      return index;
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
    }
  }
  return null;
}

export async function migrateLegacy(root: string, directory: string, manifest: Manifest) {
  if (manifest.legacy) return;
  const index = await legacyGallery(directory);
  if (!index) return;
  const skipped: string[] = [];
  const captures: Capture[] = [];
  for (const [key, expectedHash] of Object.entries(index)) {
    const [surface, stem, extra] = key.split('/');
    if (key === 'side-panel/annotation-typing') {
      skipped.push(
        key +
          ': original gallery assigned an in-page capture to the side panel; retained in the archive.',
      );
      continue;
    }
    const app = browserSurfaces.some(({ id }) => id === surface)
      ? 'saul'
      : nativeSurfaces.some(({ id }) => id === surface)
        ? 'ez'
        : null;
    if (
      !app ||
      extra !== undefined ||
      !stem ||
      !/^[\w-]+$/.test(stem) ||
      typeof expectedHash !== 'string' ||
      !/^[a-f\d]{64}$/.test(expectedHash)
    ) {
      skipped.push(key);
      continue;
    }
    captures.push({
      scope: { app, surface },
      name: `${stem}.png`,
      path: join(directory, 'images', `${expectedHash}.png`),
      expectedHash,
    });
  }
  const run = startRun(manifest, 'legacy', 'legacy', [], null);
  const { imported, errors } = await importCaptures(
    root,
    directory,
    manifest,
    'legacy',
    captures,
    null,
    null,
  );
  for (const { capture, message } of errors)
    skipped.push(`${capture.scope.surface}/${capture.name}: ${message}`);
  manifest.legacy = { path: legacyPath, imported: imported.length, skipped };
  run.finishedAt = new Date().toISOString();
  console.log(
    `Legacy gallery: ${imported.length} frame(s) imported, ${skipped.length} skipped. Original at ${join(directory, legacyPath)}.`,
  );
}
