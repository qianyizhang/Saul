import { glob, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const palette = 'assets/design-tokens.css';
const consumers =
  '{assets,board,browser,entrypoints,native,public,shared,src}/**/*.{css,mts,ts,tsx}';

export async function checkSaulTokenUses(root: string): Promise<string[]> {
  const css = await readFile(path.join(root, palette), 'utf8');
  const declared = new Set(Array.from(css.matchAll(/^\s*(--design-[\w-]+)\s*:/gm), (m) => m[1]));
  const failures: string[] = [];
  for await (const file of glob(consumers, { cwd: root })) {
    if (file === palette) continue;
    const source = await readFile(path.join(root, file), 'utf8');
    if (!source.includes('--design-')) continue;

    function inspect(value: string, offset: number) {
      // Keep offsets intact for diagnostics and ignore CSS strings such as content: "var(...)".
      const code = value.replace(
        /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g,
        (fragment) => ' '.repeat(fragment.length),
      );
      const references = /(?<![\w-])var\(\s*(--design-[\w-]+)(?=\s*[,)])/gi;
      for (const match of code.matchAll(references)) {
        const name = match[1];
        if (!name.startsWith('--design-') || declared.has(name)) continue;
        const start = offset + match.index + match[0].indexOf(name);
        const line = source.slice(0, start).split('\n').length;
        failures.push(`${file}:${line}: undefined design token ${name}`);
      }
    }

    if (file.endsWith('.css')) {
      inspect(source, 0);
    } else {
      // The board also sets CSS properties from TypeScript strings.
      const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
      function visit(node: ts.Node) {
        if (
          ts.isStringLiteralLike(node) ||
          ts.isTemplateMiddleOrTemplateTail(node) ||
          ts.isTemplateHead(node)
        ) {
          const start = node.getStart(tree) + 1;
          const end = node.end - (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) ? 2 : 1);
          inspect(source.slice(start, end), start);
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
  const failures = await checkSaulTokenUses(root);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else console.log('Verified Saul design token references.');
}
