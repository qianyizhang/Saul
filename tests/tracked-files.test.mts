import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { trackedPathErrors, typeCoverageErrors } from '../scripts/check-tracked-files.mts';

it('rejects tracked generated output and script source outside the approved JS configs', () => {
  expect(
    trackedPathErrors([
      '.artifacts/shared/report.json',
      'apps/ez/dist/package.zip',
      'apps/saul/.output/chrome-mv3/index.js',
      'scripts/untyped.js',
      'eslint.config.mjs',
      'apps/saul/eslint.config.mjs',
      'apps/saul/src/types/assets.d.ts',
      'contracts/fixtures/templates.json',
    ]).map((error) => error.split(':')[0]),
  ).toEqual([
    '.artifacts/shared/report.json',
    'apps/ez/dist/package.zip',
    'apps/saul/.output/chrome-mv3/index.js',
    'scripts/untyped.js',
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
