import { openPresetModal, openSettings, settingsSection } from './driver.ts';
import { test, expect } from './fixtures.ts';
import { configureFixtureProvider, createFixtureServer, taggedAnswer } from './support.ts';
import type { Configuration } from '../../src/configuration/definition';
import type { Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('compact workspace supports reading, tab controls and reachable settings @smoke @capture-popup @capture-workspace @capture-reading', async ({
  reviewShot,
  reviewScreenshots,
  sandbox,
  fixtureServer,
}) => {
  const { popup, context } = await sandbox.launch();
  await popup.emulateMedia({ colorScheme: 'light' });
  await popup.setViewportSize({ width: 440, height: 600 });
  // Paint the initial review frame at its target size before capturing the empty Library.
  if (reviewScreenshots) await popup.reload();
  await expect(popup.getByRole('button', { name: 'History', exact: true })).toBeVisible();
  await expect(popup.getByText('No history yet.')).toBeVisible();
  await expect(popup.getByText(/Select text on a page, then choose Explain/)).toBeVisible();
  const exportLibrary = popup.getByRole('button', { name: 'Export Library to Markdown' });
  await expect(exportLibrary).toHaveCount(0);
  await reviewShot(popup, '01-reading.png');
  await configureFixtureProvider(popup, fixtureServer.origin);
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await article.emulateMedia({ colorScheme: 'light' });
  await expect(article.locator('saul-root')).toBeAttached();
  await article.locator('#concept').click({ clickCount: 3 });
  await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
  await expect(
    article.getByRole('region', { name: 'Saul explanation' }).getByRole('status'),
  ).toHaveText('Saved');
  await reviewShot(article, '02-explanation.png');
  await popup.getByRole('button', { name: 'History', exact: true }).click();
  await expect(popup.locator('.history-title')).toHaveCount(1);
  await expect(exportLibrary).toHaveText('Export Library');
  expect((await exportLibrary.boundingBox())!.y).toBeLessThan(
    (await popup.locator('.history-title').boundingBox())!.y,
  );
  await popup.locator('.history-title').click();
  await expect(exportLibrary).toBeHidden();
  await expect(popup.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(popup.getByRole('button', { name: 'Back to Passages' })).toBeFocused();
  await reviewShot(popup, '03-history.png', { fullPage: true });
  await popup.getByRole('button', { name: 'Back to Passages' }).click();
  const search = popup.getByRole('textbox', { name: 'Search history' });
  for (const colorScheme of ['dark', 'light'] as const) {
    await popup.emulateMedia({ colorScheme });
    await expect(search).toHaveAttribute('placeholder', 'Search history');
    expect(await textContrast(search, '::placeholder'), colorScheme).toBeGreaterThanOrEqual(4.5);
  }
  await search.fill('no matching records');
  await expect(popup.getByText('No matching history.')).toBeVisible();
  const [download] = await Promise.all([popup.waitForEvent('download'), exportLibrary.click()]);
  expect(await readFile((await download.path())!, 'utf8')).toContain('Gradient descent');
  await search.clear();
  await popup.setViewportSize({ width: 358, height: 600 });
  const historyNavigation = popup.getByRole('navigation', { name: 'History type' });
  const destinations = await historyNavigation.getByRole('button').all();
  const positions = await Promise.all(destinations.map((button) => button.boundingBox()));
  expect(new Set(positions.map((box) => box?.y)).size).toBe(1);
  const summaries = historyNavigation.getByRole('button', { name: 'Summaries', exact: true });
  await expect(summaries.locator('svg')).toBeVisible();
  await expect(summaries.locator('.control-caption')).toHaveCSS('inline-size', '1px');
  expect(await summaries.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true);
  const deleted = historyNavigation.getByRole('button', { name: 'Recently deleted' });
  await deleted.press('Enter');
  await expect(deleted).toBeFocused();
  await expect(deleted).toHaveAttribute('aria-pressed', 'true');
  await expect(popup.getByText('No recently deleted records.')).toBeVisible();
  await historyNavigation.getByRole('button', { name: 'Passages', exact: true }).press('Enter');
  await popup.setViewportSize({ width: 440, height: 600 });
  await popup.getByRole('button', { name: 'Window', exact: true }).click();
  await expect(popup.locator('.tab-row').first()).toBeVisible();
  await expect(popup.getByLabel('Local tool access')).toBeHidden();
  await expect(popup.getByRole('button', { name: 'Group', exact: true })).toHaveCount(0);
  await reviewShot(popup, '04-tabs.png', { fullPage: true });
  await popup
    .getByRole('checkbox', { name: 'Select Calculus reading fixture', exact: true })
    .check();
  await expect(popup.getByRole('button', { name: 'Group', exact: true })).toBeEnabled();
  await openSettings(popup, 'Models');
  const prefs = popup.getByRole('button', { name: 'Preferences', exact: true });
  await prefs.focus();
  await expect(prefs).toBeFocused();
  await prefs.press('Enter');
  await expect(prefs).toHaveAttribute('aria-current', 'page');
  await expect(popup.getByLabel('Local tool access')).toBeVisible();
  await popup.locator('summary.preference-row').filter({ hasText: 'Helper setup' }).click();
  await expect(
    popup
      .locator('code')
      .filter({ hasText: 'node scripts/setup.mts --components tabs --extension-id' }),
  ).toBeVisible();
  await popup.locator('summary.preference-row').filter({ hasText: 'Helper setup' }).click();
  await openSettings(popup, 'Models');
  await expect(popup.getByRole('list', { name: 'Model presets', exact: true })).toBeVisible();
  await reviewShot(popup, '05-settings.png');
  await openPresetModal(popup, /^Current\b/);
  const dialog = popup.getByRole('dialog');
  await expect(dialog.getByLabel('Connection', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Model name', { exact: true })).toBeInViewport();
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await dialog.getByLabel('Preset name', { exact: true }).fill('');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(dialog.getByRole('alert').first()).toBeInViewport();
  await dialog.getByLabel('Preset name', { exact: true }).fill('Current');
  await dialog.getByLabel('Model name', { exact: true }).fill('changed-model');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await popup
    .getByRole('dialog', { name: 'Discard unsaved changes?' })
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await expect(dialog.getByLabel('Model name', { exact: true })).toHaveValue('changed-model');
  await save.click();
  await expect(dialog).toHaveCount(0);
  await popup.reload();
  await settingsSection(popup, 'Models');
  await expect(
    popup.getByRole('list', { name: 'Model presets', exact: true }).getByText(/changed-model/),
  ).toBeVisible();
  for (const width of [360, 440, 1000]) {
    await popup.setViewportSize({ width, height: 600 });
    await popup.getByRole('button', { name: 'History', exact: true }).click();
    await expect(popup.locator('.history-title')).toHaveCount(1);
    expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await popup.goto(popup.url().replace('popup.html', 'library.html'));
  await expect(popup.locator('.history-title')).toHaveCount(1);
  await reviewShot(popup, '06-full-workspace.png');
  await popup.locator('.history-title').click();
  await expect(popup.getByRole('region', { name: 'Answer', exact: true })).toBeVisible();
  await expect(popup.getByRole('textbox', { name: 'Search history' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Back to Passages' })).toHaveCount(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await popup.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await article.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await reviewShot(popup, `07-library-${colorScheme}.png`, { fullPage: true });
    await reviewShot(article, `08-overlay-${colorScheme}.png`);
    // Readability uses actual painted colors in both isolated extension contexts.
    for (const [page, content, surface] of [
      [popup, '.history-title', '.history-entry'],
      [article, '.saul-reading', '[aria-label="Saul explanation"]'],
    ] as const) {
      const ratio = await page
        .locator(content)
        .first()
        .evaluate((el, surfaceSelector) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d')!;
          const luminance = (color: string) => {
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, 1, 1);
            const pixel = ctx.getImageData(0, 0, 1, 1).data;
            const linear = [...pixel].slice(0, 3).map((v) => {
              const x = v / 255;
              return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
            });
            return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
          };
          const foreground = luminance(getComputedStyle(el).color);
          const background = luminance(
            getComputedStyle(el.closest(surfaceSelector)!).backgroundColor,
          );
          return (
            (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
          );
        }, surface);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  }
});

function textContrast(target: Locator, pseudo: '::placeholder' | null = null) {
  return target.evaluate((element, pseudo) => {
    const context = Object.assign(document.createElement('canvas'), {
      width: 1,
      height: 1,
    }).getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No canvas context for reading rendered colors');
    const layers: string[] = [];
    for (let node: Element | null = element; node; node = node.parentElement)
      layers.unshift(getComputedStyle(node).backgroundColor);
    const paint = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const values = Array.from(context.getImageData(0, 0, 1, 1).data)
        .slice(0, 3)
        .map((v) => {
          const srgb = v / 255;
          return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
        });
      return 0.2126 * values[0]! + 0.7152 * values[1]! + 0.0722 * values[2]!;
    };
    paint('white');
    layers.forEach(paint);
    const background = luminance();
    const text = getComputedStyle(element, pseudo);
    context.globalAlpha = Number(text.opacity);
    paint(text.color);
    const foreground = luminance();
    return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
  }, pseudo);
}

test('shared appearance supports concept notes, page lists, errors and reduced-motion streaming @capture-reading', async ({
  reviewShot,
  sandbox,
}, info) => {
  const server = await createFixtureServer(taggedAnswer, { gated: true });
  try {
    const { popup, context } = await sandbox.launch();
    const measured: Record<string, number> = {};
    await configureFixtureProvider(popup, server.origin);
    const article = await context.newPage();
    await article.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await article.goto(server.origin + '/article');
    await article.locator('#concept').click({ clickCount: 3 });
    await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
    await expect(article.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await expect(article.locator('.reading-caret.pulse').first()).toBeAttached();
    expect(
      await article
        .locator('.reading-caret.pulse')
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe('none');
    await reviewShot(article, '09-streaming-reduced-motion.png');
    server.releaseAll();
    await expect(
      article.getByRole('region', { name: 'Saul explanation' }).getByRole('status'),
    ).toHaveText('Saved');
    const term = article.getByRole('button', { name: 'gradient', exact: true });
    const actions = article.locator('.reading-card-header-actions');
    const spacing = await actions.evaluate((group) => {
      const [pin, close] = Array.from(group.children, (item) => item.getBoundingClientRect());
      return close!.left - pin!.right;
    });
    expect(spacing).toBe(4);
    for (const name of ['Details', 'Inspect']) {
      const button = article.getByRole('button', { name, exact: true });
      const fill = () => button.evaluate((el) => getComputedStyle(el).backgroundColor);
      const idle = await fill();
      await button.hover();
      expect(await fill(), name).not.toEqual(idle);
      const alignment = await button.evaluate((el) => {
        const icon = el.querySelector('svg')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el.lastChild!);
        const label = range.getBoundingClientRect();
        return {
          size: icon.width,
          delta: Math.abs(icon.y + icon.height / 2 - label.y - label.height / 2),
        };
      });
      expect(alignment.size).toBe(16);
      expect(alignment.delta).toBeLessThan(1);
    }
    await term.hover();
    await expect(term).toHaveCSS('text-decoration-line', 'underline');
    const note = article.locator('.saul-tooltip');
    await expect(note).toBeVisible();
    const box = (await note.boundingBox())!;
    await article.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    // Stay over the note beyond the pointer transfer grace period.
    await expect(note).toBeVisible();
    await article.waitForTimeout(350);
    await expect(note).toBeVisible();
    await article.keyboard.press('Escape');
    await expect(note).toHaveCount(0);
    await term.hover();
    await expect(note).toBeVisible();
    await article.mouse.move(1, 1);
    await expect(note).toHaveCount(0);
    await term.focus();
    await expect(article.getByRole('tooltip')).toBeVisible();
    expect(
      await article
        .getByRole('tooltip')
        .locator('p')
        .evaluate((el) => getComputedStyle(el).fontFamily),
    ).toBe(
      await article
        .locator('.saul-reading')
        .first()
        .evaluate((el) => getComputedStyle(el).fontFamily),
    );
    for (const colorScheme of ['light', 'dark'] as const) {
      await article.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await reviewShot(article, `10-concept-note-${colorScheme}.png`);
    }
    await term.press('Escape');
    await expect(article.getByRole('tooltip')).toHaveCount(0);
    const card = article.getByRole('region', { name: 'Saul explanation' });
    await expect(card).toBeVisible();
    await term.press('Escape');
    await expect(card).toHaveCount(0);
    await article.getByRole('button', { name: 'Page explanations', exact: true }).click();
    const dock = article.getByRole('region', { name: 'Page explanations' });
    await expect(dock).toBeVisible();
    for (const scheme of ['light', 'dark'] as const) {
      await article.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      measured[`Dock subject, ${scheme}`] = await textContrast(dock.getByText('Gradient descent'));
      measured[`Dock status, ${scheme}`] = await textContrast(
        dock.getByText('Saved', { exact: true }),
      );
      await reviewShot(article, `11-page-list-${scheme}.png`);
    }
    await article.getByRole('button', { name: 'Page explanations', exact: true }).click();
    server.setEnding('eof');
    await article.locator('#second').click({ clickCount: 3 });
    await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
    await expect.poll(() => server.pendingCount()).toBe(1);
    server.releaseAll();
    await article.getByRole('button', { name: 'Page explanations', exact: true }).click();
    await article
      .getByRole('region', { name: 'Page explanations' })
      .getByRole('button', { name: /^Follow the gradient/ })
      .click();
    await expect(
      article.getByRole('button', { name: 'Retry explanation', exact: true }),
    ).toBeVisible();
    await reviewShot(article, '13-incomplete-card-dark.png');
    await article.getByRole('button', { name: 'Close explanation' }).click();
    // A missing remote key rejects at submission, before any network request.
    await configureFixtureProvider(popup, 'https://api.openai.com');
    await popup.evaluate(async () => {
      const stored = await chrome.storage.local.get('saul_user_settings');
      const settings = stored.saul_user_settings as Configuration;
      settings.profiles!.push({
        ...settings.profiles![0]!,
        id: 'reading-profile',
        name: 'Reading profile',
      });
      settings.configuration!.presets[0]!.profileId = 'reading-profile';
      await chrome.storage.local.set({ saul_user_settings: settings });
    });
    await article.locator('#third').click({ clickCount: 3 });
    await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
    await expect(article.getByRole('alert')).toContainText('API key is missing');
    const repair = article.getByRole('button', { name: 'Add API key', exact: true });
    const mute = article.getByRole('button', { name: 'Mute error notifications' });
    for (const scheme of ['light', 'dark'] as const) {
      await article.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      measured[`Missing-key repair, ${scheme}`] = await textContrast(repair);
      measured[`Mute, ${scheme}`] = await textContrast(mute);
      await reviewShot(article, `12-error-notification-${scheme}.png`);
    }
    await info.attach('overlay-text-contrast.json', {
      body: JSON.stringify(measured, null, 2),
      contentType: 'application/json',
    });
    for (const [control, ratio] of Object.entries(measured))
      expect(ratio, control).toBeGreaterThanOrEqual(4.5);
    const [settings] = await Promise.all([context.waitForEvent('page'), repair.press('Enter')]);
    await expect(settings.getByRole('region', { name: 'Connections', exact: true })).toBeVisible();
    const profileDialog = settings.getByRole('dialog');
    await expect(profileDialog.getByLabel('API key', { exact: true })).toBeVisible();
    const url = profileDialog.getByLabel('Endpoint', { exact: true });
    await expect(url).toHaveValue('https://api.openai.com/v1');
    await url.fill(server.origin + '/v1');
    await profileDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(profileDialog).toHaveCount(0);
    await settings.getByRole('button', { name: 'Selection', exact: true }).click();
    server.setEnding('done');
    await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
    await expect.poll(() => server.pendingCount()).toBe(1);
    server.releaseAll();
    await expect(
      article.getByRole('region', { name: 'Saul explanation' }).getByRole('status'),
    ).toHaveText('Saved');
  } finally {
    await server.close();
  }
});

test('answer metadata stays aligned and readable in cards and history at compact and wide widths', async ({
  reviewShot,
  sandbox,
  fixtureServer,
}) => {
  const initialRequests = fixtureServer.requests.length;
  const { popup, context } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  const longModel = 'test-model-with-a-deliberately-long-identifier-for-wrapping';
  await openPresetModal(popup, /^Current\b/);
  const dialog = popup.getByRole('dialog');
  await dialog.getByLabel('Model name', { exact: true }).fill(longModel);
  await dialog
    .getByLabel('Preset name', { exact: true })
    .fill('Careful reading with a deliberately long preset name');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await article.locator('#concept').click({ clickCount: 3 });
  await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
  await expect(
    article.getByRole('region', { name: 'Saul explanation' }).getByRole('status'),
  ).toHaveText('Saved');
  await popup.getByRole('button', { name: 'History', exact: true }).click();
  await popup.locator('.history-title').click();
  for (const [name, page] of [
    ['card', article],
    ['history', popup],
  ] as const) {
    const details = page.getByRole('region', { name: 'Details', exact: true });
    await page.getByRole('button', { name: 'Details', exact: true }).press('Enter');
    await expect(details).toBeVisible();
    await expect(details.locator('dt')).toHaveText([
      'Action',
      'Model Preset',
      'Provider',
      'Model',
      'Total time',
      'Created',
    ]);
    await expect(details.locator('dd').filter({ hasText: longModel })).toHaveCount(1);
    for (const width of [360, 440, 1000]) {
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 820 });
        await page.emulateMedia({ colorScheme });
        await details.scrollIntoViewIfNeeded();
        const layout = await details.locator('.saul-metadata').evaluate((list) => {
          const values = [...list.querySelectorAll('dd')];
          const labels = [...list.querySelectorAll('dt')];
          return {
            starts: values.map((el) => el.getBoundingClientRect().x),
            fits: values.every((el) => el.scrollWidth <= el.clientWidth),
            distinct: getComputedStyle(values[0]!).color !== getComputedStyle(labels[0]!).color,
          };
        });
        expect(Math.max(...layout.starts) - Math.min(...layout.starts)).toBeLessThan(1);
        expect(layout.fits).toBe(true);
        expect(layout.distinct).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await reviewShot(page, `metadata-${name}-${width}-${colorScheme}.png`);
      }
    }
  }
  expect(fixtureServer.requests).toHaveLength(initialRequests + 1);
});
