import {
  createFixtureServer,
  createSandbox,
  taggedAnswer,
  configureFixtureProvider,
} from './support.ts';
import { explainSelection } from './driver.ts';

// Uses Node's native TypeScript support (Node >=22.18); no extra runner needed.
const smoke = process.argv.includes('--smoke');
const headless = smoke || process.argv.includes('--headless');
let sandbox: Awaited<ReturnType<typeof createSandbox>> | undefined;
let server: Awaited<ReturnType<typeof createFixtureServer>> | undefined;
let stop!: () => void;
const stopped = new Promise<void>((resolve) => {
  stop = resolve;
});
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  server = await createFixtureServer(taggedAnswer);
  sandbox = await createSandbox({ headless, handleProcessSignals: false });
  const { context, popup } = await sandbox.launch();
  context.once('close', stop);
  await configureFixtureProvider(popup, server.origin);
  await popup.reload();
  const article = await context.newPage();
  await article.goto(`${server.origin}/article`);
  console.log(
    `Saul user-test sandbox\nArticle: ${article.url()}\nPopup: ${popup.url()}\nProfile: ${sandbox.profile}\nMock provider only. Close the browser or press Ctrl+C to clean up.`,
  );
  if (smoke) {
    await explainSelection(article);
    await article
      .getByRole('region', { name: 'Saul explanation' })
      .getByText('Saved', { exact: true })
      .waitFor();
    await popup.getByRole('button', { name: 'History', exact: true }).click();
    await popup
      .locator('.history-title')
      .filter({ hasText: /^Gradient descent/ })
      .waitFor();
    console.log('Sandbox smoke passed: selected, explained, and saved.');
  } else {
    await stopped;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  try {
    await sandbox?.close();
  } finally {
    await server?.close();
  }
  process.removeListener('SIGINT', stop);
  process.removeListener('SIGTERM', stop);
}
