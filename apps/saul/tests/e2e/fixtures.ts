import { test as base, type PageScreenshotOptions } from '@playwright/test';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  createFixtureServer,
  createSandbox,
  type ExtensionSandbox,
  type FixtureServer,
} from './support.ts';

type ReviewOptions = Pick<PageScreenshotOptions, 'animations' | 'fullPage'>;
type ReviewTarget = { screenshot(options: ReviewOptions & { path: string }): Promise<unknown> };
type ReviewShot = (target: ReviewTarget, name: string, options?: ReviewOptions) => Promise<void>;

export { expect } from '@playwright/test';
export const test = base.extend<
  {
    sandbox: ExtensionSandbox;
    reviewScreenshots: boolean;
    reviewShot: ReviewShot;
    browserToolsFixtures: boolean;
    databaseFixtures: boolean;
    blockChatGPTNetwork: boolean;
  },
  { fixtureServer: FixtureServer }
>({
  // Gate the capture itself, including any viewport changes or CDP work in a target.
  reviewScreenshots: [process.env.SAUL_CAPTURE_REVIEW === '1', { option: true }],
  reviewShot: async ({ reviewScreenshots }, use, info) => {
    await use(async (target, name, options) => {
      if (reviewScreenshots) await target.screenshot({ ...options, path: info.outputPath(name) });
    });
  },
  browserToolsFixtures: [false, { option: true }],
  databaseFixtures: [false, { option: true }],
  blockChatGPTNetwork: [false, { option: true }],
  fixtureServer: [
    async ({}, use) => {
      const server = await createFixtureServer();
      try {
        await use(server);
      } finally {
        await server.close();
      }
    },
    { scope: 'worker' },
  ],
  sandbox: async ({ browserToolsFixtures, databaseFixtures, blockChatGPTNetwork }, use, info) => {
    const artifactsDir = info.outputPath('browser');
    const sandbox = await createSandbox({
      headless: !process.env.HEADED,
      artifactsDir,
      browserToolsFixtures,
      databaseFixtures,
      blockChatGPTNetwork,
    });
    try {
      await use(sandbox);
    } finally {
      const failed = info.status !== info.expectedStatus;
      await sandbox.close(failed);
      if (failed) {
        for (const name of await readdir(artifactsDir)) {
          await info.attach(name.endsWith('.zip') ? 'trace' : name, {
            path: path.join(artifactsDir, name),
            contentType: name.endsWith('.zip')
              ? 'application/zip'
              : name.endsWith('.png')
                ? 'image/png'
                : 'text/plain',
          });
        }
      }
    }
  },
});
