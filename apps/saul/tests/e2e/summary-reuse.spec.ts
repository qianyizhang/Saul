import { summaryMore } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures.ts';
import { installDigestProvider, openDigestReader } from './digest-fixture.ts';
import {
  configureFixtureProvider,
  explainSelection,
  getHistory,
  openFirstPageExplanation,
} from './driver.ts';

test('summary reuse compares input without inference; inspection searches large captures and rerun preserves the old result', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { worker, context, popup } = await sandbox.launch();
  await installDigestProvider(worker);
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  await source.evaluate(() => {
    const block = document.createElement('p');
    block.textContent =
      'Evidence and reasoning, with a long readable paragraph. '.repeat(1600) +
      '\nİ [Literal.+] END-OF-CAPTURE';
    (document.querySelector('article') || document.body).append(block);
  });
  const tabId = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((tab) => tab.url === url)!.id!,
    source.url(),
  );
  async function openReader() {
    const opened = context.waitForEvent('page');
    await popup.evaluate(
      (tabId) =>
        chrome.runtime.sendMessage({
          type: 'WORKSPACE_TABS',
          action: 'command',
          method: 'saul_summary_open',
          args: { tabIds: [tabId] },
        }),
      tabId,
    );
    const reader = await opened;
    await expect(reader.getByRole('status')).toHaveText('Saved');
    return reader;
  }
  const first = await openReader();
  const savedRoute = new URL(first.url()).hash;
  const requests = () =>
    worker.evaluate(
      () =>
        (globalThis as unknown as { digestFixture: { requests: unknown[] } }).digestFixture.requests
          .length,
    );
  const initial = await requests();
  const repeated = await openReader();
  expect(new URL(repeated.url()).hash).toBe(savedRoute);
  await expect(repeated.getByRole('complementary', { name: 'Saved summary reused' })).toContainText(
    'Text unchanged',
  );
  expect(await requests()).toBe(initial);
  await source.evaluate(() => {
    document.title = 'Updated article title';
    const block = document.createElement('p');
    block.textContent = 'A newly verified finding changes this article.';
    (document.querySelector('article') || document.body).prepend(block);
  });
  const changed = await openReader();
  const notice = changed.getByRole('complementary', { name: 'Saved summary reused' });
  await expect(notice).toContainText('Text changed');
  await expect(notice).toContainText('Page title');
  expect(await requests()).toBe(initial);
  await worker.evaluate(() => {
    const captureProbe = { count: 0 };
    Object.assign(globalThis, { captureProbe });
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.target === 'saul-digest-capture') captureProbe.count++;
    });
  });
  const captures = () =>
    worker.evaluate(
      () => (globalThis as unknown as { captureProbe: { count: number } }).captureProbe.count,
    );
  const inspector = changed.getByRole('region', { name: 'Inspect', exact: true });
  await changed.getByRole('button', { name: 'Inspect', exact: true }).click();
  const saved = inspector.getByRole('region', { name: 'Captured page text', exact: true });
  const compare = inspector.getByRole('button', { name: 'Compare with current page', exact: true });
  for (const minimum of [true, false]) {
    await popup.evaluate(
      (saul_minimum_mode) => chrome.storage.local.set({ saul_minimum_mode }),
      minimum,
    );
    await expect(changed.locator(`[data-minimum="${minimum}"]`)).toBeVisible();
    await expect(compare).toHaveText('Compare');
  }
  await expect(inspector.getByRole('region', { name: 'Prompt · user', exact: true })).toBeVisible();
  await expect(saved).toBeHidden();
  await inspector.getByText('Captured source', { exact: true }).press('Enter');
  await expect(saved.locator('pre')).toBeVisible();
  await changed.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: async (clipboardFixture: string) => {
        Object.assign(globalThis, { clipboardFixture });
      },
    });
  });
  const capturedFields = inspector.getByRole('button', {
    name: 'Copy captured fields',
    exact: true,
  });
  await capturedFields.click();
  const clipboard = () =>
    changed.evaluate(
      () => (globalThis as unknown as { clipboardFixture: string }).clipboardFixture,
    );
  await expect.poll(clipboard).toContain('Page URL\t' + source.url());
  const prompt = inspector.getByRole('region', { name: 'Prompt · user', exact: true });
  await prompt.getByRole('button', { name: 'Copy Prompt · user', exact: true }).click();
  await expect.poll(clipboard).toContain('END-OF-CAPTURE');
  expect((await saved.locator('pre').textContent())!.length).toBeLessThanOrEqual(6000);
  const search = saved.getByLabel('Search Captured page text');
  await search.fill('not-in-the-capture');
  await expect(saved.locator('pre')).toHaveText('No matching text.');
  await search.fill('[literal.+]');
  await expect(saved.locator('mark')).toHaveText('[Literal.+]');
  await search.fill('END-OF-CAPTURE');
  await expect(saved.locator('mark')).toHaveText('END-OF-CAPTURE');
  expect(await captures()).toBe(0);
  await compare.click();
  await expect(inspector.getByLabel('Current input', { exact: true })).toBeVisible();
  await inspector.getByLabel('Current input', { exact: true }).click();
  await expect(
    inspector.getByRole('region', { name: 'Current page text', exact: true }).locator('pre'),
  ).toContainText('newly verified finding');
  expect(await captures()).toBe(1);
  for (const colorScheme of ['light', 'dark'] as const) {
    await changed.setViewportSize({ width: 360, height: 860 });
    await changed.emulateMedia({ colorScheme });
    await inspector.scrollIntoViewIfNeeded();
    expect(await changed.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (reviewScreenshots)
      await changed.screenshot({ path: info.outputPath(`summary-inspection-${colorScheme}.png`) });
  }
  expect(await requests()).toBe(initial);
  const sourceUrl = source.url();
  await source.close();
  const replacement = await context.newPage();
  await replacement.goto(sourceUrl);
  await replacement.evaluate(() => {
    const block = document.createElement('p');
    block.textContent = 'Evidence available only in the replacement tab.';
    (document.querySelector('article') || document.body).prepend(block);
  });
  const rerun = await openDigestReader(context, popup, worker, sourceUrl);
  await expect(rerun.getByRole('complementary', { name: 'Saved summary reused' })).toBeVisible();
  await expect(rerun).toHaveURL(new RegExp(savedRoute + '$'));
  await rerun.reload();
  await expect(rerun.getByRole('status')).toHaveText('Saved');
  await summaryMore(rerun);
  await rerun.getByRole('button', { name: 'Run again', exact: true }).click();
  await expect.poll(() => new URL(rerun.url()).hash).not.toBe(savedRoute);
  await expect(rerun.getByRole('status')).toHaveText('Saved');
  const generations = await worker.evaluate(() =>
    (
      globalThis as unknown as {
        digestFixture: { requests: { action: string; userPrompt?: string }[] };
      }
    ).digestFixture.requests.filter((r) => r.action === 'generate'),
  );
  expect(generations).toHaveLength(2);
  expect(generations[1]!.userPrompt).toContain('Evidence available only in the replacement tab.');
  await first.reload();
  await expect(first.getByRole('heading', { level: 2 })).toHaveText('Calculus reading fixture');
  await expect(first.getByRole('status')).toHaveText('Saved');
  await rerun.getByRole('button', { name: 'Inspect', exact: true }).click();
  await rerun.getByRole('button', { name: 'Compare with current page' }).click();
  await rerun.getByLabel('Current input', { exact: true }).click();
  await replacement.close();
  await rerun.getByRole('button', { name: 'Compare with current page' }).click();
  await expect(rerun.getByRole('region', { name: 'Inspect', exact: true })).toContainText(
    'Current input not verified',
  );
  await rerun.getByText('Captured source', { exact: true }).click();
  await expect(
    rerun.getByRole('region', { name: 'Captured page text', exact: true }).locator('pre'),
  ).toBeVisible();
});

test('repeated reading actions disclose reuse and input drift, then explicitly run fresh input', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const initial = fixtureServer.requests.length;
  await explainSelection(source);
  await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
  await openFirstPageExplanation(source);
  await source.getByRole('button', { name: 'Close explanation', exact: true }).click();
  await explainSelection(source);
  const notice = source.getByRole('complementary', { name: 'Saved result reused' });
  await expect(notice).toContainText('Text unchanged');
  expect(fixtureServer.requests.length).toBe(initial + 1);
  await source.getByRole('button', { name: 'Close explanation', exact: true }).click();
  await source.locator('#concept').evaluate((element) => {
    element.parentElement!.append(' Additional evidence beyond the captured context.');
    document.title = 'Updated context for the same selected passage';
  });
  await explainSelection(source);
  await expect(notice).toContainText('Text changed');
  expect(fixtureServer.requests.length).toBe(initial + 1);
  if (reviewScreenshots) await source.screenshot({ path: info.outputPath('reading-reuse.png') });
  const runAgain = notice.getByRole('button', {
    name: 'Run again with current input',
    exact: true,
  });
  await expect(runAgain).toHaveText('Run again');
  await runAgain.click();
  await expect.poll(() => fixtureServer.requests.length).toBe(initial + 2);
  await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
  expect(fixtureServer.requests.at(-1)!.body).toContain(
    'Updated context for the same selected passage',
  );
});

test('different pages summarize together while repeated actions reopen the matching attempt', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context, worker, popup } = await sandbox.launch();
  await installDigestProvider(worker, true);
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const tabId = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((tab) => tab.url === url)!.id!,
    source.url(),
  );
  const openReader = () => openDigestReader(context, popup, worker, source.url());
  const first = await openReader();
  await expect(first.getByRole('status')).toHaveText('Running…');
  const id = new URL(first.url()).hash;
  const otherSource = await context.newPage();
  await otherSource.goto(fixtureServer.origin + '/anchors');
  const other = await openDigestReader(context, popup, worker, otherSource.url());
  await expect(other.getByRole('status')).toHaveText('Running…');
  expect(new URL(other.url()).hash).not.toBe(id);
  const activeStreams = () =>
    worker.evaluate(
      () => (globalThis as unknown as { digestFixture: { active: number } }).digestFixture.active,
    );
  await expect.poll(activeStreams).toBe(2);
  const planRequests = () =>
    worker.evaluate(() =>
      (
        globalThis as unknown as { digestFixture: { requests: { action: string }[] } }
      ).digestFixture.requests.map((request) => request.action),
    );
  const beforeReuse = await planRequests();
  const active = await openReader();
  await expect(active.getByRole('status')).toHaveText('Running…');
  await expect(active.getByRole('complementary', { name: 'Saved summary reused' })).toContainText(
    'Existing summary reopened',
  );
  expect(new URL(active.url()).hash).toBe(id);
  expect(await planRequests()).toEqual(beforeReuse);
  const conflict = await popup.evaluate(
    ({ tabId, previousBatchId }) =>
      chrome.runtime.sendMessage({
        target: 'saul-call-launch',
        message: { id: crypto.randomUUID(), tabIds: [tabId], previousBatchId },
      }),
    { tabId, previousBatchId: decodeURIComponent(id.slice('#summary/'.length)) },
  );
  expect(conflict).toMatchObject({
    success: false,
    error: expect.stringContaining('A summary is already running for one of these pages.'),
  });
  const afterConflict = await planRequests();
  expect(afterConflict.filter((action) => action === 'generate')).toEqual(['generate', 'generate']);
  await active.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(active.getByRole('status')).toHaveText('Stopped');
  await expect(first.getByRole('status')).toHaveText('Stopped');
  await expect.poll(activeStreams).toBe(1);
  await expect(other.getByRole('status')).toHaveText('Running…');
  const stopped = await openReader();
  await expect(stopped.getByRole('status')).toHaveText('Stopped');
  await expect(stopped.getByRole('complementary', { name: 'Saved summary reused' })).toContainText(
    'Saved attempt reopened',
  );
  expect(new URL(stopped.url()).hash).toBe(id);
  expect(await planRequests()).toEqual(afterConflict);
  await stopped.getByRole('button', { name: 'Retry unfinished' }).click();
  await expect.poll(activeStreams).toBe(2);
  await worker.evaluate(() => {
    const { finishes } = (
      globalThis as unknown as {
        digestFixture: { finishes: Map<string, () => void> };
      }
    ).digestFixture;
    for (const finish of finishes.values()) finish();
  });
  await expect(stopped.getByRole('status')).toHaveText('Saved');
  await expect(other.getByRole('status')).toHaveText('Saved');
  expect((await planRequests()).filter((action) => action === 'generate')).toHaveLength(3);
});
