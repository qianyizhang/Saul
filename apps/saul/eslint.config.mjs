import js from '@eslint/js';
import globals from 'globals';
import ts from 'typescript-eslint';
import { builtinModules } from 'node:module';

const hostGlobals = [
  'chrome',
  'process',
  'Buffer',
  'require',
  'module',
  'exports',
  '__dirname',
  '__filename',
];
// Shared code can use portable Web APIs, but not host identity or ambient storage.
const sharedHostGlobals = [
  ...new Set([
    ...hostGlobals,
    'navigator',
    'localStorage',
    'sessionStorage',
    ...Object.keys(globals.browser).filter((name) => !Object.hasOwn(globals.node, name)),
    ...Object.keys(globals.node).filter((name) => !Object.hasOwn(globals.browser, name)),
  ]),
];
const nodeImports = {
  regex: `^(?:node:|(?:${builtinModules.join('|')})$)`,
  message: 'Use the native helper for Node operations.',
};
const testImports = {
  regex: '(?:^|/)tests/',
  message: 'Keep test fixtures out of delivered code.',
};
const extensionImports = [
  nodeImports,
  testImports,
  {
    regex: '(?:^|/)(?:native/(?:.*\\.[cm]ts$|storage/)|board/)',
    message: 'Use an extension-side adapter to reach native helpers or the Tab board.',
  },
];
const extensionFiles = ['src/**/*.{ts,tsx,mts,cts}', 'entrypoints/**/*.{ts,tsx,mts,cts}'];
const browserFiles = ['board/**/*.{ts,tsx,mts,cts}', 'browser/**/*.{ts,tsx,mts,cts}'];
const browserImports = [
  nodeImports,
  testImports,
  {
    regex: '(?:^|/)(?:src|entrypoints|native)/',
    message: 'Use a browser presentation helper or shared protocol.',
  },
];

const generatedIcons = { name: 'lucide-react', message: 'Use a generated control symbol.' };
const uiSyntax = [
  {
    selector:
      'CallExpression[callee.object.name=/^(window|globalThis)$/][callee.property.name=/^(confirm|alert)$/]',
    message: 'Use the shared confirmation controls or Notice.',
  },
  {
    selector: 'CallExpression[callee.name=/^(confirm|alert)$/]',
    message: 'Use the shared confirmation controls or Notice.',
  },
  {
    selector: 'MemberExpression[object.property.name=clipboard][property.name=writeText]',
    message: 'Use CopyButton or the common clipboard adapter.',
  },
  {
    selector: 'ImportExpression[source.value="lucide-react"]',
    message: 'Use a generated control symbol.',
  },
];

function restrictImports(patterns, syntax = uiSyntax) {
  const dynamicImports = patterns.map(({ regex, message }) => {
    const literal = `/${regex.replaceAll('/', '\\/')}/`;
    return {
      selector: [
        `ImportExpression[source.value=${literal}]`,
        `ImportExpression > TemplateLiteral[expressions.length=0] > TemplateElement[value.cooked=${literal}]`,
      ].join(', '),
      message,
    };
  });
  return {
    'no-restricted-imports': ['error', { paths: [generatedIcons], patterns }],
    'no-restricted-syntax': ['error', ...syntax, ...dynamicImports],
  };
}

function featureImports(files, blocked) {
  return {
    files,
    rules: restrictImports([
      ...extensionImports,
      {
        regex: `(?:^|/)(?:${blocked.join('|')})(?:/|$)`,
        message: 'Use a shared capability instead of importing this feature.',
      },
    ]),
  };
}

export default ts.config(
  {
    ignores: ['.output/**', '.wxt/**', '.build/**', '.pnpm-store/**', 'coverage/**'],
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    ignores: ['eslint.config.mjs'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Program',
          message:
            'Author maintained logic in strict TypeScript. JavaScript is reserved for generated output and the ESLint config.',
        },
      ],
    },
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
    },
  },
  {
    files: extensionFiles,
    languageOptions: { globals: { ...globals.browser, chrome: 'readonly' } },
    rules: {
      'no-restricted-globals': [
        'error',
        { globals: hostGlobals.filter((name) => name !== 'chrome'), checkGlobalObject: true },
      ],
      ...restrictImports(extensionImports),
    },
  },
  featureImports(['src/calls/**/*.{ts,tsx,mts,cts}'], ['annotations', 'reading']),
  featureImports(
    ['src/annotations/**/*.{ts,tsx,mts,cts}', 'src/reading/**/*.{ts,tsx,mts,cts}'],
    ['calls'],
  ),
  featureImports(['src/custom-actions/**/*.{ts,tsx,mts,cts}'], ['calls', 'annotations', 'reading']),
  featureImports(
    ['src/ui/**/*.{ts,tsx,mts,cts}'],
    ['calls', 'annotations', 'reading', 'settings', 'deep-dives'],
  ),
  {
    files: [
      'src/settings/{connection-management,draft,draft-storage,recovery}.ts',
      'src/configuration/{codec,connections,definition,inspect,resolver,scoped}.ts',
    ],
    rules: {
      'no-restricted-globals': [
        'error',
        { globals: ['fetch', ...sharedHostGlobals], checkGlobalObject: true },
      ],
      ...restrictImports([
        ...extensionImports,
        {
          regex:
            '(?:^|/)(?:storage|native|reading)/|(?:^|/)(?:store|chrome-storage|client|credentials|shared|editor)(?:\\.[cm]?tsx?)?$',
          message:
            'Keep configuration logic pure. Call storage and network adapters from its caller.',
        },
      ]),
    },
  },
  {
    files: ['native/**/*.{mts,ts}', 'scripts/**/*.mts', 'design/**/*.mts', '*.mjs', '*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['native/**/*.{mts,ts}'],
    rules: {
      'no-restricted-globals': ['error', 'chrome', 'window', 'document'],
      ...restrictImports(
        [
          testImports,
          {
            regex: '(?:^|/)(?:src|entrypoints|board|browser)/',
            message: 'Native helpers cannot depend on browser code.',
          },
        ],
        [],
      ),
    },
  },
  {
    files: browserFiles,
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-globals': ['error', { globals: hostGlobals, checkGlobalObject: true }],
      ...restrictImports(browserImports),
    },
  },
  { files: ['browser/clipboard.ts'], rules: restrictImports(browserImports, []) },
  {
    files: ['shared/**/*.{mts,ts}'],
    rules: {
      'no-restricted-globals': ['error', { globals: sharedHostGlobals, checkGlobalObject: true }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '**/tests/**',
            'node:*',
            ...builtinModules,
            '**/src/**',
            '**/entrypoints/**',
            '**/native/**',
            '**/board/**',
            '**/browser/**',
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'Shared modules use static imports so runtime ownership is checked.',
        },
      ],
    },
  },
  {
    files: ['tests/**/*.{ts,mts}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, chrome: 'readonly' } },
  },
  {
    files: ['entrypoints/background.ts'],
    languageOptions: { globals: { defineBackground: 'readonly' } },
  },
  {
    files: ['entrypoints/content.tsx'],
    languageOptions: { globals: { defineContentScript: 'readonly' } },
  },
  {
    files: ['native/window-names.jxa.ts'],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^run$' }] },
  },
  {
    files: ['tests/e2e/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: [
            "ExpressionStatement > AwaitExpression > CallExpression[callee.property.name='screenshot']",
            "ExpressionStatement > CallExpression[callee.property.name='screenshot']",
            "CallExpression[callee.property.name='screenshot']:has(> ObjectExpression > Property[key.name='path'])",
          ].join(', '),
          message:
            'Use the reviewShot fixture for named captures. Keep functional screenshots in memory for assertions.',
        },
      ],
    },
  },
  // Playwright inspects fixture names from the destructured first argument.
  { files: ['tests/e2e/**/*.ts'], rules: { 'no-empty-pattern': 'off' } },
);
