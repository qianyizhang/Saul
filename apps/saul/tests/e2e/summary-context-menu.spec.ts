import { openSettings } from './driver.ts';
import { test, expect } from './fixtures.ts';
import { installDigestProvider, openDigestReader } from './digest-fixture.ts';

test('full reader links remain compatible and keep single-page reading clear @smoke @capture-summaries', async ({
  reviewShot,
  sandbox,
  fixtureServer,
}) => {
  const { worker, context, popup } = await sandbox.launch();
  await installDigestProvider(worker, true);
  await worker.evaluate(() => {
    const gate = Promise.withResolvers<void>();
    const { digestFixture } = globalThis as unknown as { digestFixture: object };
    Object.assign(digestFixture, { modelsGate: gate.promise, release: gate.resolve });
  });
  // Chrome rejects update if installation did not register this menu ID.
  await worker.evaluate(() => chrome.contextMenus.update('saul-summarize', { enabled: true }));
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  await source.evaluate(() => {
    document.title = 'How gradient descent finds a minimum';
  });
  const sourceTab = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)!,
    source.url(),
  );
  const reader = await openDigestReader(context, popup, worker, source.url());
  await expect(
    reader.getByRole('heading', { name: 'How gradient descent finds a minimum' }),
  ).toBeVisible();
  const status = reader.getByRole('status');
  await expect(status).toHaveText('Checking available models…');
  await expect(reader.getByRole('timer')).toBeVisible();
  await worker.evaluate(() =>
    (globalThis as unknown as { digestFixture: { release: () => void } }).digestFixture.release(),
  );
  await expect(status).toHaveText('Waiting for model…');
  await expect(reader.getByText(/characters captured/)).toBeVisible();
  await expect(reader.getByRole('progressbar')).toHaveCount(0);
  await expect(reader.getByRole('link', { name: 'Open source · 127.0.0.1' })).toHaveAttribute(
    'href',
    source.url(),
  );
  const readerTab = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)!,
    reader.url(),
  );
  expect(readerTab.windowId).toBe(sourceTab.windowId);
  expect(readerTab.index).toBe(sourceTab.index + 1);
  expect(readerTab.openerTabId).toBe(sourceTab.id);
  await reviewShot(reader, 'single-summary-running.png', { fullPage: true });
  const signal = (phase: 'thinking' | 'output') =>
    worker.evaluate(
      (value) =>
        (
          globalThis as unknown as { digestFixture: { activity: (v: string) => void } }
        ).digestFixture.activity(value),
      phase,
    );
  await signal('thinking');
  await expect(status).toHaveText('Thinking…');
  await signal('output');
  await expect(status).toHaveText('Writing summary…');
  await expect(reader.getByText(/8 characters received/)).toBeVisible();
  await expect(reader.getByRole('timer')).not.toHaveText('0:00');
  await reader.setViewportSize({ width: 360, height: 760 });
  await reader.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  expect(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await reader.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(reader.getByRole('timer')).toHaveCount(0);
  await reader.setViewportSize({ width: 1100, height: 800 });
  await reader.emulateMedia({ colorScheme: 'light' });
  await expect(reader.getByRole('status')).toHaveText('Stopped');
  await worker.evaluate(() => {
    const state = (globalThis as unknown as { digestFixture: { hold: boolean } }).digestFixture;
    state.hold = false;
  });
  await reader.getByRole('button', { name: 'Retry unfinished' }).click();
  await expect(reader.getByRole('status')).toHaveText('Saved');
  await expect(reader.getByRole('heading', { level: 3 })).toHaveCount(0);
  await expect(reader.getByText('A concise source-backed finding.', { exact: true })).toHaveCount(
    3,
  );
  await reviewShot(reader, 'single-summary-ready.png', { fullPage: true });
  const savedUrl = reader.url();
  await source.close();
  await reader.reload();
  await expect(reader.getByRole('status')).toHaveText('Saved');
  await reader.setViewportSize({ width: 360, height: 760 });
  await reader.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await reviewShot(reader, 'single-summary-dark-narrow.png', { fullPage: true });
  expect(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  const back = reader.getByRole('link', { name: 'Saved summaries' });
  await expect(back.locator('svg')).toBeVisible();
  await expect(back.locator('.control-caption')).toHaveCSS('inline-size', '1px');
  await expect(back).toHaveAttribute('href', '#summaries');
  await back.click();
  await expect(
    reader.getByRole('region', { name: 'Saved summaries' }).getByRole('button'),
  ).toHaveCount(1);
  await reader.goto(savedUrl);
  await expect(reader.getByRole('status')).toHaveText('Saved');
  await openSettings(popup, 'Preferences');
  const shortcuts = popup.locator('details.shortcuts');
  await shortcuts.locator('summary').click();
  const command = await popup.evaluate(async () =>
    (await chrome.commands.getAll()).find((command) => command.name === 'saul-summarize'),
  );
  expect(command?.shortcut).toBeTruthy();
  await expect(shortcuts.locator('dl > div').filter({ hasText: 'Run Action…' })).toContainText(
    command!.shortcut!,
  );
  await reviewShot(popup, 'summary-shortcut-settings.png', { fullPage: true });
  const configurationPromise = context.waitForEvent('page');
  await shortcuts.getByRole('button', { name: 'Configure Chrome shortcuts' }).click();
  const configuration = await configurationPromise;
  await expect(configuration).toHaveURL('chrome://extensions/shortcuts');
  await configuration.close();
});

test('single-page setup with no usable Write presets keeps the source and Presets visible @capture-summaries', async ({
  reviewShot,
  sandbox,
  fixtureServer,
}) => {
  const { worker, context, popup } = await sandbox.launch();
  await worker.evaluate(() => {
    chrome.runtime.connectNative = (() => {
      throw new Error('ChatGPT helper is not installed');
    }) as typeof chrome.runtime.connectNative;
  });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const reader = await openDigestReader(context, popup, worker, source.url());
  const setup = reader.getByRole('region', { name: 'Call setup' });
  await expect(setup.getByRole('status')).toContainText('Write');
  await expect(setup.getByRole('link', { name: 'Open presets' })).toBeVisible();
  await expect(setup.getByRole('button', { name: 'Return to source' })).toBeVisible();
  await expect(reader.getByRole('heading', { name: 'Calculus reading fixture' })).toBeVisible();
  await reviewShot(reader, 'single-summary-setup.png', { fullPage: true });
  const settingsOpened = context.waitForEvent('page');
  await setup.getByRole('link', { name: 'Open presets' }).click();
  const settings = await settingsOpened;
  await expect(settings).toHaveURL(/#settings$/);
  await expect(settings.getByRole('region', { name: 'Models', exact: true })).toBeVisible();
});
