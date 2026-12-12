import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanArtifacts } from '../scripts/clean-artifacts.mts';
import { emptyManifest, publish, startRun } from '../scripts/ui-review/store.mts';

let root: string;
let artifacts: string;
const log = () => {};

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'artifact-cleanup-'));
  execFileSync('git', ['init', '--quiet', root]);
  artifacts = path.join(root, '.artifacts');
  await mkdir(path.join(artifacts, 'run'), { recursive: true });
  await writeFile(path.join(artifacts, 'run', 'trace.zip'), 'diagnostics');
  await mkdir(path.join(root, '.output'));
  await writeFile(path.join(root, '.output', 'installed'), 'keep');
});
afterEach(async () => rm(root, { recursive: true, force: true }));

it('previews by default and deletes only artifact contents on apply', async () => {
  await cleanArtifacts(root, { log });
  expect(await readFile(path.join(artifacts, 'run', 'trace.zip'), 'utf8')).toBe('diagnostics');
  await cleanArtifacts(root, { apply: true, log });
  expect(await readdir(artifacts)).toEqual([]);
  expect(await readFile(path.join(root, '.output', 'installed'), 'utf8')).toBe('keep');
});

it('unlinks nested symlinks without traversing their targets', async () => {
  await symlink(path.join(root, '.output'), path.join(artifacts, 'external'));
  await cleanArtifacts(root, { apply: true, log });
  expect(await readFile(path.join(root, '.output', 'installed'), 'utf8')).toBe('keep');
});

it('never follows a symlink when checking the UI Review lock', async () => {
  await symlink(path.join(root, '.output'), path.join(artifacts, 'shared'));
  await expect(cleanArtifacts(root, { apply: true, log })).rejects.toThrow('real directory');
  expect(await readFile(path.join(artifacts, 'run', 'trace.zip'), 'utf8')).toBe('diagnostics');
});

it('refuses a symlink at the cleanup root', async () => {
  await rm(artifacts, { recursive: true });
  await symlink(path.join(root, '.output'), artifacts);
  await expect(cleanArtifacts(root, { apply: true, log })).rejects.toThrow('real directory');
  expect(await readFile(path.join(root, '.output', 'installed'), 'utf8')).toBe('keep');
});

it('refuses tracked artifacts before deleting anything', async () => {
  execFileSync('git', ['add', '.artifacts'], { cwd: root });
  await expect(cleanArtifacts(root, { apply: true, log })).rejects.toThrow('tracked files');
  expect(await readFile(path.join(artifacts, 'run', 'trace.zip'), 'utf8')).toBe('diagnostics');
});

it('accepts an absent artifact directory', async () => {
  await rm(artifacts, { recursive: true });
  await expect(cleanArtifacts(root, { apply: true, log })).resolves.toBeUndefined();
});

it('selects only named browser runs and protects historical UI Review sources', async () => {
  const runs = path.join(artifacts, 'saul/e2e');
  const review = path.join(artifacts, 'shared/screenshots');
  const spent = path.join(runs, 'spent');
  const retained = path.join(runs, 'retained');
  await mkdir(spent, { recursive: true });
  await mkdir(retained);
  await mkdir(review, { recursive: true });
  const manifest = emptyManifest();
  const capture = startRun(manifest, 'past', 'capture', [{ app: 'saul', surface: 'popup' }], null);
  capture.scopes[0]!.source = '.artifacts/saul/e2e/retained';
  await publish(review, manifest);

  await cleanArtifacts(root, { log, browserRuns: ['spent'] });
  expect(await readdir(runs)).toContain('spent');
  await expect(
    cleanArtifacts(root, { log, apply: true, browserRuns: ['spent', 'retained'] }),
  ).rejects.toThrow('UI Review references');
  await expect(
    cleanArtifacts(root, { log, apply: true, browserRuns: ['RETAINED'] }),
  ).rejects.toThrow('exact name');
  expect(await readdir(runs)).toContain('spent');
  await cleanArtifacts(root, { log, apply: true, browserRuns: ['spent'] });
  expect(await readdir(runs)).toEqual(['retained']);
  expect(await readdir(review)).toEqual(['manifest.json']);
});

it('refuses selected cleanup during capture or through a symlink', async () => {
  const runs = path.join(artifacts, 'saul/e2e');
  const review = path.join(artifacts, 'shared/screenshots');
  await mkdir(runs, { recursive: true });
  await mkdir(review, { recursive: true });
  await symlink(path.join(root, '.output'), path.join(runs, 'alias'));
  await writeFile(path.join(review, '.capture'), 'capture lock');
  const clean = (name: string) => cleanArtifacts(root, { log, apply: true, browserRuns: [name] });
  await expect(clean('alias')).rejects.toThrow('finish the UI Review capture');
  await expect(cleanArtifacts(root, { log, apply: true })).rejects.toThrow(
    'finish the UI Review capture',
  );
  expect(await readFile(path.join(artifacts, 'run', 'trace.zip'), 'utf8')).toBe('diagnostics');
  await rm(path.join(review, '.capture'));
  await expect(clean('alias')).rejects.toThrow('real directory');
  await expect(clean('../')).rejects.toThrow('Invalid browser run name');
  expect(await readFile(path.join(root, '.output', 'installed'), 'utf8')).toBe('keep');
});
