import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../design/generate.mts';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const defaultSource = path.join(repoRoot, 'site');
const defaultTokens = path.join(repoRoot, 'design/tokens.md');
const defaultOut = path.join(repoRoot, '.output/site');

const assetAttr = /\b(?:src|href)=["'](\.\/[^"'?#]+)(?:[?#][^"']*)?["']/gu;

/** Collect relative `./…` asset references from an HTML document. */
export function localSiteRefs(html: string): string[] {
  const refs = new Set<string>();
  for (const match of html.matchAll(assetAttr)) {
    if (match[1]) refs.add(match[1]);
  }
  return [...refs].sort();
}

export interface BuildSiteOptions {
  sourceDir?: string;
  tokensPath?: string;
  outDir?: string;
}

export interface BuildSiteResult {
  outDir: string;
  checkedRefs: string[];
}

/** Build the static GitHub Pages bundle with generated Little Clarity CSS tokens. */
export async function buildSite({
  sourceDir = defaultSource,
  tokensPath = defaultTokens,
  outDir = defaultOut,
}: BuildSiteOptions = {}): Promise<BuildSiteResult> {
  const resolvedOut = path.resolve(outDir);
  const resolvedSource = path.resolve(sourceDir);
  await rm(resolvedOut, { recursive: true, force: true });
  await mkdir(resolvedOut, { recursive: true });
  await cp(resolvedSource, resolvedOut, { recursive: true });

  await generate({
    source: path.resolve(tokensPath),
    outputs: [{ type: 'css', path: path.join(resolvedOut, 'design-tokens.css') }],
  });

  const indexPath = path.join(resolvedOut, 'index.html');
  const html = await readFile(indexPath, 'utf8');
  const checkedRefs = localSiteRefs(html);
  const missing: string[] = [];

  for (const ref of checkedRefs) {
    const target = path.resolve(resolvedOut, ref);
    const rel = path.relative(resolvedOut, target);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      missing.push(`${ref} (escapes site output)`);
      continue;
    }
    try {
      const info = await stat(target);
      if (!info.isFile()) missing.push(`${ref} (not a file)`);
    } catch {
      missing.push(`${ref} (missing)`);
    }
  }

  if (missing.length) {
    throw new Error(`Broken site asset references:\n${missing.join('\n')}`);
  }

  return { outDir: resolvedOut, checkedRefs };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildSite();
  console.log(
    `Built site at ${path.relative(repoRoot, result.outDir)} (${result.checkedRefs.length} verified assets).`,
  );
}
