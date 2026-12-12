import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { trackedPathErrors, typeCoverageErrors } from '../scripts/check-tracked-files.mts';

it('rejects force-added local data and build outputs using only repository ignore rules', async () => {
  const root = await mkdtemp(join(tmpdir(), 'saul-paths-'));
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('init', '--quiet');
    await copyFile(new URL('../.gitignore', import.meta.url), join(root, '.gitignore'));
    await writeFile(join(root, '.git/info/exclude'), 'local-choice.ts\n');
    const rejected = [
      '.artifacts/shared/report.json',
      'apps/ez/dist/package.zip',
      'apps/saul/.output/chrome-mv3/index.js',
      'apps/saul/actions/revision.ts',
      'apps/ez/.env.dev',
      'local.log',
      'private.sqlite3',
      'private.sqlite3-wal',
      'apps/saul/test-results/trace.png',
      'playwright-report/index.html',
    ];
    const allowed = ['.env.example', 'local-choice.ts', 'contracts/fixtures/history.sql'];
    for (const file of [...allowed, ...rejected]) {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), 'fixture');
    }
    const check = () =>
      spawnSync(
        process.execPath,
        [
          fileURLToPath(new URL('../scripts/check-tracked-files.mts', import.meta.url)),
          '--paths-only',
        ],
        { cwd: root, encoding: 'utf8' },
      );
    git('add', '--force', '.gitignore', ...allowed);
    expect(check().status).toBe(0);
    git('add', '--force', ...rejected);
    const result = check();
    expect(result.status).toBe(1);
    expect(
      result.stderr
        .trim()
        .split('\n')
        .map((line) => line.split(':')[0])
        .sort(),
    ).toEqual(rejected.sort());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('rejects parallel JS and declaration twins but allows asset declarations and tool configs', () => {
  const paths = [
    'scripts/untyped.js',
    'src/model.d.ts',
    'src/model.ts',
    'src/view.tsx',
    'src/view.d.ts',
    'node.d.mts',
    'node.mts',
    'eslint.config.mjs',
    'apps/saul/eslint.config.mjs',
    'src/ambient.d.ts',
  ];
  expect(trackedPathErrors(paths).map((error) => error.split(':')[0])).toEqual([
    'scripts/untyped.js',
    'src/model.d.ts',
    'src/view.d.ts',
    'node.d.mts',
  ]);
});

it('requires a tracked TypeScript source to belong to a checked strict project', async () => {
  const root = await mkdtemp(join(tmpdir(), 'saul-type-coverage-'));
  try {
    const config = (strict: boolean) =>
      JSON.stringify({ compilerOptions: { strict }, include: ['src/*.ts'] });
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src/checked.ts'), 'export {};');
    await writeFile(join(root, 'stray.mts'), 'export {};');
    const paths = ['src/checked.ts', 'stray.mts'];
    const projects = ['tsconfig.json'];
    await writeFile(join(root, 'tsconfig.json'), config(true));
    expect(await typeCoverageErrors(root, paths, projects)).toEqual([
      expect.stringMatching(/^stray\.mts:/),
    ]);
    await writeFile(join(root, 'tsconfig.json'), config(false));
    expect(await typeCoverageErrors(root, ['src/checked.ts'], projects)).toEqual([
      'tsconfig.json: enable strict TypeScript checking.',
      expect.stringMatching(/^src\/checked\.ts:/),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
