import { test, expect } from './fixtures.ts';
import { reviewScreenshots } from './artifacts.ts';
import { configureFixtureProvider, createFixtureServer } from './support.ts';
import { explainSelection } from './driver.ts';
import { runDatabaseFixture, seedPersistedHistory } from './database-harness.ts';
import type { HistoryItem } from '../../shared/protocol/history-types.ts';
import type { Page } from '@playwright/test';

const move = 'Move all history to Recently deleted…';
const visibleHistory = 'No history yet.';

const maskedRecords = (popup: Page) =>
  runDatabaseFixture<{ items: HistoryItem[] }>(popup, {
    action: 'db',
    message: { type: 'DB_HISTORY_PAGE', payload: { visibility: 'masked' } },
  });

test.use({ databaseFixtures: true });

test('Back preserves the filtered popup page, scroll and keyboard position', async ({
  sandbox,
  fixtureServer,
}) => {
  const browser = await sandbox.launch();
  await seedPersistedHistory(browser, fixtureServer.origin, 24);
  const { popup } = browser;
  await popup.setViewportSize({ width: 440, height: 420 });
  await popup.reload();
  const search = popup.getByRole('textbox', { name: 'Search history' });
  await search.fill('velocity');
  await popup.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(popup.getByText('Page 2', { exact: true })).toBeVisible();
  const result = popup.locator('.history-title').nth(8);
  await result.focus();
  const before = await popup.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(0);
  await result.press('Enter');
  await expect(search).toBeHidden();
  await expect(popup.locator('.history-entry')).toHaveCount(1);
  await popup.getByRole('button', { name: 'Back to Passages' }).press('Enter');
  await expect(result).toBeFocused();
  await expect(search).toHaveValue('velocity');
  await expect(popup.getByText('Page 2', { exact: true })).toBeVisible();
  expect(await popup.evaluate(() => scrollY)).toBe(before);
});

test('History moves shared records recoverably and preserves previous masks through restart @capture-popup', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const browser = await sandbox.launch();
  const { context, popup } = browser;
  await configureFixtureProvider(popup, fixtureServer.origin);

  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await expect(article.locator('saul-root')).toBeAttached();
  await article.locator('#concept').click({ clickCount: 3 });
  await article.getByRole('button', { name: 'Explain & open', exact: true }).click();
  await expect(article.getByRole('region', { name: 'Saul explanation' })).toBeVisible();
  await expect(article.getByText('Saved', { exact: true })).toBeVisible();
  const requestsAfterSave = fixtureServer.requests.length;

  await popup.getByRole('button', { name: 'History', exact: true }).click();
  const searchHistory = popup.getByRole('textbox', { name: 'Search history' });
  await searchHistory.fill('Gradient descent');
  const exportLibrary = popup.getByRole('button', { name: 'Export Library to Markdown' });
  await expect(exportLibrary).toBeEnabled();
  await popup.locator('.history-title').click();
  await popup.locator('.history-more > summary').click();
  await popup.getByRole('button', { name: 'Delete entry' }).click();
  await expect(popup.getByText(visibleHistory)).toBeVisible();
  await expect(popup.getByText(/Select text on a page, then choose Explain/)).toBeVisible();
  await expect(exportLibrary).toHaveCount(0);
  await searchHistory.clear();
  await expect(popup.getByText(visibleHistory)).toBeVisible();
  await expect(article.getByRole('region', { name: 'Saul explanation' })).toHaveCount(0);

  await popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
  const deleted = popup.locator('.history-entry');
  await expect(deleted).toHaveCount(1);
  await expect(deleted.getByRole('button', { name: 'Restore', exact: true })).toBeVisible();
  await expect(deleted.getByRole('button', { name: 'Restore', exact: true })).toHaveClass(
    /\bprimary\b/,
  );
  await expect(popup.getByRole('button', { name: move })).toHaveClass(/\bquiet\b/);
  if (reviewScreenshots) await popup.screenshot({ path: info.outputPath('recently-deleted.png') });
  await popup.setViewportSize({ width: 360, height: 650 });
  await popup.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => popup.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  if (reviewScreenshots)
    await popup.screenshot({ path: info.outputPath('recently-deleted-dark-narrow.png') });
  const restore = deleted.getByRole('button', { name: 'Restore', exact: true });
  await restore.focus();
  await expect(restore).toBeFocused();
  await restore.press('Enter');
  await expect(popup.getByText('No recently deleted records.')).toBeVisible();
  await popup.getByRole('button', { name: 'Passages', exact: true }).click();
  await expect(popup.locator('.history-title')).toHaveCount(1);
  await popup.locator('.history-title').click();
  await popup.locator('.history-more > summary').click();
  await popup.getByRole('button', { name: 'Delete entry' }).click();
  await expect(popup.getByText(visibleHistory)).toBeVisible();

  const workspace = await context.newPage();
  await workspace.goto(
    popup.url().replace('popup.html', 'library.html').replace(/#.*$/, '') + '#recently-deleted',
  );
  await expect(workspace.locator('.history-entry')).toHaveCount(1);
  await workspace.getByRole('button', { name: 'Delete permanently…', exact: true }).click();
  await workspace.getByRole('dialog').getByRole('button', { name: 'Delete permanently' }).click();
  await expect(workspace.getByText('No recently deleted records.')).toBeVisible();

  await seedPersistedHistory(browser, fixtureServer.origin + '/seeded-history', 2);
  const nativeId = 'ez:' + (await runDatabaseFixture<string>(popup, { action: 'seed-native' }));
  const seededAnnotation = await popup.evaluate(
    (url) =>
      chrome.runtime.sendMessage({
        target: 'saul-annotation',
        action: 'operate',
        url,
        operation: {
          action: 'create',
          capture: {
            id: 'independent-history-fixture',
            url,
            title: 'Calculus reading fixture',
            comment: 'An independently scoped saved annotation',
            target: {
              kind: 'element',
              label: 'Definition',
              frame: 'top document',
              rect: { x: 0, y: 0, width: 100, height: 100 },
              viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0, scale: 1 },
            },
          },
        },
      }),
    article.url(),
  );
  expect(seededAnnotation.success).toBe(true);
  await popup.reload();
  const sample = popup.locator('.history-entry').filter({ hasText: 'Selection item-1' });
  await sample.locator('.history-title').click();
  await expect(
    sample
      .getByRole('region', { name: 'Answer', exact: true })
      .getByRole('button', { name: 'Copy' }),
  ).toBeVisible();
  await sample.getByRole('button', { name: 'Inspect', exact: true }).click();
  await expect(sample.getByRole('button', { name: 'Copy', exact: true })).toHaveCount(0);
  await expect(
    sample
      .getByRole('region', { name: 'Inspect', exact: true })
      .getByRole('region', { name: 'Prompt · user' }),
  ).toBeVisible();
  const second = popup.locator('.history-entry').filter({ hasText: 'Selection item-0' });
  await popup.getByRole('button', { name: 'Back to Passages' }).click();
  await expect(sample.locator('.history-title')).toBeFocused();
  await second.locator('.history-title').click();
  await expect(second.getByRole('region', { name: 'Answer', exact: true })).toBeVisible();
  await popup.getByRole('button', { name: 'Back to Passages' }).click();
  await sample.locator('.history-title').click();
  await expect(sample.getByRole('region', { name: 'Answer', exact: true })).toBeVisible();
  await sample.locator('.history-more > summary').click();
  await sample.getByRole('button', { name: 'Delete entry' }).click();
  await expect(popup.locator('.history-entry')).toHaveCount(2);
  await expect(popup.getByRole('button', { name: move })).toHaveCount(0);
  const firstMask = (await maskedRecords(popup)).items[0]!;
  expect(firstMask.maskedAt).toBeDefined();
  await popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
  const moveButton = popup.getByRole('button', { name: move });
  await expect(moveButton).toBeVisible();
  await popup.setViewportSize({ width: 440, height: 720 });
  await popup.emulateMedia({ colorScheme: 'light' });
  await popup.getByRole('textbox', { name: 'Search recently deleted' }).fill('nonmatching filter');

  await moveButton.click();
  const dialog = popup.getByRole('dialog', { name: 'Move all history to Recently deleted?' });
  await expect(dialog.getByText(/Saul and EZ on this Mac.*365 days/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  const width = popup.viewportSize()!.width;
  await expect.poll(() => popup.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  if (reviewScreenshots)
    await popup.screenshot({ path: info.outputPath('recently-deleted-bulk-confirmation.png') });
  await popup.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(moveButton).toBeFocused();
  expect((await maskedRecords(popup)).items).toHaveLength(1);

  await popup.setViewportSize({ width: 360, height: 650 });
  await popup.emulateMedia({ colorScheme: 'dark' });
  await moveButton.press('Enter');
  await expect(dialog).toBeVisible();
  await expect.poll(() => popup.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  if (reviewScreenshots)
    await popup.screenshot({
      path: info.outputPath('recently-deleted-bulk-confirmation-dark-narrow.png'),
    });
  await dialog.getByRole('button', { name: 'Move all', exact: true }).click();
  await expect(popup.getByText('Library history moved to Recently deleted.')).toBeVisible();
  await popup.getByRole('textbox', { name: 'Search recently deleted' }).fill('');
  await expect(popup.locator('.history-entry')).toHaveCount(3);
  const masked = (await maskedRecords(popup)).items;
  expect(masked.find(({ selectionId }) => selectionId === firstMask.selectionId)?.maskedAt).toBe(
    firstMask.maskedAt,
  );
  expect(
    masked.find(({ selectionId }) => selectionId === nativeId)?.maskedAt,
  ).toBeGreaterThanOrEqual(firstMask.maskedAt!);

  const restarted = await sandbox.launch();
  await restarted.popup.getByRole('button', { name: 'History', exact: true }).click();
  await expect(restarted.popup.getByText(visibleHistory)).toBeVisible();
  await restarted.popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
  await expect(restarted.popup.locator('.history-entry')).toHaveCount(3);
  const native = restarted.popup
    .locator('.history-entry')
    .filter({ hasText: 'Shared native input' });
  await native.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(restarted.popup.locator('.history-entry')).toHaveCount(2);
  await restarted.popup.getByRole('button', { name: 'Passages', exact: true }).click();
  await expect(restarted.popup.locator('.history-title')).toHaveText(['Shared native input']);
  await restarted.popup.locator('.history-title').click();
  await expect(restarted.popup.getByRole('region', { name: 'Answer', exact: true })).toContainText(
    'Shared native answer 你好',
  );
  await restarted.popup.getByRole('button', { name: 'Details', exact: true }).click();
  const details = restarted.popup.getByRole('region', { name: 'Details', exact: true });
  await expect(details).toContainText('native-model');
  await expect(details).toContainText('Low');
  await expect(details.getByRole('link', { name: 'Manage usage' })).toHaveCount(0);
  await restarted.popup.getByRole('button', { name: 'Inspect', exact: true }).click();
  const inspect = restarted.popup.getByRole('region', { name: 'Inspect', exact: true });
  await expect(inspect.getByRole('region', { name: 'Input · text' })).toContainText(
    'Shared native input',
  );
  await expect(inspect.getByRole('region', { name: 'Selected text' })).toHaveCount(0);
  const annotation = await restarted.popup.evaluate(
    (url) =>
      chrome.runtime.sendMessage({
        target: 'saul-annotation',
        action: 'operate',
        url,
        operation: { action: 'list', url, filter: 'all', offset: 0 },
      }),
    article.url(),
  );
  expect(annotation).toMatchObject({
    success: true,
    result: { records: [{ comment: 'An independently scoped saved annotation' }] },
  });
  if (reviewScreenshots) {
    await restarted.popup.setViewportSize({ width: 440, height: 780 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await restarted.popup.emulateMedia({ colorScheme });
      for (const tab of ['Answer', 'Details', 'Inspect']) {
        await restarted.popup.getByRole('button', { name: tab, exact: true }).click();
        await restarted.popup.screenshot({
          path: info.outputPath(`cross-app-reader-${tab.toLowerCase()}-${colorScheme}.png`),
        });
      }
    }
  }
  expect(fixtureServer.requests).toHaveLength(requestsAfterSave);
});

test('Stop and delete settles active reading before moving it out of Passages', async ({
  sandbox,
}) => {
  const server = await createFixtureServer('Partial answer', { gated: true });
  try {
    const { context, popup } = await sandbox.launch();
    await configureFixtureProvider(popup, server.origin);
    const article = await context.newPage();
    await article.goto(server.origin + '/article');
    await explainSelection(article);
    await expect(article.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await popup.getByRole('button', { name: 'History', exact: true }).click();
    await popup.locator('.history-title').click();
    await popup.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(popup.getByRole('status')).toContainText('Running');
    await popup.getByRole('button', { name: 'Back to Passages' }).click();
    await popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
    await popup.getByRole('button', { name: move }).click();
    const bulkDialog = popup.getByRole('dialog');
    await bulkDialog.getByRole('button', { name: 'Move all', exact: true }).click();
    await expect(popup.getByRole('alert')).toContainText('Stop the running request in Saul');
    await expect(article.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await popup.getByRole('button', { name: 'Passages', exact: true }).click();
    await popup.locator('.history-title').click();
    await popup.locator('.history-more > summary').click();
    await popup.getByRole('button', { name: 'Stop & delete', exact: true }).click();
    const stopDialog = popup.getByRole('dialog', { name: 'Stop and delete this entry?' });
    await stopDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(article.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await popup.getByRole('button', { name: 'Stop & delete', exact: true }).click();
    await stopDialog.getByRole('button', { name: 'Stop & delete', exact: true }).click();
    await expect(popup.getByText(visibleHistory)).toBeVisible();
    await expect(article.getByRole('region', { name: 'Saul explanation' })).toHaveCount(0);
    await popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
    await expect(popup.getByRole('button', { name: 'Restore', exact: true })).toBeVisible();
    expect(server.requests).toHaveLength(1);
  } finally {
    await server.close();
  }
});
