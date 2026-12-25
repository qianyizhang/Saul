import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSite, localSiteRefs } from '../scripts/build-site.mts';

describe('site build', () => {
  it('builds the site with generated Little Clarity tokens and verifies all asset refs', async () => {
    const outDir = mkdtempSync(path.join(tmpdir(), 'saul-site-build-'));
    try {
      const result = await buildSite({ outDir });
      expect(result.checkedRefs).toContain('./design-tokens.css');
      expect(result.checkedRefs).toContain('./styles.css');
      expect(result.checkedRefs).toContain('./assets/saul-reading-light.webp');
      const tokens = readFileSync(path.join(outDir, 'design-tokens.css'), 'utf8');
      expect(tokens).toContain('--design-color-primary:');
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('extracts deduplicated relative asset links and rejects missing targets', async () => {
    expect(
      localSiteRefs('<link href="./styles.css"><img src="./assets/a.webp?v=1"><a href="#2"></a>'),
    ).toEqual(['./assets/a.webp', './styles.css']);

    const sourceDir = mkdtempSync(path.join(tmpdir(), 'saul-site-src-'));
    const outDir = mkdtempSync(path.join(tmpdir(), 'saul-site-out-'));
    try {
      writeFileSync(path.join(sourceDir, 'index.html'), '<img src="./assets/missing.webp">');
      await expect(buildSite({ sourceDir, outDir })).rejects.toThrow('./assets/missing.webp');
    } finally {
      rmSync(sourceDir, { recursive: true, force: true });
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
