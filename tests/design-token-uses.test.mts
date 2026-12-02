import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { checkSaulTokenUses } from '../design/check-saul-token-uses.mts';

it('reports undefined CSS and inline token names at their use sites', async () => {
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
      ].join('\n'),
    );
    await writeFile(
      path.join(assets, 'board.ts'),
      [
        '// var(--design-comment)',
        "const known = 'var(--design-ink)';",
        "const typo = 'var(--design-Ink)';",
        'const style = `border: ${width}px solid var(--design-border)`;',
      ].join('\n'),
    );
    expect(await checkSaulTokenUses(root)).toEqual([
      'assets/board.ts:3: undefined design token --design-Ink',
      'assets/board.ts:4: undefined design token --design-border',
      'assets/view.css:5: undefined design token --design-missing',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
