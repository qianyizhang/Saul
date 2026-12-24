import { generateKeyPairSync } from 'node:crypto';
import { openActionModal, openPresetModal, settingsSection } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures.ts';
import { configureFixtureProvider } from './support.ts';

test('permission effects follow access levels in both modes and helper setup repairs the bridge', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup, worker } = await sandbox.launch();
  await worker.evaluate(() => {
    const original = chrome.runtime.connectNative.bind(chrome.runtime);
    const fixture = { installed: false };
    Object.assign(globalThis, { tabHelperFixture: fixture });
    chrome.runtime.connectNative = ((name: string) => {
      if (name !== 'com.saul.tabs') return original(name);
      return {
        onMessage: {
          addListener(listener: (message: unknown) => void) {
            if (fixture.installed) queueMicrotask(() => listener({ type: 'ready' }));
          },
        },
        onDisconnect: {
          addListener(listener: () => void) {
            if (fixture.installed) return;
            queueMicrotask(() => {
              Object.defineProperty(chrome.runtime, 'lastError', {
                configurable: true,
                value: { message: 'Specified native messaging host not found.' },
              });
              try {
                listener();
              } finally {
                Reflect.deleteProperty(chrome.runtime, 'lastError');
              }
            });
          },
        },
        disconnect() {},
      } as unknown as chrome.runtime.Port;
    }) as typeof chrome.runtime.connectNative;
  });
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Preferences');
  const toggle = popup.getByRole('checkbox', { name: 'Min Mode', exact: true });
  const master = popup.getByRole('checkbox', { name: 'Local tool access', exact: true });
  const organize = popup.getByRole('checkbox', { name: 'Organize tabs and windows', exact: true });
  const pages = popup.getByRole('combobox', { name: 'Pages', exact: true });
  const annotations = popup.getByRole('combobox', { name: 'Annotations', exact: true });
  await expect(master).not.toBeChecked();
  await expect(pages).toBeHidden();
  await master.check();
  await expect(organize).not.toBeChecked();
  await expect(pages).toHaveValue('off');
  await expect(annotations).toHaveValue('off');

  const effects = [
    ['off', /cannot access page content/, /cannot access saved notes or screenshots/],
    ['read', /Read live page content and preview/, /Read saved notes and screenshots/],
    ['write', /Read and change pages.*sends page content/, /add, edit or remove notes/],
  ] as const;
  for (const minimum of [true, false]) {
    await toggle.setChecked(minimum);
    await expect(popup.getByText(/Allows local apps to read tab titles/)).toBeVisible();
    await expect(popup.getByText('Incognito tabs are excluded')).toBeVisible({ visible: !minimum });
    for (const [level, pageEffect, annotationEffect] of effects) {
      await pages.selectOption(level);
      await annotations.selectOption(level);
      await expect(pages).toHaveAccessibleDescription(pageEffect);
      await expect(annotations).toHaveAccessibleDescription(annotationEffect);
      await expect(popup.getByText(pageEffect)).toBeVisible();
      await expect(popup.getByText(annotationEffect)).toBeVisible();
    }
  }
  await pages.selectOption('read');
  await master.uncheck();
  await expect(pages).toBeHidden();
  await master.check();
  await expect(pages).toHaveValue('read');
  await expect(annotations).toHaveValue('write');

  const localTools = master.locator('xpath=ancestor::section[1]');
  if (reviewScreenshots)
    await localTools.screenshot({ path: info.outputPath('integrations-standard.png') });
  await toggle.check();
  if (reviewScreenshots)
    await localTools.screenshot({ path: info.outputPath('integrations-min.png') });
  await popup.setViewportSize({ width: 390, height: 720 });
  await popup.emulateMedia({ colorScheme: 'dark' });
  expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(localTools.getByRole('alert')).toContainText('Chrome could not find the tab helper');
  await expect(localTools.getByRole('button', { name: 'Reconnect', exact: true })).toHaveCount(0);
  if (reviewScreenshots)
    await localTools.screenshot({ path: info.outputPath('integrations-min-narrow-dark.png') });
  await localTools.getByRole('button', { name: 'Set up tab helper', exact: true }).press('Enter');
  const setup = localTools.locator('summary.preference-row').filter({ hasText: 'Helper setup' });
  await expect(setup).toBeFocused();
  await expect(
    localTools.getByRole('button', { name: 'Copy setup command', exact: true }),
  ).toBeVisible();
  // A pairing alone must allow reconnection, without enabling profile-wide tools.
  await master.uncheck();
  await expect(localTools.getByText('Bridge off')).toBeHidden();
  const agent = popup.getByRole('region', { name: 'Agent access' });
  await agent.locator('summary.preference-row').click();
  await agent.getByText('Pair manually', { exact: true }).click();
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  await agent
    .getByLabel('Public pairing code')
    .fill('saul1.reader.' + publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
  await agent.getByRole('button', { name: 'Pair for sharing' }).click();
  await expect(localTools.getByRole('alert')).toContainText('Chrome could not find the tab helper');
  await expect(master).not.toBeChecked();
  const copy = localTools.getByRole('button', { name: 'Copy setup command' });
  expect(
    await copy.evaluate(
      (button) =>
        button.getBoundingClientRect().right <=
        button.closest('.command-copy')!.getBoundingClientRect().right,
    ),
  ).toBe(true);
  if (reviewScreenshots)
    await localTools.screenshot({ path: info.outputPath('integrations-paired-narrow-dark.png') });
  await worker.evaluate(() => {
    (
      globalThis as unknown as { tabHelperFixture: { installed: boolean } }
    ).tabHelperFixture.installed = true;
  });
  await localTools.getByRole('button', { name: 'Reconnect after setup', exact: true }).click();
  await expect(localTools.getByRole('status')).toHaveText('Connected to native host');
  await expect(localTools.getByRole('alert')).toHaveCount(0);
});

test('focused settings preserves drafts across sections and keeps Min Mode concise @smoke', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup: toolbar, context } = await sandbox.launch();
  const popup = await context.newPage();
  await popup.goto(toolbar.url().replace('popup.html', 'library.html'));
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(popup.getByRole('main')).toHaveCount(1);
  await expect(
    popup
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Actions' }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(popup.getByLabel('Response language', { exact: true })).toBeVisible();
  await expect(popup.getByLabel('Page action', { exact: true })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  await expect(
    popup.getByRole('button', { name: 'Reload saved settings', exact: true }),
  ).toHaveCount(0);
  const identity = await popup.evaluate(async () => {
    const response = await fetch(chrome.runtime.getURL('/build-info.json'));
    const info = (await response.json()) as { build: string };
    return { version: chrome.runtime.getManifest().version, build: info.build.slice(0, 12) };
  });
  await settingsSection(popup, 'Preferences');
  await expect(popup.getByLabel('Saul version', { exact: true })).toHaveText(
    `Version ${identity.version} · Build ${identity.build}`,
  );
  await expect(popup.getByLabel('Model name', { exact: true })).toBeHidden();
  await openPresetModal(popup, /^Saul illustration\b/);
  const presetDialog = popup.getByRole('dialog');
  await expect(presetDialog.getByLabel('Preset name', { exact: true })).toHaveValue(
    'Saul illustration',
  );
  await presetDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    popup.getByRole('list', { name: 'Model presets' }).getByRole('button', { name: /^Current/ }),
  ).toContainText('Default');
  await openPresetModal(popup, /^Current\b/);
  await expect(presetDialog.getByLabel('Preset name', { exact: true })).toHaveValue('Current');
  await presetDialog.getByLabel('Model name', { exact: true }).fill('');
  await presetDialog.getByLabel('Model name', { exact: true }).pressSequentially('draft-model');
  await expect(presetDialog.getByLabel('Model name', { exact: true })).toBeFocused();
  await presetDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await popup
    .getByRole('dialog', { name: 'Discard unsaved changes?' })
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await expect(presetDialog.getByLabel('Model name', { exact: true })).toHaveValue('draft-model');
  await presetDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(presetDialog).toHaveCount(0);
  const addPreset = popup.getByRole('button', { name: 'Add preset', exact: true });
  await expect(addPreset).toHaveText('');
  await expect(addPreset).toHaveAttribute('title', 'Add preset');
  await settingsSection(popup, 'Actions');
  await expect(popup.getByLabel('Response language', { exact: true })).toBeVisible();
  const actionList = popup.getByRole('list', { name: 'Reading actions', exact: true });
  await expect(actionList).toHaveCSS('list-style-type', 'none');
  await openActionModal(popup, 'Explain');
  const actionDialog = popup.getByRole('dialog');
  await expect(actionDialog.getByLabel('Template syntax', { exact: true })).toBeHidden();
  await actionDialog.getByLabel('Action name', { exact: true }).fill('Careful reading');
  await actionDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(actionDialog).toHaveCount(0);
  await popup.getByLabel('Include with selected text', { exact: true }).click();
  await popup.getByLabel('Section heading', { exact: true }).uncheck();
  await popup.reload();
  await settingsSection(popup, 'Models');
  await expect(
    popup.getByRole('list', { name: 'Model presets', exact: true }).getByText(/draft-model/),
  ).toBeVisible();
  await openPresetModal(popup, /^Current\b/);
  await expect(presetDialog.getByRole('combobox', { name: 'Connection', exact: true })).toHaveValue(
    'openai-compatible',
  );
  await expect(
    presetDialog.getByRole('combobox', { name: 'API profile', exact: true }),
  ).toHaveValue('default');
  await expect(presetDialog.getByLabel('Model name', { exact: true })).toHaveValue('draft-model');
  await presetDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await settingsSection(popup, 'Actions');
  await expect(actionList.getByText('Careful reading', { exact: true })).toBeVisible();
  await popup.getByLabel('Include with selected text', { exact: true }).click();
  await expect(popup.getByLabel('Section heading', { exact: true })).not.toBeChecked();
  for (const section of ['Models', 'Actions', 'Preferences', 'Connections'] as const) {
    await settingsSection(popup, section);
    if (section === 'Actions')
      await popup.getByLabel('Include with selected text', { exact: true }).click();
    for (const width of [390, 640, 1100]) {
      await popup.setViewportSize({ width, height: 720 });
      if (section === 'Models') {
        const heading = popup.getByRole('heading', { name: 'Models', exact: true });
        await expect(heading).toHaveCount(1);
        const picker = popup.getByRole('combobox', { name: 'Settings section', exact: true });
        const compact = await picker.isVisible();
        expect(compact).toBe(false);
        await expect(popup.getByRole('navigation', { name: 'Settings sections' })).toBeVisible();
        expect((await heading.boundingBox())!.height > 1).toBe(!compact);
        await expect(popup.getByRole('list', { name: 'Model presets', exact: true })).toBeVisible();
      }
      for (const colorScheme of ['light', 'dark'] as const) {
        await popup.emulateMedia({ colorScheme });
        expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        if (reviewScreenshots) {
          await popup.bringToFront();
          await popup.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              ),
          );
          await popup.screenshot({
            path: info.outputPath(
              `settings-${section === 'Models' ? 'Presets' : section}-${width}-${colorScheme}.png`,
            ),
            animations: 'disabled',
          });
        }
      }
    }
  }
  await popup.setViewportSize({ width: 390, height: 720 });
  await openActionModal(popup, 'Careful reading');
  await actionDialog
    .getByLabel('Action name', { exact: true })
    .fill('ReadingWithoutAUsefulBreak'.repeat(3));
  await actionDialog.getByLabel('Action capability', { exact: true }).selectOption('draw');
  await actionDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(actionDialog).toHaveCount(0);
  const activeAction = actionList.getByRole('button', { name: /^ReadingWithoutAUsefulBreak/ });
  expect(await activeAction.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true);
  const missingPreset = popup.getByLabel(/^Default Model Preset for ReadingWithoutAUsefulBreak/);
  await expect(missingPreset.locator('option:checked')).toHaveText('Choose preset');
  expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (reviewScreenshots)
    await popup.screenshot({
      path: info.outputPath('settings-actions-missing-binding-390-dark.png'),
    });
  await missingPreset.focus();
  await expect(missingPreset).toBeFocused();
  await expect(popup.getByRole('region', { name: 'Actions', exact: true })).toBeVisible();
  await expect(
    popup.getByLabel(/^Default Model Preset for ReadingWithoutAUsefulBreak/),
  ).toHaveValue('');
});

test('short workspace keeps the settings navigation reachable and both editors can add preset 33', async ({
  sandbox,
  fixtureServer,
}) => {
  const { popup, context } = await sandbox.launch();
  const workspace = await context.newPage();
  await workspace.goto(popup.url().replace('popup.html', 'library.html'));
  await configureFixtureProvider(workspace, fixtureServer.origin);
  await workspace.setViewportSize({ width: 1000, height: 180 });
  await workspace.getByRole('button', { name: 'Settings', exact: true }).click();
  const nav = workspace.getByRole('navigation', { name: 'Settings sections' });
  const last = nav.getByRole('button').last();
  await last.focus();
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(await nav.evaluate((el) => el.clientHeight <= innerHeight)).toBe(true);
  await workspace.setViewportSize({ width: 1000, height: 720 });
  await settingsSection(workspace, 'Models');
  const add = workspace.getByRole('button', { name: 'Add preset', exact: true });
  const items = workspace.locator('.settings-item-list li');
  const initial = await items.count();
  for (let count = initial; count < 32; count++) {
    await add.click();
    const dialog = workspace.getByRole('dialog');
    await dialog.getByLabel('Model name', { exact: true }).fill(`model-${count + 1}`);
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(items).toHaveCount(32);
  await expect(add).toBeEnabled();
  await workspace.setViewportSize({ width: 390, height: 640 });
  await add.click();
  const narrowDialog = workspace.getByRole('dialog');
  await narrowDialog.getByLabel('Model name', { exact: true }).fill('model-33');
  await narrowDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(items).toHaveCount(33);
  await workspace.setViewportSize({ width: 1000, height: 720 });
  await add.click();
  const wideDialog = workspace.getByRole('dialog');
  await wideDialog.getByLabel('Model name', { exact: true }).fill('model-34');
  await wideDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(items).toHaveCount(34);
});

test('long saved passages remain scannable until opened', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup, context } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  const passage = 'Readable previews keep a long saved passage easy to scan. '.repeat(14);
  await article.locator('#concept').evaluate((element, text) => {
    element.textContent = text;
  }, passage);
  await article.locator('#concept').click({ clickCount: 3 });
  await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
  await expect(
    article.getByRole('region', { name: 'Saul explanation' }).getByRole('status'),
  ).toHaveText('Saved');
  await popup.getByRole('button', { name: 'History', exact: true }).click();
  await expect(popup.locator('.history-preview')).toHaveText(passage);
  for (const width of [360, 640]) {
    await popup.setViewportSize({ width, height: 600 });
    const preview = popup.locator('.history-preview');
    expect(
      await preview.evaluate(
        (el) =>
          el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight),
      ),
    ).toBeLessThanOrEqual(3.1);
    const searchWidth = (await popup.getByLabel('Search history').boundingBox())!.width;
    expect(searchWidth).toBeGreaterThan(width === 360 ? 140 : 400);
    if (reviewScreenshots)
      await popup.screenshot({ path: info.outputPath(`history-${width}.png`) });
    await popup.locator('.history-title').click();
    expect(
      await preview.evaluate(
        (el) =>
          el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight),
      ),
    ).toBeGreaterThan(3.1);
    await expect(popup.locator('.answer')).toBeVisible();
    await popup.getByRole('button', { name: 'Back to Passages' }).click();
    await expect(popup.locator('.history-title')).toBeFocused();
  }
});

test('toolbar popup opens at a usable default width', async ({ sandbox }, info) => {
  const { worker, popup } = await sandbox.launch();
  await popup.bringToFront();
  await worker.evaluate(() => chrome.action.openPopup());
  // Browser-action popups are extension views, not tab targets in Playwright.
  await expect
    .poll(() =>
      popup.evaluate(() => {
        const view = chrome.extension.getViews({ type: 'popup' })[0];
        return view?.innerWidth;
      }),
    )
    .toBe(640);
  const bounds = await popup.evaluate(() => {
    const view = chrome.extension.getViews({ type: 'popup' })[0]!;
    return {
      width: view.innerWidth,
      height: view.innerHeight,
      contentWidth: view.document.documentElement.scrollWidth,
    };
  });
  expect(bounds.contentWidth).toBeLessThanOrEqual(bounds.width);
  await info.attach('toolbar-bounds', {
    body: JSON.stringify(bounds),
    contentType: 'application/json',
  });
});

test('labelled Settings navigation and instruction draft recovery work in both modes', async ({
  sandbox,
  fixtureServer,
}) => {
  const { popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.setViewportSize({ width: 390, height: 640 });
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  const nav = popup.getByRole('navigation', { name: 'Settings sections' });
  const models = nav.getByRole('button', { name: 'Models' });
  const prefs = nav.getByRole('button', { name: 'Preferences' });
  await expect(nav.getByRole('button')).toHaveText([
    'Actions',
    'Models',
    'Connections',
    'Preferences',
  ]);
  await nav.getByRole('button', { name: 'Actions' }).focus();
  await popup.keyboard.press('Tab');
  await expect(models).toBeFocused();
  await models.click();
  await openPresetModal(popup, /^Current\b/);
  const modelDialog = popup.getByRole('dialog');
  await modelDialog.getByLabel('Preset name', { exact: true }).fill('Reading');
  await modelDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(modelDialog).toHaveCount(0);
  await prefs.click();
  const minimum = popup.getByRole('checkbox', { name: 'Min Mode', exact: true });
  await expect(minimum.locator('..').locator('svg')).toHaveClass(/lucide-focus/);
  await expect(minimum.locator('..').locator('.control-caption')).not.toHaveCSS(
    'inline-size',
    '1px',
  );
  await minimum.uncheck();
  await expect(nav).toBeVisible();
  await expect(prefs).toHaveAttribute('aria-current', 'page');
  await minimum.check();
  await expect(prefs).toHaveAttribute('aria-current', 'page');
  const deep = popup.locator('[data-deep-dive-settings] > button');
  await deep.press('Enter');
  const deepDialog = popup.getByRole('dialog', { name: 'Deep dives' });
  const instruction = deepDialog.getByRole('textbox', {
    name: 'Deep dive instruction',
    exact: true,
  });
  await instruction.fill('Compare the claims.');
  await popup.keyboard.press('Escape');
  await expect(popup.getByRole('dialog', { name: 'Discard unsaved instruction?' })).toBeVisible();
  await popup.keyboard.press('Escape');
  await expect(instruction).toHaveValue('Compare the claims.');
  await deepDialog.getByRole('button', { name: 'Save instruction' }).click();
  await expect(deepDialog).toHaveCount(0);
});
