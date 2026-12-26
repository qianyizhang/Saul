import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const lint = new ESLint({ cwd: fileURLToPath(new URL('../', import.meta.url)) });
const sharedFile = 'shared/model/boundary-probe.ts';

it.each([
  "export { createBoardSession } from '../../board/board-session';",
  "export { tabLabel } from '../../browser/tab-label';",
  "import '../../src/app/Tabs';",
  "import '../../native/storage/db';",
  "import '../../entrypoints/background';",
  "export { readFile } from 'node:fs';",
  "export { readFile } from 'fs';",
  "export const load = () => import('../../board/board-session');",
])('rejects a shared dependency on a runtime implementation: %s', async (source) => {
  const [result] = await lint.lintText(source, { filePath: sharedFile });
  expect(
    result!.messages.some((message) =>
      ['no-restricted-imports', 'no-restricted-syntax'].includes(message.ruleId ?? ''),
    ),
  ).toBe(true);
});

it.each([
  'document',
  'window',
  'navigator',
  'localStorage',
  'HTMLElement',
  'process',
  'Buffer',
  'globalThis.document',
  "globalThis['document']",
  'globalThis.process',
])('rejects a host-only global in shared code: %s', async (expression) => {
  const [result] = await lint.lintText(`export const probe = () => ${expression};`, {
    filePath: sharedFile,
  });
  expect(result!.messages.some((message) => message.ruleId === 'no-restricted-globals')).toBe(true);
});

it('allows portable APIs and local names without granting access to host globals', async () => {
  const [result] = await lint.lintText(
    `
    import { isRecord } from './value.mts';
    export const encode = (value: unknown) => isRecord(value) && new TextEncoder().encode(JSON.stringify(value));
    export const url = (value: string) => new URL(value);
    export const label = (document: { title: string }) => document.title;
  `,
    { filePath: sharedFile },
  );
  expect(result!.messages).toEqual([]);
});

it.each(['board/boundary-probe.ts', 'browser/boundary-probe.ts'])(
  'allows DOM access in browser-owned code: %s',
  async (filePath) => {
    const [result] = await lint.lintText('export const title = () => document.title;', {
      filePath,
    });
    expect(result!.messages).toEqual([]);
  },
);

it.each([
  ['native/storage/probe.ts', "export { tabLabel } from '../../browser/tab-label';"],
  ['native/storage/probe.ts', "void import('../../browser/tab-label');"],
  ['native/hosts/probe.mts', "void import('../../tests/fixtures.mts');"],
  ['shared/model/probe.ts', "import '../../tests/fixtures.mts';"],
  ['board/probe.ts', "import '../tests/e2e/driver';"],
  ['src/reading/probe.ts', "void import('../../tests/e2e/fixtures');"],
  ['entrypoints/probe.ts', "import '../tests/fixtures.mts';"],
  ['src/configuration/connections.ts', "import './shared';"],
  ['src/settings/draft-storage.ts', "import '../configuration/credentials';"],
  ['src/settings/connection-management.ts', "import './editor';"],
  ['src/calls/execution/probe.ts', "import '../../reading/input-change';"],
  ['src/calls/probe.ts', "export const load = () => import('../annotations/routing');"],
  ['src/annotations/probe.ts', "export { editCall } from '../calls/client';"],
  ['src/custom-actions/probe.ts', "import '../calls/editor';"],
  ['src/reading/probe.ts', "import '../calls/client';"],
  ['src/configuration/definition.ts', "import '../reading/prompts';"],
  ['src/configuration/codec.ts', "import './store';"],
  ['src/configuration/resolver.ts', "import '../reading/prompts';"],
  ['src/ui/probe.tsx', "import '../reading/client';"],
  ['src/ui/probe.tsx', "export const load = () => import('../settings/client');"],
  ['src/reading/ui/probe.tsx', "import { Copy } from 'lucide-react'; export { Copy };"],
  ['src/calls/ui/probe.tsx', "export const ask = () => window.confirm('Move all?');"],
  ['board/probe.ts', "export const copy = () => navigator.clipboard.writeText('example');"],
])('rejects forbidden imports and UI calls in %s: %s', async (filePath, source) => {
  const [result] = await lint.lintText(source, { filePath });
  expect(
    result.messages.some((message) =>
      ['no-restricted-imports', 'no-restricted-syntax'].includes(message.ruleId ?? ''),
    ),
  ).toBe(true);
});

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
  const [result] = await lint.lintText(source, { filePath });
  expect(result.messages).toEqual([
    expect.objectContaining({ message: expect.stringContaining(expected) }),
  ]);
});

it.each([
  ['tests/e2e/probe.ts', "import './fixtures';"],
  ['src/calls/capture/pdf.ts', "void import('pdfjs-dist');"],
  ['src/reading/probe.ts', "import '../native/storage-client';"],
  ['src/configuration/resolver.ts', 'export const parse = (input: string) => new URL(input);'],
  ['browser/clipboard.ts', 'export const copy = () => navigator.clipboard.writeText("text");'],
  ['board/probe.ts', "import '../browser/tab-label';"],
  ['native/hosts/storage.mts', "import 'node:sqlite';"],
])('allows %s with %s', async (filePath, source) => {
  const [result] = await lint.lintText(source, { filePath });
  expect(result.messages).toEqual([]);
});

it('routes review screenshots through the fixture and allows image assertions', async () => {
  const [result] = await lint.lintText(
    [
      "await page.screenshot({path: info.outputPath('review.png')});",
      'await locator.screenshot(options);',
      "await reviewShot(page, 'review.png');",
      "const bytes = await page.screenshot({animations: 'disabled'});",
      'expect(bytes.length).toBeGreaterThan(0);',
    ].join('\n'),
    { filePath: 'tests/e2e/capture.spec.ts' },
  );
  expect(result!.messages.map(({ line, ruleId }) => [line, ruleId])).toEqual([
    [1, 'no-restricted-syntax'],
    [2, 'no-restricted-syntax'],
  ]);
});
