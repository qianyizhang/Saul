import { defineConfig, type ReporterDescription } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Curated review PNGs are separate from always-on failure screenshots/traces.
export const reviewScreenshots = process.env.SAUL_CAPTURE_REVIEW === '1';

export function artifactConfig(suite: 'e2e' | 'benchmark') {
  const run = process.env.SAUL_TEST_RUN ?? 'latest';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(run)) {
    throw new Error('SAUL_TEST_RUN must contain only letters, digits, underscores or hyphens.');
  }
  const directory = new URL(`../../../../.artifacts/saul/${suite}/${run}/`, import.meta.url);
  const reporter: ReporterDescription[] = [
    ['list'],
    ['json', { outputFile: fileURLToPath(new URL('results.json', directory)) }],
  ];
  if (process.env.SAUL_JSON_REPORT_ONLY !== '1')
    reporter.push([
      'html',
      { open: 'never', outputFolder: fileURLToPath(new URL('report/', directory)) },
    ]);
  return defineConfig({ outputDir: fileURLToPath(new URL('results/', directory)), reporter });
}
