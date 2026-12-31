import { glob, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const palette = 'assets/design-tokens.css';
const generated = new Set([palette, 'src/design/tokens.ts']);
const color =
  /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])|\b(?:rgba?|hsla?)\([^)]*\)/gi;
const styleDeclarations = /(?:^|[;{])\s*(?:--[\w-]+|[a-z][a-z-]*)\s*:\s*([^;{}]+)/gim;
const consumers =
  '{assets,board,browser,entrypoints,native,public,shared,src}/**/*.{css,mts,ts,tsx}';

// Check the role as well as token existence. A valid radius is still a bad font size.
function followsScale(property: string, value: string) {
  if (value === 'inherit') return true;
  const parts = value.split(/\s+/);
  switch (property) {
    case 'font':
      return /^(?:var\(--design-weight-[\w-]+\)\s+)?var\(--design-size-[\w-]+\)\s*\/\s*var\(--design-leading-[\w-]+\)\s+/.test(
        value,
      );
    case 'font-weight':
      return /^var\(--design-weight-[\w-]+\)$/.test(value);
    case 'font-size':
      return /^var\(--design-size-[\w-]+\)$/.test(value);
    case 'line-height':
      return /^var\(--design-leading-[\w-]+\)$/.test(value);
    case 'gap':
    case 'row-gap':
    case 'column-gap':
      return parts.every((part) => /^(0|var\(--design-space-[\w-]+\))$/.test(part));
    case 'opacity':
      return ['0', '0.35', '0.5', '1'].includes(value);
    default:
      return (
        !property.startsWith('border-') ||
        !property.endsWith('-radius') ||
        parts.every((part) => /^(0|50%|var\(--design-radius-[\w-]+\))$/.test(part))
      );
  }
}

function checkDuplicateRules(
  code: string,
  source: string,
  report: (offset: number, message: string) => void,
) {
  const scope: string[] = [];
  const rules = new Set<string>();
  let start = 0;
  let parentheses = 0;
  for (const token of code.matchAll(/[{};()]/g)) {
    switch (token[0]) {
      case '(':
        parentheses++;
        continue;
      case ')':
        parentheses--;
        continue;
    }
    if (parentheses > 0) continue;
    if (token[0] === '{') {
      const preceding = code.slice(start, token.index);
      const rule = source
        .slice(start, token.index)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim()
        .replace(/\s+/g, ' ');
      if (rule && !rule.startsWith('@')) {
        const key = JSON.stringify([...scope, rule]);
        if (rules.has(key)) report(start + preceding.search(/\S/), `duplicate CSS rule ${rule}`);
        rules.add(key);
      }
      scope.push(rule);
    } else if (token[0] === '}') {
      scope.pop();
    }
    start = token.index + 1;
  }
}

export async function checkSaulUI(root: string): Promise<string[]> {
  const css = await readFile(path.join(root, palette), 'utf8');
  const declared = new Set(Array.from(css.matchAll(/^\s*(--design-[\w-]+)\s*:/gm), (m) => m[1]));
  const failures: string[] = [];
  for await (const file of glob(consumers, { cwd: root })) {
    if (generated.has(file)) continue;
    const source = await readFile(path.join(root, file), 'utf8');
    const checkColors = /^(assets|board|entrypoints|src)\//.test(file);

    function report(offset: number, message: string) {
      const line = source.slice(0, offset).split('\n').length;
      failures.push(`${file}:${line}: ${message}`);
    }

    function inspect(value: string, offset: number, styleSheet: boolean, inlineStyle = false) {
      // Keep offsets intact for diagnostics and ignore CSS strings such as content: "var(...)".
      const code = value.replace(
        /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\burl\([^)]*\)/gi,
        (fragment) => ' '.repeat(fragment.length),
      );
      const references = /(?<![\w-])var\(\s*(--design-[\w-]+)(?=\s*[,)])/gi;
      for (const match of code.matchAll(references)) {
        const name = match[1];
        if (!name.startsWith('--design-') || declared.has(name)) continue;
        const start = offset + match.index + match[0].indexOf(name);
        report(start, `undefined design token ${name}`);
      }
      inspectColors(code, offset, styleSheet, inlineStyle);
      if (file.endsWith('.css')) {
        checkDuplicateRules(code, value, report);
        for (const match of code.matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gim)) {
          const property = match[1].toLowerCase();
          const declaration = match[2].trim().replace(/\s*!important$/i, '');
          if (!followsScale(property, declaration))
            report(
              match.index + match[0].indexOf(match[1]),
              'off-scale ' + property + ': ' + declaration,
            );
        }
      }
    }

    function inspectColors(
      value: string,
      offset: number,
      styleSheet: boolean,
      inlineStyle: boolean,
    ) {
      if (!checkColors) return;
      const inputs = styleSheet
        ? Array.from(value.matchAll(styleDeclarations), (match) => ({
            value: match[1],
            offset: offset + match.index + match[0].lastIndexOf(match[1]),
          }))
        : [{ value, offset }];

      for (const input of inputs) {
        for (const match of input.value.matchAll(color)) {
          if (!styleSheet && !inlineStyle && match[0] !== input.value.trim()) continue;
          report(input.offset + match.index, `use a design color token in place of ${match[0]}`);
        }
      }
    }

    if (file.endsWith('.css')) {
      inspect(source, 0, true);
    } else {
      // The board also sets CSS properties from TypeScript strings.
      const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (
          ts.isStringLiteralLike(node) ||
          ts.isTemplateMiddleOrTemplateTail(node) ||
          ts.isTemplateHead(node)
        ) {
          const start = node.getStart(tree) + 1;
          const end = node.end - (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) ? 2 : 1);
          const value = source.slice(start, end);
          let ancestor = node.parent;
          while (ancestor && !ts.isJsxAttribute(ancestor)) ancestor = ancestor.parent;
          const inlineStyle =
            ancestor && ts.isJsxAttribute(ancestor) && ancestor.name.getText(tree) === 'style';
          inspect(value, start, value.includes('{') && value.includes(':'), inlineStyle);
        }
        ts.forEachChild(node, visit);
      }
      visit(tree);
    }
  }
  return failures.sort();
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('../apps/saul/', import.meta.url));
  const failures = await checkSaulUI(root);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else console.log('Verified Saul design tokens, style scales and CSS rule scopes.');
}
