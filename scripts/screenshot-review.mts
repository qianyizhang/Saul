import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorCode, isRecord } from '../apps/saul/shared/model/value.mts';
import { runCommand } from './setup.mts';

const root = fileURLToPath(new URL('../', import.meta.url));
const reports = join(root, '.artifacts/shared/screenshots');
const browserSurfaces = [
  {
    id: 'popup',
    title: 'Toolbar popup',
    specs: ['ui-layout', 'deep-dives', 'digest', 'history'],
    images: /^(01-|03-|04-|05-|popup-summaries|deep-dives-|recently-deleted|cross-app-reader)/,
  },
  {
    id: 'workspace',
    title: 'Full workspace and Settings',
    specs: ['ui-layout', 'settings-layout', 'inspection'],
    images: /^(06-|07-|settings-|integrations-|inspection-)/,
  },
  {
    id: 'side-panel',
    title: 'Chrome side panel',
    specs: ['summary-panel', 'browser-annotations'],
    images:
      /^(summary-side-panel-|saved-summaries-|sidebar-review|annotation-(late-image|light|dark))/,
  },
  {
    id: 'reading',
    title: 'In-page reading and annotations',
    specs: ['ui-layout', 'browser-annotations', 'illustrate'],
    images:
      /^(02-|08-|09-|10-|11-|12-|13-|page-(index-)?card|anchored-note|annotation-typing|corner-dock-|illustrate-)/,
  },
  {
    id: 'summaries',
    title: 'Summary reader',
    specs: ['digest', 'pdf-summary', 'summary-context-menu'],
    images: /^(summary-reader|pdf-summary|single-summary-)/,
  },
  {
    id: 'tab-board',
    title: 'Tab Board',
    specs: ['mcp-app', 'tab-interactions'],
    images: /^(board-|tab-board|duplicate-|workspace-(preview|applied)|composer-)/,
  },
] as const;
const nativeSurfaces = [
  { id: 'notebook', title: 'EZ notebook' },
  { id: 'quick-lookup', title: 'EZ Quick Lookup' },
  { id: 'settings', title: 'EZ Settings' },
] as const;

type Surface = (typeof browserSurfaces)[number] | (typeof nativeSurfaces)[number];
type Capture = {
  label: string;
  hash: string;
  width: number;
  height: number;
  previous?: string;
  status: 'New' | 'Updated' | 'Unchanged';
};
type Section = { surface: Surface; captures?: Capture[]; error?: string };

async function pngFiles(directory: string) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries.filter(
    (entry) => entry.isFile() && entry.name.endsWith('.png') && !/^page-\d+\.png$/.test(entry.name),
  );
}

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function gallery(sections: Section[], run: string, baseline: Record<string, string>) {
  const captures = sections.flatMap((section) => section.captures ?? []);
  const counts = (['New', 'Updated', 'Unchanged'] as const)
    .map(
      (status) =>
        `${captures.filter((capture) => capture.status === status).length} ${status.toLowerCase()}`,
    )
    .join(' · ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Saul and EZ screenshot review</title>
<style>
  :root { color-scheme: light dark; --paper: light-dark(#f5f6f3, #171916); --card: light-dark(#fff, #222520); --ink: light-dark(#1d261f, #f2f5ef); --quiet: light-dark(#505c52, #b3c1b5); --line: light-dark(#d8e0d8, #3e4840); --accent: light-dark(#226440, #a4d9b7); }
  * { box-sizing: border-box; }
  body { margin: 0 auto; max-inline-size: 95rem; padding: clamp(1rem, 4vw, 4rem); background: var(--paper); color: var(--ink); font: 1rem/1.5 system-ui, sans-serif; }
  header { padding-block-end: 1.25rem; border-block-end: 1px solid var(--line); }
  h1 { font-size: clamp(1.85rem, 4vw, 3rem); letter-spacing: -.04em; margin: 0; }
  h2 { font-size: 1.35rem; margin: 0 0 1rem; }
  p { color: var(--quiet); margin: .35rem 0; overflow-wrap: anywhere; }
  nav ul { display: flex; flex-wrap: wrap; gap: .45rem; list-style: none; padding: 0; margin: 1rem 0 0; }
  nav a { display: block; border: 1px solid var(--line); padding: .32rem .7rem; border-radius: .45rem; }
  a { color: var(--accent); text-underline-offset: .2em; }
  a:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  section { margin-block: 2.5rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 1rem; }
  figure { min-inline-size: 0; margin: 0; border: 1px solid var(--line); border-radius: .75rem; background: var(--card); padding: .85rem; }
  figcaption { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .3rem .5rem; margin-block-end: .65rem; overflow-wrap: anywhere; }
  .status { border: 1px solid var(--line); border-radius: 2rem; font-size: .8rem; padding: .1rem .55rem; color: var(--quiet); }
  .updated, .new { color: var(--accent); border-color: currentColor; }
  .image { display: grid; place-items: start center; border-radius: .35rem; background: var(--paper); }
  img { display: block; max-inline-size: 100%; inline-size: auto; block-size: auto; max-block-size: 26rem; object-fit: contain; }
  .previous { font-size: .85rem; display: inline-block; margin-block-start: .55rem; }
</style>
</head>
<body>
<header>
<h1>Screenshot review</h1>
<p>${counts} · ${escape(run)}</p>
<nav aria-label="Surfaces"><ul>${sections.map(({ surface }) => `<li><a href="#${surface.id}">${surface.title}</a></li>`).join('')}</ul></nav>
</header>
<main>
${sections
  .map(
    ({ surface, captures, error }) => `<section id="${surface.id}">
<h2>${surface.title}</h2>
${
  error
    ? `<p>Capture failed. ${escape(error)}</p>`
    : `<div class="grid">${captures
        ?.map(
          ({ label, hash, width, height, status, previous }) => `<figure>
<figcaption><strong>${escape(label)}</strong><span class="status ${status.toLowerCase()}">${status}</span></figcaption>
<a class="image" href="images/${hash}.png"><img src="images/${hash}.png" width="${width}" height="${height}" loading="lazy" alt="Open ${escape(label)} at full size"></a>
${previous ? `<a class="previous" href="images/${previous}.png">Previous capture</a>` : ''}
</figure>`,
        )
        .join('')}</div>`
}
</section>`,
  )
  .join('\n')}
</main>
<script type="application/json" id="baseline">${JSON.stringify(baseline).replaceAll('<', '\\u003c')}</script>
</body>
</html>\n`;
}

async function previousCaptures(): Promise<Record<string, string>> {
  try {
    const report = await readFile(join(reports, 'index.html'), 'utf8');
    const saved: unknown = JSON.parse(
      report.match(/<script type="application\/json" id="baseline">([^<]*)<\/script>/)?.[1] ?? '{}',
    );
    if (!isRecord(saved)) throw new Error('Invalid screenshot review baseline.');
    return Object.fromEntries(
      Object.entries(saved).filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === 'string' && /^[a-f0-9]{64}$/.test(entry[1]),
      ),
    );
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
    return {};
  }
}

async function record(surface: Surface, paths: string[], baseline: Record<string, string>) {
  if (!paths.length) throw new Error('The fixture produced no review images.');
  const captures = await Promise.all(
    paths
      .sort((left, right) => basename(left).localeCompare(basename(right)))
      .map(async (path): Promise<Capture> => {
        const png = await readFile(path);
        const hash = createHash('sha256').update(png).digest('hex');
        const file = basename(path, '.png');
        const key = `${surface.id}/${file}`;
        const previous = baseline[key];
        await writeFile(join(reports, 'images', `${hash}.png`), png, { flag: 'wx' }).catch(
          (error) => {
            if (errorCode(error) !== 'EEXIST') throw error;
          },
        );
        const label = file
          .replace(/^\d+-/, '')
          .replaceAll('-', ' ')
          .replace(/^./, (letter) => letter.toUpperCase());
        return {
          label,
          hash,
          width: png.readUInt32BE(16),
          height: png.readUInt32BE(20),
          status: previous === hash ? 'Unchanged' : previous ? 'Updated' : 'New',
          previous: previous === hash ? undefined : previous,
        };
      }),
  );
  for (const [index, path] of paths.entries())
    baseline[`${surface.id}/${basename(path, '.png')}`] = captures[index].hash;
  return captures;
}

async function review(app: string, selection: string) {
  if (!['all', 'saul', 'ez'].includes(app)) throw new Error('APP must be all, saul, or ez.');
  const saul = browserSurfaces.filter(
    ({ id }) => app !== 'ez' && (selection === 'all' || selection === id),
  );
  const ez = nativeSurfaces.filter(
    ({ id }) => app !== 'saul' && (selection === 'all' || selection === id),
  );
  if (selection === 'list') {
    if (app !== 'ez') console.log('Saul:', browserSurfaces.map(({ id }) => id).join(', '));
    if (app !== 'saul') console.log('EZ:', nativeSurfaces.map(({ id }) => id).join(', '));
    return;
  }
  if (!saul.length && !ez.length)
    throw new Error('Unknown surface for this APP. Run make ss SURFACE=list.');
  await mkdir(join(reports, 'images'), { recursive: true });
  const lock = join(reports, '.capture');
  await mkdir(lock).catch((error) => {
    if (errorCode(error) !== 'EEXIST') throw error;
    throw new Error(`Screenshot review is running or was interrupted. Inspect ${lock}.`);
  });
  const run = `review-${randomUUID()}`;
  const sections: Section[] = [];
  const stagedReport = join(lock, 'index.html');
  try {
    const baseline = await previousCaptures();
    if (saul.length) {
      const specs = [...new Set(saul.flatMap(({ specs }) => [...specs]))];
      const browserRun = join(root, '.artifacts/saul/e2e', run);
      try {
        await runCommand(
          'pnpm',
          ['test:e2e', ...specs.map((spec) => `tests/e2e/${spec}.spec.ts`)],
          { cwd: root, env: { SAUL_TEST_RUN: run, SAUL_CAPTURE_REVIEW: '1' } },
        );
        const images = await pngFiles(join(browserRun, 'results'));
        for (const surface of saul) {
          const files = images.filter(
            ({ name, parentPath }) =>
              surface.images.test(name) &&
              surface.specs.some((spec) => basename(parentPath).startsWith(`${spec}-`)),
          );
          sections.push({
            surface,
            captures: await record(
              surface,
              files.map(({ name, parentPath }) => join(parentPath, name)),
              baseline,
            ),
          });
        }
      } catch (error) {
        console.error(`Saul evidence: ${browserRun}`);
        for (const surface of saul.filter(
          (item) => !sections.some((section) => section.surface === item),
        ))
          sections.push({ surface, error: `${String(error)} · ${browserRun}` });
      }
    }
    if (ez.length) {
      const directory = join(root, '.artifacts/ez', run);
      try {
        await mkdir(directory, { recursive: true });
        await runCommand(
          'bash',
          ['scripts/preview.sh', 'surface', '--capture', directory, selection],
          { cwd: join(root, 'apps/ez') },
        );
        for (const surface of ez) {
          const images = await pngFiles(join(directory, surface.id));
          sections.push({
            surface,
            captures: await record(
              surface,
              images.map(({ name, parentPath }) => join(parentPath, name)),
              baseline,
            ),
          });
        }
      } catch (error) {
        console.error(`EZ evidence: ${directory}`);
        for (const surface of ez.filter(
          (item) => !sections.some((section) => section.surface === item),
        ))
          sections.push({ surface, error: `${String(error)} · ${directory}` });
      }
    }
    await writeFile(stagedReport, gallery(sections, new Date().toLocaleString(), baseline));
    await rename(stagedReport, join(reports, 'index.html'));
    console.log(`Screenshot review: ${join(reports, 'index.html')}`);
    if (sections.some((section) => section.error)) process.exitCode = 1;
  } finally {
    await unlink(stagedReport).catch((error) => {
      if (errorCode(error) !== 'ENOENT') throw error;
    });
    await rmdir(lock);
  }
}

try {
  await review(process.argv[2] ?? 'all', process.argv[3] ?? 'all');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
