import { settingsSection } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures.ts';
import { installDigestProvider } from './digest-fixture.ts';

test('full reader links remain compatible and keep single-page reading clear @smoke @capture-summaries', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { worker, context, popup } = await sandbox.launch();
  await installDigestProvider(worker, true);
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
  const readerPromise = context.waitForEvent('page');
  await popup.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({
        type: 'WORKSPACE_TABS',
        action: 'command',
        method: 'saul_summary_open',
        args: { tabIds: [tabId] },
      }),
    sourceTab.id!,
  );
  const reader = await readerPromise;
  await expect(
    reader.getByRole('heading', { name: 'How gradient descent finds a minimum' }),
  ).toBeVisible();
  await expect(reader.getByRole('status')).toHaveText('Running…');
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
  if (reviewScreenshots)
    await reader.screenshot({
      path: info.outputPath('single-summary-running.png'),
      fullPage: true,
    });
  await reader.getByRole('button', { name: 'Stop', exact: true }).click();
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
  if (reviewScreenshots)
    await reader.screenshot({ path: info.outputPath('single-summary-ready.png'), fullPage: true });
  const savedUrl = reader.url();
  await source.close();
  await reader.reload();
  await expect(reader.getByRole('status')).toHaveText('Saved');
  await reader.setViewportSize({ width: 360, height: 760 });
  await reader.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  if (reviewScreenshots)
    await reader.screenshot({
      path: info.outputPath('single-summary-dark-narrow.png'),
      fullPage: true,
    });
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
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Preferences');
  const shortcuts = popup.locator('details.shortcuts');
  await shortcuts.locator('summary').click();
  const command = await popup.evaluate(async () =>
    (await chrome.commands.getAll()).find((command) => command.name === 'saul-summarize'),
  );
  expect(command?.shortcut).toBeTruthy();
  await expect(shortcuts.locator('dl > div').filter({ hasText: 'Run Action…' })).toContainText(
    command!.shortcut!,
  );
  if (reviewScreenshots)
    await popup.screenshot({
      path: info.outputPath('summary-shortcut-settings.png'),
      fullPage: true,
    });
  const configurationPromise = context.waitForEvent('page');
  await shortcuts.getByRole('button', { name: 'Configure Chrome shortcuts' }).click();
  const configuration = await configurationPromise;
  await expect(configuration).toHaveURL('chrome://extensions/shortcuts');
  await configuration.close();
});

test('single-page setup with no usable Write presets keeps the source and Presets visible @capture-summaries', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { worker, context, popup } = await sandbox.launch();
  await worker.evaluate(() => {
    chrome.runtime.connectNative = (() => {
      throw new Error('ChatGPT helper is not installed');
    }) as typeof chrome.runtime.connectNative;
  });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const tabId = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)!.id!,
    source.url(),
  );
  const readerPromise = context.waitForEvent('page');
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
  const reader = await readerPromise;
  const setup = reader.getByRole('region', { name: 'Call setup' });
  await expect(setup.getByRole('status')).toContainText('Write');
  await expect(setup.getByRole('link', { name: 'Open presets' })).toBeVisible();
  await expect(setup.getByRole('button', { name: 'Return to source' })).toBeVisible();
  await expect(reader.getByRole('heading', { name: 'Calculus reading fixture' })).toBeVisible();
  if (reviewScreenshots)
    await reader.screenshot({ path: info.outputPath('single-summary-setup.png'), fullPage: true });
  const settingsOpened = context.waitForEvent('page');
  await setup.getByRole('link', { name: 'Open presets' }).click();
  const settings = await settingsOpened;
  await expect(settings).toHaveURL(/#settings$/);
  await expect(settings.getByRole('region', { name: 'Models', exact: true })).toBeVisible();
});
