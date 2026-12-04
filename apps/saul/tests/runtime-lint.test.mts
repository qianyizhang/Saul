import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../', import.meta.url)) });

it.each([
  ['src/reading/probe.ts', "import 'fs/promises';", 'Use the native helper'],
  ['src/reading/probe.ts', "void import('node:sqlite');", 'Use the native helper'],
  [
    'entrypoints/probe.mts',
    "void import('../native/hosts/storage.mts');",
    'extension-side adapter',
  ],
  ['board/probe.ts', 'void import(`../src/reading/runner.ts`);', 'browser presentation helper'],
  ['src/reading/probe.ts', "void import('../calls/contract');", 'Use a shared capability'],
  [
    'src/configuration/resolver.ts',
    "void import('./chrome-storage');",
    'Keep configuration logic pure',
  ],
  ['src/configuration/resolver.ts', 'void globalThis.fetch;', "Unexpected use of 'fetch'"],
  ['src/configuration/resolver.ts', 'void globalThis.chrome;', "Unexpected use of 'chrome'"],
])('rejects %s with %s', async (filePath, source, expected) => {
  const [result] = await eslint.lintText(source, { filePath });
  expect(result.messages).toEqual([
    expect.objectContaining({ message: expect.stringContaining(expected) }),
  ]);
});

it.each([
  ['src/calls/capture/pdf.ts', "void import('pdfjs-dist');"],
  ['src/reading/probe.ts', "import '../native/storage-client';"],
  ['src/configuration/resolver.ts', 'export const parse = (input: string) => new URL(input);'],
  ['browser/clipboard.ts', 'export const copy = () => navigator.clipboard.writeText("text");'],
  ['board/probe.ts', "import '../browser/tab-label';"],
  ['native/hosts/storage.mts', "import 'node:sqlite';"],
])('allows %s with %s', async (filePath, source) => {
  const [result] = await eslint.lintText(source, { filePath });
  expect(result.messages).toEqual([]);
});
