import { configureFixtureProvider, openSettings, settingsSection, summaryMore } from './driver.ts';
import type { Page, Worker } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { installDigestProvider, openDigestReader } from './digest-fixture.ts';
import { pdfFixture } from '../pdf-fixture.ts';
import type { PlanRequest } from '../../shared/protocol/credential-plan.mts';
import type { DigestInspection } from '../../shared/model/call-batch.ts';

test.afterEach(({ fixtureServer }) => {
  fixtureServer.clearHandlers();
});

const evidence = 'Source evidence in a PDF about incentives for innovation. '.repeat(8);
function id(reader: Page) {
  return decodeURIComponent(new URL(reader.url()).hash.slice('#summary/'.length).split('?')[0]!);
}
async function inspect(reader: Page): Promise<DigestInspection> {
  return reader.evaluate(
    async (id) =>
      (
        await chrome.runtime.sendMessage({
          target: 'saul-digest',
          message: { action: 'inspect', id, index: 0 },
        })
      ).result,
    id(reader),
  );
}
async function requests(worker: Worker) {
  return worker.evaluate(() =>
    (
      globalThis as unknown as { digestFixture: { requests: PlanRequest[] } }
    ).digestFixture.requests.filter((r) => r.action === 'generate'),
  );
}
async function choosePdfProcessing(settings: Page, mode: 'local' | 'attachment') {
  await openSettings(settings, 'Actions');
  await settings.getByLabel('PDF processing', { exact: true }).selectOption(mode);
  await expect(settings.getByLabel('PDF processing', { exact: true })).toHaveValue(mode);
}
async function waitForViewer(worker: Worker, source: Page) {
  const tabId = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)!.id!,
    source.url(),
  );
  await expect
    .poll(() => worker.evaluate(async (id) => (await chrome.tabs.get(id)).status, tabId))
    .toBe('complete');
}

test.describe('Call trace recovery', () => {
  test.use({ browserToolsFixtures: true });
  test('capture explains an unreadable viewer and a blocking dialog before PDF retry @capture-summaries', async ({
    sandbox,
    fixtureServer,
    reviewShot,
  }) => {
    const { context, worker, popup } = await sandbox.launch();
    await installDigestProvider(worker);
    const path = '/pdf/0000.00001';
    fixtureServer.setDocument(path, {
      type: 'text/html',
      body: `<title>Research paper</title><iframe srcdoc="${evidence}"></iframe><dialog>Continue</dialog>`,
    });
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + path);
    const reader = await openDigestReader(context, popup, worker, source.url());
    const alert = reader.getByRole('alert');
    const retry = reader.getByRole('button', { name: 'Retry unfinished' });
    await expect(reader.getByRole('status')).toHaveText('Incomplete');
    await expect(alert).toContainText('fewer than 100 readable characters');
    await expect(alert).toContainText('direct .pdf link or the HTML version');
    await reader.reload();
    await expect(alert).toContainText('fewer than 100 readable characters');
    await reader.setViewportSize({ width: 360, height: 760 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await reader.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await expect(alert).toBeVisible();
      await expect(retry).toBeInViewport();
      expect(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await reviewShot(reader, `capture-incomplete-${colorScheme}.png`);
    }
    await source.evaluate(() => document.querySelector('dialog')!.showModal());
    await openSettings(popup, 'Preferences');
    await popup.getByRole('checkbox', { name: 'Min Mode', exact: true }).uncheck();
    await reader.setViewportSize({ width: 960, height: 760 });
    await retry.press('Enter');
    await expect(alert).toContainText('Dismiss it in the source tab and retry');
    expect(await requests(worker)).toHaveLength(0);
    expect((await inspect(reader)).saved).toBeUndefined();

    fixtureServer.setDocument(path, { body: pdfFixture([evidence]) });
    await source.reload();
    await waitForViewer(worker, source);
    await retry.click();
    await expect(reader.getByRole('status')).toHaveText('Saved');
    await expect(alert).toHaveCount(0);
    expect(await requests(worker)).toMatchObject([
      { attachments: [{ type: 'pdf-url', url: source.url() }] },
    ]);
    await popup.evaluate(() =>
      chrome.storage.local.set({
        saul_local_tools_enabled: true,
        saul_local_tools_calls_read: true,
      }),
    );
    const events: { kind: string; reason?: string; traceId: string; attemptId?: string }[] = [];
    let after = 0;
    for (;;) {
      const trace = await popup.evaluate(
        (request) =>
          chrome.runtime.sendMessage({
            target: 'saul-fixture-history-bridge',
            tool: 'saul_history_traces',
            request,
          }),
        { runId: id(reader), after },
      );
      events.push(...trace.result.events);
      if (!trace.result.more) break;
      expect(trace.result.nextAfter).toBeGreaterThan(after);
      after = trace.result.nextAfter;
    }
    expect(events.filter((e) => e.kind === 'capture.failed').map((e) => e.reason)).toEqual([
      'short',
      'dialog',
    ]);
    const captures = events.filter((e) => e.kind === 'capture.started');
    expect(new Set(captures.map((e) => e.traceId)).size).toBe(3);
    expect(new Set(captures.map((e) => e.attemptId)).size).toBe(3);
    expect(events.filter((e) => e.kind === 'retry.accepted')).toHaveLength(2);
    expect(events.filter((e) => e.kind === 'model.requested')).toHaveLength(1);
    expect(events.some((e) => e.kind === 'page.saved')).toBe(true);
  });
});
test('default PDF URL attachments never download bytes, do not claim text equality, and expose exact input', async ({
  reviewShot,
  sandbox,
  fixtureServer,
}) => {
  const { context, worker, popup } = await sandbox.launch();
  await installDigestProvider(worker);
  for (const path of ['/attached.pdf?token=public-test#page=2', '/download-pdf?id=49']) {
    fixtureServer.setDocument(path.split('?')[0]!, { body: pdfFixture([evidence, evidence]) });
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + path);
    // Waiting for Chrome's viewer before measuring excludes its own requests.
    await waitForViewer(worker, source);
    const downloads = fixtureServer.documentRequests.length;
    const reader = await openDigestReader(context, popup, worker, source.url());
    await expect(reader.getByRole('status')).toHaveText('Saved');
    expect(fixtureServer.documentRequests).toHaveLength(downloads);
    const saved = (await inspect(reader)).saved!;
    expect(saved.kind).toBe('pdf-url');
    expect(saved).not.toHaveProperty('text');
    const url = new URL(source.url());
    url.hash = '';
    expect((await requests(worker)).at(-1)).toHaveProperty('attachments', [
      { type: 'pdf-url', url: url.href },
    ]);
    await expect(
      reader.getByText('Original document contents are not stored', { exact: false }).first(),
    ).toBeVisible();
    await reader.getByRole('button', { name: 'Inspect', exact: true }).click();
    await reader.getByText('Captured source', { exact: true }).click();
    await expect(
      reader.getByRole('region', { name: 'PDF URL attachment', exact: true }).locator('pre'),
    ).toContainText(url.href);
    await reader.getByRole('button', { name: 'Compare with current page' }).click();
    await expect(reader.getByRole('region', { name: 'Inspect', exact: true })).toContainText(
      'matching URL does not prove unchanged contents',
    );
    await expect(reader.getByRole('region', { name: 'Inspect', exact: true })).not.toContainText(
      'Text unchanged',
    );
    expect(fixtureServer.documentRequests).toHaveLength(downloads);
    const repeated = await openDigestReader(context, popup, worker, source.url());
    await expect(
      repeated.getByRole('complementary', { name: 'Saved summary reused' }),
    ).toContainText('PDF contents not compared');
    expect(await requests(worker)).toHaveLength(path.startsWith('/attached') ? 1 : 2);
    await reader.setViewportSize({ width: 420, height: 850 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await reader.emulateMedia({ colorScheme });
      expect(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await reviewShot(
        reader,
        `attachment-${path.startsWith('/attached') ? 'pdf' : 'extensionless'}-${colorScheme}.png`,
        { fullPage: true },
      );
    }
  }
});

test('PDF processing saves through Settings; changing it preserves old results and Run again uses local text', async ({
  reviewShot,
  sandbox,
  fixtureServer,
}) => {
  const { context, worker, popup } = await sandbox.launch();
  await installDigestProvider(worker);
  fixtureServer.setDocument('/choice.pdf', { body: pdfFixture([evidence]) });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/choice.pdf');
  const first = await openDigestReader(context, popup, worker, source.url());
  await expect(first.getByRole('status')).toHaveText('Saved');
  const originalId = id(first);
  await choosePdfProcessing(popup, 'local');
  for (const colorScheme of ['light', 'dark'] as const) {
    await popup.emulateMedia({ colorScheme });
    await popup.setViewportSize({ width: 420, height: 850 });
    await settingsSection(popup, 'Actions');
    await popup.getByLabel('PDF processing', { exact: true }).scrollIntoViewIfNeeded();
    await reviewShot(popup, `pdf-settings-${colorScheme}.png`);
  }
  await popup.reload();
  await openSettings(popup, 'Actions');
  await expect(popup.getByLabel('PDF processing', { exact: true })).toHaveValue('local');
  const reused = await openDigestReader(context, popup, worker, source.url());
  await expect(reused.getByRole('complementary', { name: 'Saved summary reused' })).toContainText(
    'PDF processing',
  );
  expect(id(reused)).toBe(originalId);
  expect(await requests(worker)).toHaveLength(1);
  await summaryMore(reused);
  await reused.getByRole('button', { name: 'Run again', exact: true }).click();
  await expect.poll(() => id(reused)).not.toBe(originalId);
  await expect(reused.getByRole('status')).toHaveText('Saved');
  const local = (await inspect(reused)).saved!;
  if (local.kind === 'pdf-url') throw new Error('Expected local source');
  expect(local.text).toContain('incentives for innovation');
  expect((await requests(worker)).at(-1)).not.toHaveProperty('attachments');
  expect((await inspect(first)).saved).toHaveProperty('kind', 'pdf-url');
  // A corrupt new preference must not make saved results unreadable or cause a
  // new run to silently choose another processing method.
  const generations = (await requests(worker)).length;
  await popup.evaluate(async () => {
    await chrome.storage.local.set({ saul_user_settings: { summaryPdfProcessing: 'invalid' } });
  });
  const recovered = await openDigestReader(context, popup, worker, source.url());
  await expect(recovered.getByRole('status')).toHaveText('Saved');
  await expect(
    recovered.getByRole('complementary', { name: 'Saved summary reused' }),
  ).toBeVisible();
  expect(await requests(worker)).toHaveLength(generations);
  await summaryMore(recovered);
  await recovered.getByRole('button', { name: 'Run again', exact: true }).click();
  await expect(recovered.getByRole('alert')).toContainText('Saved PDF processing');
  expect(await requests(worker)).toHaveLength(generations);
});

test('a saved API preset needs local PDF parsing and receives the extracted text after Run again', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context, worker, popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const calls: string[] = [];
  const point = { en: 'PDF finding.', zh: 'PDF 结论。' };
  const answer = JSON.stringify({
    lead: point,
    points: [point, point],
    caution: null,
    flow: [],
    terms: [],
    question: null,
  });
  fixtureServer.setHandler('/v1/chat/completions', (request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk.toString()));
    request.on('end', () => {
      calls.push(body);
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(
        `data: ${JSON.stringify({ choices: [{ delta: { content: answer } }] })}\n\ndata: [DONE]\n\n`,
      );
    });
  });
  await openSettings(popup, 'Actions');
  const preset = popup.getByLabel('Default Model Preset', { exact: true });
  await preset.selectOption('preset-current');
  await expect(preset).toHaveValue('preset-current');

  fixtureServer.setDocument('/api-preset.pdf', { body: pdfFixture([evidence]) });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/api-preset.pdf');
  const reader = await openDigestReader(context, popup, worker, source.url());
  await expect(
    reader.getByText('PDF URL attachments need a ChatGPT plan preset', { exact: false }),
  ).toBeVisible();
  await expect(reader.getByRole('alert')).toContainText(
    'Settings → Actions → Page → PDF processing',
  );
  await expect(reader.getByRole('alert')).toContainText('Run again');
  expect(calls).toHaveLength(0);

  await choosePdfProcessing(popup, 'local');
  await summaryMore(reader);
  await reader.getByRole('button', { name: 'Run again', exact: true }).click();
  await expect(reader.getByRole('status')).toHaveText('Saved');
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0]!)).toMatchObject({ model: 'test-model' });
  expect(calls[0]).toContain('incentives for innovation');
});

test('server attachment failure remains explicit and never falls back to local downloading', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context, worker, popup } = await sandbox.launch();
  await installDigestProvider(worker, false, 'The provider could not read this file URL.');
  fixtureServer.setDocument('/private.pdf', { body: pdfFixture([evidence]) });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/private.pdf');
  const reader = await openDigestReader(context, popup, worker, source.url());
  await expect(reader.getByRole('status')).toHaveText('Incomplete');
  await expect(reader.getByText('No local fallback was used', { exact: false })).toBeVisible();
  const downloads = fixtureServer.documentRequests.length;
  const compared = await openDigestReader(context, popup, worker, source.url());
  await expect(compared.getByRole('complementary', { name: 'Saved summary reused' })).toBeVisible();
  expect(fixtureServer.documentRequests).toHaveLength(downloads);
  expect(await requests(worker)).toHaveLength(1);
});

test('attachment Retry preserves the saved URL and method after restart, preference change and source closure', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context, worker, popup } = await sandbox.launch();
  await installDigestProvider(worker, true);
  fixtureServer.setDocument('/retry-attachment.pdf', { body: pdfFixture([evidence]) });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/retry-attachment.pdf');
  const reader = await openDigestReader(context, popup, worker, source.url());
  await expect(reader.getByRole('status')).toHaveText('Waiting for model…');
  await reader.getByRole('button', { name: 'Stop', exact: true }).click();
  const saved = (await inspect(reader)).saved;
  await choosePdfProcessing(popup, 'local');
  await source.close();
  const route = reader.url();
  const downloads = fixtureServer.documentRequests.length;
  const reopened = await sandbox.launch();
  await installDigestProvider(reopened.worker);
  const restored = await reopened.context.newPage();
  await restored.goto(route);
  expect((await inspect(restored)).saved).toEqual(saved);
  await restored.getByRole('button', { name: 'Retry unfinished' }).click();
  await expect(restored.getByRole('status')).toHaveText('Saved');
  expect((await requests(reopened.worker)).at(-1)).toHaveProperty('attachments', [
    { type: 'pdf-url', url: fixtureServer.origin + '/retry-attachment.pdf' },
  ]);
  expect(fixtureServer.documentRequests).toHaveLength(downloads);
});
