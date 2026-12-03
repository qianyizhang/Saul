import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { checkSaulUI } from '../design/check-ui.mts';

it('reports undefined tokens and literal colors at CSS and inline use sites', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'saul-token-uses-'));
  try {
    const assets = path.join(root, 'assets');
    await mkdir(assets);
    await writeFile(path.join(assets, 'design-tokens.css'), ':root {\n  --design-ink: black;\n}');
    await writeFile(
      path.join(assets, 'view.css'),
      [
        '/* color: var(--design-comment); */',
        '.example::before { content: "var(--design-example)"; }',
        '.view { color: var(--host-color, var(--design-ink));',
        '  background: var( /* themed */',
        '    --design-missing, white); }',
        '#fff { border: 1px solid #aaa; }',
        '@media (pointer: coarse) { .view { min-height: 44px; } }',
        '.view { padding: 0; }',
      ].join('\n'),
    );
    await writeFile(
      path.join(assets, 'board.ts'),
      [
        '// var(--design-comment)',
        "const known = 'var(--design-ink)';",
        "const typo = 'var(--design-Ink)';",
        'const style = `border: ${width}px solid var(--design-border)`;',
        "const fill = '#1967d2';",
        "const anchor = 'https://example.test/#abcdef';",
      ].join('\n'),
    );
    expect(await checkSaulUI(root)).toEqual([
      'assets/board.ts:3: undefined design token --design-Ink',
      'assets/board.ts:4: undefined design token --design-border',
      'assets/board.ts:5: use a design color token in place of #1967d2',
      'assets/view.css:5: undefined design token --design-missing',
      'assets/view.css:6: use a design color token in place of #aaa',
      'assets/view.css:8: duplicate CSS rule .view',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
