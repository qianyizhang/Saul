import { createRequire } from 'node:module';
import { glob, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';

const requireWeb = createRequire(new URL('../apps/saul/package.json', import.meta.url));
const { icons } = createRequire(import.meta.url)('lucide-react') as {
  icons: Record<string, unknown>;
};
const { createElement } = requireWeb('react') as {
  createElement: (type: unknown, props: Record<string, unknown>) => unknown;
};
const { renderToStaticMarkup } = requireWeb('react-dom/server') as {
  renderToStaticMarkup: (element: unknown) => string;
};
interface SymbolDefinition {
  id: string;
  label: string;
  meaning: string;
  web: string;
  native: string;
}
const input: unknown = JSON.parse(await readFile(new URL('symbols.json', import.meta.url), 'utf8'));
if (!Array.isArray(input) || !input.length) throw new Error('Expected a nonempty symbol list.');
const symbols: SymbolDefinition[] = [];
for (const value of input) {
  if (
    !value ||
    typeof value !== 'object' ||
    !['id', 'label', 'meaning', 'web', 'native'].every(
      (key) => typeof value[key] === 'string' && value[key].trim(),
    ) ||
    !/^[a-z][a-zA-Z]*$/.test(value.id) ||
    !/^[a-z.0-9]+$/.test(value.native) ||
    !Object.hasOwn(icons, value.web) ||
    symbols.some((symbol) => symbol.id === value.id)
  )
    throw new Error('Invalid, duplicate or unknown control symbol.');
  symbols.push(value as SymbolDefinition);
}
// Count references from either app, excluding the generated mappings and tests.
const used = new Set<string>();
const appSources = [
  {
    root: '../apps/saul/',
    files: '{board,browser,entrypoints,src}/**/*.{ts,tsx}',
    exclude: 'browser/control-symbols.ts',
    references: [
      /\bsymbol:\s*["']([a-zA-Z]+)["']/g,
      /\bsymbol=["']([a-zA-Z]+)["']/g,
      /\bcontrolSymbols\.([a-zA-Z]+)\b/g,
    ],
    choices: /\bsymbol=\{([^}]+)\}|\bcontrolSymbols\[([^\]]+)\]/g,
  },
  {
    root: '../apps/ez/Sources/EZ/',
    files: '**/*.swift',
    exclude: 'DesignSystem/ControlSymbol.swift',
    // Native Settings and reader destinations map cases to implicit ControlSymbol members.
    choices: /var symbol:\s*ControlSymbol\s*\{([^}]+)\}/g,
    members: /case \.\w+:\s*\.([a-zA-Z]+)\b/g,
    references: [/(?:\bsymbol:\s*|\bControlSymbol)\.([a-zA-Z]+)\b/g],
  },
];
for (const app of appSources) {
  const root = new URL(app.root, import.meta.url);
  for await (const file of glob(app.files, { cwd: fileURLToPath(root), exclude: [app.exclude] })) {
    const source = await readFile(new URL(file, root), 'utf8');
    for (const pattern of app.references) {
      for (const match of source.matchAll(pattern)) used.add(match[1]!);
    }
    if (app.choices) {
      for (const match of source.matchAll(app.choices)) {
        for (const literal of (match[1] ?? match[2]!).matchAll(
          app.members ?? /['"]([a-zA-Z]+)['"]/g,
        )) {
          used.add(literal[1]!);
        }
      }
    }
  }
}
const unused = symbols.filter(({ id }) => !used.has(id)).map(({ id }) => id);
if (unused.length) throw new Error(`Unused control symbols: ${unused.join(', ')}.`);

const svg = Object.fromEntries(
  symbols.map((symbol) => [
    symbol.id,
    renderToStaticMarkup(
      createElement(icons[symbol.web], { size: 20, 'aria-hidden': true, focusable: false }),
    ),
  ]),
);
const banner = 'Generated from design/symbols.json. Run pnpm design:generate; do not edit.';
const license = await readFile(
  new URL('../node_modules/lucide-react/LICENSE', import.meta.url),
  'utf8',
);
const typescript = await format(
  `// ${banner}\n/* ${license} */\nexport const controlSymbols = ${JSON.stringify(
    Object.fromEntries(
      symbols.map((symbol) => [symbol.id, { label: symbol.label, svg: svg[symbol.id] }]),
    ),
  )} as const;\nexport type ControlSymbol = keyof typeof controlSymbols;\n`,
  {
    parser: 'typescript',
    singleQuote: true,
    printWidth: 100,
  },
);
const swift = `// ${banner}\nimport SwiftUI\n\nenum ControlSymbol: String, CaseIterable {\n${symbols.map((symbol) => `case ${symbol.id}`).join('\n')}\nvar label: String {\nswitch self {\n${symbols.map((symbol) => `case .${symbol.id}: return ${JSON.stringify(symbol.label)}`).join('\n')}\n}\n}\nvar systemImage: String {\nswitch self {\n${symbols.map((symbol) => `case .${symbol.id}: return "${symbol.native}"`).join('\n')}\n}\n}\n}\n`;
const outputs = [
  ['../apps/saul/browser/control-symbols.ts', typescript],
  ...(process.argv.includes('--web-only')
    ? []
    : [
        [
          '../apps/ez/Sources/EZ/DesignSystem/ControlSymbol.swift',
          execFileSync(
            'xcrun',
            [
              'swift-format',
              'format',
              '--configuration',
              new URL('../apps/ez/.swift-format', import.meta.url).pathname,
              '-',
            ],
            { input: swift, encoding: 'utf8' },
          ),
        ] as const,
      ]),
] as const;
for (const [file, expected] of outputs) {
  const url = new URL(file, import.meta.url);
  if (process.argv.includes('--check')) {
    if ((await readFile(url, 'utf8')) !== expected)
      throw new Error(`Generated symbols are stale: ${file}`);
  } else await writeFile(url, expected);
}
