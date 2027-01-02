import { openSettings, summaryMore } from './driver.ts';
import { test, expect } from './fixtures.ts';
import { installDigestProvider, openDigestReader } from './digest-fixture.ts';
import type { PlanRequest } from '../../shared/protocol/credential-plan.mts';
import type { DigestBatch } from '../../shared/model/call-batch.ts';
import { readFile } from 'node:fs/promises';

test.describe('full-page History', () => {
  test.use({ browserToolsFixtures: true });
  test('one request includes the discussion tail and agents can read only granted trace metadata', async ({
    sandbox,
    fixtureServer,
  }) => {
    const { context, popup, worker } = await sandbox.launch();
    await installDigestProvider(worker);
    const page = await context.newPage();
    await page.goto(fixtureServer.origin + '/article#private-fragment');
    await page.setContent(
      '<title>Private heading</title><article>First visible line</article><section>' +
        'discussion 🐾 '.repeat(20000) +
        '</section><footer>Last visible comment</footer><p hidden>private hidden</p>',
    );
    const reader = await openDigestReader(context, popup, worker, page.url());
    await expect(reader.getByRole('status')).toHaveText('Saved');
    const requests = await worker.evaluate(() =>
      (
        globalThis as unknown as { digestFixture: { requests: PlanRequest[] } }
      ).digestFixture.requests.filter((r) => r.action === 'generate'),
    );
    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    const parts = [request.userPrompt, ...(request.additionalUserMessages ?? [])];
    expect(parts.length).toBeGreaterThan(1);
    const full = parts.map((p) => (JSON.parse(p) as { text: string }).text).join('');
    expect(full).toContain('First visible line');
    expect(full).toContain('Last visible comment');
    expect(full).not.toContain('private hidden');
    const id = new URL(reader.url()).hash.slice('#summary/'.length).split('?')[0]!;
    const traces = () =>
      popup.evaluate(
        (traceId: string) =>
          chrome.runtime.sendMessage({
            target: 'saul-fixture-history-bridge',
            tool: 'saul_history_traces',
            request: { traceId, limit: 100 },
          }),
        id,
      );
    await openSettings(popup, 'Preferences');
    await popup.getByRole('checkbox', { name: 'Local tool access', exact: true }).check();
    const read = (tool: string) =>
      popup.evaluate(
        ({ tool, runId }) =>
          chrome.runtime.sendMessage({
            target: 'saul-fixture-history-bridge',
            tool,
            request: { runId },
          }),
        { tool, runId: id },
      );
    await popup.evaluate(() => chrome.storage.local.set({ saul_local_tools_trace_read: true }));
    const access = popup.getByRole('checkbox', { name: /Calls Read/ });
    await expect(access).not.toBeChecked();
    expect((await traces()).error).toContain('Enable Calls Read');
    expect((await read('saul_history_call')).error).toContain('Enable Calls Read');
    expect((await read('saul_history_trace_overview')).error).toContain('Enable Calls Read');
    await access.check();
    await expect
      .poll(async () => (await traces()).result?.events)
      .toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'reader.requested' }),
          expect.objectContaining({ kind: 'launch.account' }),
          expect.objectContaining({ kind: 'launch.models' }),
          expect.objectContaining({ kind: 'launch.recheck' }),
          expect.objectContaining({ kind: 'run.created' }),
          expect.objectContaining({
            kind: 'capture.ready',
            characters: full.length,
            truncated: false,
          }),
          expect.objectContaining({ kind: 'model.requested', messages: parts.length }),
          expect.objectContaining({ kind: 'model.completed' }),
          expect.objectContaining({ kind: 'page.saved' }),
        ]),
      );
    expect((await read('saul_history_call')).result).toMatchObject({
      status: 'completed',
      output: expect.any(String),
    });
    expect((await read('saul_history_trace_overview')).result.traces).toMatchObject([
      { runId: id, requests: 1, attempts: 1, failures: 0 },
    ]);
    expect(JSON.stringify(await traces())).not.toMatch(
      /Private heading|private-fragment|discussion|visible comment/,
    );
    await reader.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(reader.getByText(id, { exact: true })).toBeVisible();
    const reopened = await openDigestReader(context, popup, worker, page.url());
    await expect(
      reopened.getByRole('complementary', { name: 'Saved summary reused' }),
    ).toBeVisible();
    const runEvents = () =>
      popup.evaluate(
        (runId: string) =>
          chrome.runtime.sendMessage({
            target: 'saul-fixture-history-bridge',
            tool: 'saul_history_traces',
            request: { runId },
          }),
        id,
      );
    await expect
      .poll(async () => (await runEvents()).result?.events)
      .toEqual(
        expect.arrayContaining([expect.objectContaining({ kind: 'run.reused', runId: id })]),
      );
    await access.uncheck();
    await expect.poll(async () => (await traces()).error).toContain('Enable Calls Read');
    expect((await read('saul_history_call')).error).toContain('Enable Calls Read');
    expect((await read('saul_history_trace_overview')).error).toContain('Enable Calls Read');
  });
});

test('summary status recovers from lost reads without repeating a start or inference', async ({
  sandbox,
  fixtureServer,
}) => {
  const { worker, context, popup } = await sandbox.launch();
  await installDigestProvider(worker, true);
  await context.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:') return;
    const original = chrome.runtime.sendMessage.bind(chrome.runtime) as (
      input: unknown,
    ) => Promise<unknown>;
    const gate = Promise.withResolvers<void>();
    const probe = { starts: 0, reads: 0, inFlight: 0, maxInFlight: 0, release: gate.resolve };
    Object.assign(globalThis, { summaryStatusProbe: probe });
    chrome.runtime.sendMessage = (async (input: {
      target?: string;
      message?: { action?: string };
    }) => {
      if (input.target === 'saul-call-launch') probe.starts++;
      if (input.target !== 'saul-digest' || input.message?.action !== 'get') return original(input);
      const read = ++probe.reads;
      probe.inFlight++;
      probe.maxInFlight = Math.max(probe.inFlight, probe.maxInFlight);
      try {
        if (read === 1 || read === 3)
          return { success: false, error: 'Fixture temporarily lost the summary status read.' };
        if (read === 4) await gate.promise;
        return await original(input);
      } finally {
        probe.inFlight--;
      }
    }) as typeof chrome.runtime.sendMessage;
  });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const reader = await openDigestReader(context, popup, worker, source.url());
  const failure = reader.getByRole('alert').filter({ hasText: 'Could not read summary status' });
  await expect(failure).toBeVisible();
  const refresh = reader.getByRole('button', { name: 'Refresh status', exact: true });
  await refresh.click();
  await expect(reader.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(failure).toBeVisible();
  await refresh.click();
  await refresh.click();
  const beforeRecovery = await reader.evaluate(() => {
    const probe = (
      globalThis as typeof globalThis & {
        summaryStatusProbe: { starts: number; reads: number; maxInFlight: number };
      }
    ).summaryStatusProbe;
    return { starts: probe.starts, reads: probe.reads, maxInFlight: probe.maxInFlight };
  });
  expect(beforeRecovery).toEqual({ starts: 1, reads: 4, maxInFlight: 1 });
  await expect
    .poll(() =>
      worker.evaluate(
        () =>
          (globalThis as typeof globalThis & { digestFixture: { active: number } }).digestFixture
            .active,
      ),
    )
    .toBe(1);
  const inference = await worker.evaluate(() => {
    const state = (
      globalThis as typeof globalThis & {
        digestFixture: { requests: PlanRequest[]; finishes: Map<string, () => void> };
      }
    ).digestFixture;
    for (const finish of state.finishes.values()) finish();
    return state.requests.filter((request) => request.action === 'generate').length;
  });
  expect(inference).toBe(1);
  await reader.evaluate(() => {
    (
      globalThis as typeof globalThis & { summaryStatusProbe: { release: () => void } }
    ).summaryStatusProbe.release();
  });
  await expect(reader.getByRole('status')).toHaveText('Saved');
  await expect(failure).toHaveCount(0);
  await expect(reader.getByText('A concise source-backed finding.').first()).toBeVisible();
});

test('a rejected summary result remains unavailable until the user retries', async ({
  sandbox,
  fixtureServer,
}) => {
  const { worker, context, popup } = await sandbox.launch();
  await installDigestProvider(worker);
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const calls = () =>
    worker.evaluate(
      () =>
        (
          globalThis as unknown as { digestFixture: { requests: PlanRequest[] } }
        ).digestFixture.requests.filter((request) => request.action === 'generate').length,
    );
  sandbox.rejectHistoryWriteOnce(
    ({ type, payload }) =>
      type === 'DB_DIGEST_ITEM' &&
      (payload as { item: { status: string } }).item.status === 'completed',
  );
  const reader = await openDigestReader(context, popup, worker, source.url());
  await expect(reader.getByRole('alert')).toContainText('Could not save summary progress');
  await expect(reader.getByText('A concise source-backed finding.').first()).toHaveCount(0);
  expect(await calls()).toBe(1);
  await reader.reload();
  await expect(reader.getByRole('alert')).toContainText('Could not save summary progress');
  expect(await calls()).toBe(1);
  await reader.getByRole('button', { name: 'Retry unfinished', exact: true }).click();
  await expect(reader.getByRole('status')).toContainText('Saved');
  await expect(reader.getByText('A concise source-backed finding.').first()).toBeVisible();
  expect(await calls()).toBe(2);
});

test('programmatic summary opens immediately, runs two streams, survives closure and persists with export @smoke @capture-summaries @capture-popup', async ({
  reviewShot,
  reviewScreenshots,
  sandbox,
  fixtureServer,
}) => {
  const { worker, context, popup } = await sandbox.launch();
  await installDigestProvider(worker, true);
  const sources = [];
  for (let i = 0; i < 3; i++) {
    const page = await context.newPage();
    await page.goto(fixtureServer.origin + '/article#summary=' + i);
    await page.evaluate((i) => {
      document.title = 'Summary source ' + i;
    }, i);
    sources.push(page);
  }
  await sources[1]!.setContent(
    '<title>Summary source 1</title><article>' +
      'Article evidence. '.repeat(25) +
      '</article><section id="comments">A loaded discussion counterargument.</section>',
  );
  const denied = await worker.evaluate(async () => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url?.includes('/article#summary=0'))!;
    return (
      await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        func: () =>
          chrome.runtime.sendMessage({ target: 'saul-digest', message: { action: 'list' } }),
      })
    )[0]!.result;
  });
  expect(denied).toMatchObject({ success: false, error: 'Extension workspace only' });
  await popup.getByRole('button', { name: 'Window', exact: true }).click();
  for (let i = 0; i < 3; i++)
    await popup.getByRole('checkbox', { name: 'Select Summary source ' + i, exact: true }).check();
  const readerPromise = context.waitForEvent('page');
  await popup.evaluate(
    async (urls) => {
      const tabs = await chrome.tabs.query({});
      const tabIds = urls.map((url) => tabs.find((tab) => tab.url === url)!.id!);
      await chrome.runtime.sendMessage({
        type: 'WORKSPACE_TABS',
        action: 'command',
        method: 'saul_summary_open',
        args: { tabIds },
      });
    },
    sources.map((source) => source.url()),
  );
  const reader = await readerPromise;
  await expect(reader.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect
    .poll(() =>
      worker.evaluate(
        () => (globalThis as unknown as { digestFixture: { active: number } }).digestFixture.active,
      ),
    )
    .toBe(2);
  const readerUrl = reader.url();
  await reader.close();
  await popup.close();
  const reopened = await context.newPage();
  await reopened.goto(readerUrl);
  await expect(reopened.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await reopened.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(reopened.getByRole('button', { name: 'Retry unfinished' })).toBeVisible();
  await sources[0]!.close();
  await worker.evaluate(() => {
    (globalThis as unknown as { digestFixture: { hold: boolean } }).digestFixture.hold = false;
  });
  await reopened.getByRole('button', { name: 'Retry unfinished' }).click();
  await expect(reopened.getByRole('status')).toContainText('3 pages summarized');
  const batchTitle = 'Summary source 0 + 2 more';
  await expect(reopened.getByRole('heading', { name: batchTitle, exact: true })).toBeVisible();
  await expect(reopened.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
  const downloading = reopened.waitForEvent('download');
  await summaryMore(reopened);
  await reopened.getByRole('button', { name: 'Export HTML' }).click();
  const html = await readFile((await (await downloading).path())!, 'utf8');
  expect(html).toContain(`<h1>${batchTitle}</h1>`);
  expect(html).toContain('/article#summary=0');
  expect(html.indexOf('A concise source-backed finding.')).toBeLessThan(
    html.indexOf('简明且基于来源的结论。'),
  );
  expect(html).not.toContain('accountId');
  const evidence = await worker.evaluate(() => {
    const state = (
      globalThis as unknown as { digestFixture: { requests: PlanRequest[]; maxActive: number } }
    ).digestFixture;
    return {
      maxActive: state.maxActive,
      requests: state.requests.filter((r) => r.action === 'generate'),
    };
  });
  expect(evidence.maxActive).toBe(2);
  expect(evidence.requests).toHaveLength(5);
  expect(
    evidence.requests.some(
      (r) => r.action === 'generate' && r.userPrompt.includes('loaded discussion counterargument'),
    ),
  ).toBe(true);
  await reviewShot(reopened, 'summary-reader.png', { fullPage: true });
  await reopened.setViewportSize({ width: 420, height: 760 });
  await reopened.emulateMedia({ colorScheme: 'dark' });
  if (reviewScreenshots) {
    // The restored reader can repeat the viewport in a full-page capture.
    await reopened.bringToFront();
    await reviewShot(reopened, 'summary-reader-dark-narrow.png');
  }
  expect(await reopened.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  const id = new URL(readerUrl).hash.slice('#summary/'.length).split('?')[0]!;
  const relaunched = await sandbox.launch();
  await relaunched.popup.getByRole('button', { name: 'Summaries', exact: true }).click();
  const savedEntry = relaunched.popup
    .getByRole('region', { name: 'Saved summaries' })
    .getByRole('button');
  await expect(savedEntry).toContainText(batchTitle);
  await reviewShot(relaunched.popup, 'popup-summaries.png', { fullPage: true });
  const batch = await relaunched.popup.evaluate(async (id) => {
    const reply = await chrome.runtime.sendMessage({
      target: 'saul-digest',
      message: { action: 'get', id },
    });
    return reply.result as DigestBatch;
  }, id);
  expect(batch.items.map((i) => i.status)).toEqual(['completed', 'completed', 'completed']);
  expect(batch.items.map((i) => i.url)).toEqual(
    [0, 1, 2].map((i) => fixtureServer.origin + '/article#summary=' + i),
  );

  const restoredReader = await relaunched.context.newPage();
  await restoredReader.setViewportSize({ width: 420, height: 760 });
  await restoredReader.emulateMedia({ colorScheme: 'dark' });
  await restoredReader.goto(readerUrl);
  const readerArticle = restoredReader.getByRole('article', { name: 'Summary reader' });
  await expect(readerArticle.getByRole('heading', { name: batchTitle, exact: true })).toBeVisible();
  const remove = readerArticle.getByRole('button', { name: 'Delete summary', exact: true });
  const dialog = restoredReader.getByRole('dialog', { name: 'Delete summary?' });
  await summaryMore(restoredReader);
  await remove.click();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await reviewShot(restoredReader, 'summary-reader-delete-confirmation-dark-narrow.png');
  await restoredReader.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(readerArticle.getByRole('heading', { name: batchTitle, exact: true })).toBeVisible();
  await summaryMore(restoredReader);
  await remove.click();
  await dialog.getByRole('button', { name: 'Delete summary', exact: true }).click();
  await expect(restoredReader).toHaveURL(/#summaries$/);
  await expect(restoredReader.getByText(batchTitle, { exact: true })).toHaveCount(0);
});
