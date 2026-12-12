import { execFileSync } from 'node:child_process';
import { lstat, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readManifest } from './ui-review/store.mts';

const browserRunsPath = path.join('.artifacts', 'saul', 'e2e');

async function inspect(entry: string) {
  return lstat(entry).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

async function selectBrowserRuns(root: string, review: string, names: readonly string[]) {
  const manifest = await readManifest(review);
  const sources = [
    ...Object.values(manifest.frames).map(({ source }) => source),
    ...Object.values(manifest.runs).flatMap(({ scopes }) =>
      scopes.flatMap(({ source }) => (source ? [source] : [])),
    ),
  ];
  for (const directory of ['.artifacts/saul', browserRunsPath]) {
    if (!(await lstat(path.join(root, directory))).isDirectory())
      throw new Error(`Refusing cleanup: ${directory} must be a real directory.`);
  }
  // A case-insensitive lookup could otherwise bypass the manifest's exact paths.
  const runs = await readdir(path.join(root, browserRunsPath), { withFileTypes: true });
  return [...new Set(names)].map((name) => {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(name))
      throw new Error(`Invalid browser run name: ${name}.`);
    const entry = path.join(browserRunsPath, name);
    if (sources.some((source) => source === entry || source.startsWith(entry + path.sep)))
      throw new Error(`Refusing cleanup: UI Review references ${entry}.`);
    if (!runs.some((run) => run.name === name && run.isDirectory()))
      throw new Error(`Refusing cleanup: use the exact name of a real directory for ${entry}.`);
    return entry;
  });
}

// Only diagnostics belong here. Build/install trees are deliberately outside this boundary.
export async function cleanArtifacts(
  root: string,
  {
    apply = false,
    browserRuns = [],
    log = console.log,
  }: {
    apply?: boolean;
    browserRuns?: readonly string[];
    log?: (message: string) => void;
  } = {},
) {
  const directory = path.join(root, '.artifacts');
  const stat = await inspect(directory);
  if (!stat) {
    log('No .artifacts directory to clean.');
    return;
  }
  if (!stat.isDirectory()) {
    throw new Error('Refusing cleanup: .artifacts must be a real directory.');
  }
  const tracked = execFileSync('git', ['ls-files', '-z', '--', '.artifacts'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (tracked) throw new Error('Refusing cleanup: .artifacts contains tracked files.');

  const shared = path.join(directory, 'shared');
  const review = path.join(shared, 'screenshots');
  for (const entry of [shared, review]) {
    if ((await inspect(entry))?.isSymbolicLink())
      throw new Error(`Refusing cleanup: ${entry} must be a real directory.`);
  }
  if (await inspect(path.join(review, '.capture')))
    throw new Error('Recover or finish the UI Review capture before cleaning.');

  let files = 0;
  let bytes = 0;
  async function measure(entry: string): Promise<void> {
    const info = await lstat(entry);
    if (info.isDirectory()) {
      for (const name of await readdir(entry)) await measure(path.join(entry, name));
    } else {
      files++;
      bytes += info.size;
    }
  }
  const entries = browserRuns.length
    ? await selectBrowserRuns(root, review, browserRuns)
    : (await readdir(directory)).map((entry) => path.join('.artifacts', entry));
  for (const entry of entries) {
    await measure(path.join(root, entry));
    log(entry);
  }
  log(`${apply ? 'Removing' : 'Would remove'} ${files} files (${bytes} bytes).`);
  if (apply) {
    // rm unlinks nested symlinks; it does not follow them into installed/user data.
    for (const entry of entries) await rm(path.join(root, entry), { recursive: true });
  } else {
    log('After stopping artifact-producing runs, repeat with --apply to delete.');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: {
        apply: { type: 'boolean' },
        'browser-run': { type: 'string', multiple: true },
      },
    });
    await cleanArtifacts(fileURLToPath(new URL('..', import.meta.url)), {
      apply: values.apply,
      browserRuns: values['browser-run'],
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
