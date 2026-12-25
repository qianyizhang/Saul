import { afterEach, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { artifactConfig } from './e2e/artifacts.ts';

afterEach(() => vi.unstubAllEnvs());

it('isolates every report by suite and run and omits HTML for UI Review', () => {
  const root = fileURLToPath(new URL('../../../.artifacts/saul/', import.meta.url));
  for (const suite of ['e2e', 'benchmark'] as const) {
    for (const run of [undefined, 'review-2']) {
      vi.stubEnv('SAUL_TEST_RUN', run);
      vi.stubEnv('SAUL_JSON_REPORT_ONLY', undefined);
      const directory = root + suite + '/' + (run ?? 'latest') + '/';
      const config = artifactConfig(suite);
      expect(config.outputDir).toBe(directory + 'results/');
      const json = ['json', { outputFile: directory + 'results.json' }];
      expect(config.reporter).toContainEqual(json);
      expect(config.reporter).toContainEqual([
        'html',
        { open: 'never', outputFolder: directory + 'report/' },
      ]);
      vi.stubEnv('SAUL_JSON_REPORT_ONLY', '1');
      const reporters = artifactConfig(suite).reporter;
      expect(reporters).toContainEqual(json);
      expect(reporters).not.toContainEqual(['html', expect.anything()]);
    }
  }
});

it.each(['../outside', '.', '', '/tmp/output', 'nested/run'])(
  'rejects unsafe run name %j',
  (run) => {
    vi.stubEnv('SAUL_TEST_RUN', run);
    expect(() => artifactConfig('e2e')).toThrow('SAUL_TEST_RUN');
  },
);
