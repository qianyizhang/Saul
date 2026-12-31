import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { checkSaulUI } from '../design/check-ui.mts';

it('reports off-scale styles, undefined tokens and literal colors at CSS and inline use sites', async () => {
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
        '.rogue { font-weight: 570; font-size: 17px; line-height: 1.49; gap: 4px 7px; }',
        '.chip { border-radius: 9px; opacity: .47; }',
        '.other { font: 500 15px/1.45 system-ui; }',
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
    await writeFile(
      path.join(assets, 'example.tsx'),
      [
        "<div style={{ border: '1px solid #ff0000' }} />;",
        '<div style={{ boxShadow: `0 0 ${radius}px rgba(0, 0, 0, .5)` }} />;',
        "<div style={{ backgroundImage: 'url(https://example.test/#abcdef)' }} />;",
        '<p title="See #abcdef" />;',
      ].join('\n'),
    );
    expect(await checkSaulUI(root)).toEqual(
      [
        'assets/board.ts:3: undefined design token --design-Ink',
        'assets/board.ts:4: undefined design token --design-border',
        'assets/board.ts:5: use a design color token in place of #1967d2',
        'assets/example.tsx:1: use a design color token in place of #ff0000',
        'assets/example.tsx:2: use a design color token in place of rgba(0, 0, 0, .5)',
        'assets/view.css:5: undefined design token --design-missing',
        'assets/view.css:6: use a design color token in place of #aaa',
        'assets/view.css:8: duplicate CSS rule .view',
        'assets/view.css:9: off-scale font-weight: 570',
        'assets/view.css:9: off-scale font-size: 17px',
        'assets/view.css:9: off-scale line-height: 1.49',
        'assets/view.css:9: off-scale gap: 4px 7px',
        'assets/view.css:10: off-scale border-radius: 9px',
        'assets/view.css:10: off-scale opacity: .47',
        'assets/view.css:11: off-scale font: 500 15px/1.45 system-ui',
      ].sort(),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
