import { openActionModal } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures.ts';
import { configureFixtureProvider, createFixtureServer, taggedAnswer } from './support.ts';
import {
  explainSelection,
  getFirstHistory,
  getHistory,
  openFirstPageExplanation,
} from './driver.ts';

test('inspection matches the submitted request, retains literal output, and survives settings changes and restart @capture-workspace', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const launched = await sandbox.launch();
  let popup = launched.popup;
  const context = launched.context;
  await configureFixtureProvider(popup, fixtureServer.origin);
  const initial = fixtureServer.requests.length;
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await explainSelection(article);
  await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
  const saved = await getFirstHistory(popup);
  const body = JSON.parse(fixtureServer.requests[initial]!.body) as {
    messages: { role: string; content: string }[];
  };
  expect(saved.latest.inspection!.systemPrompt).toBe(body.messages[0]!.content);
  expect(saved.latest.inspection!.userPrompt).toBe(body.messages[1]!.content);
  await openFirstPageExplanation(article);
  const card = article.getByRole('region', { name: 'Saul explanation' });
  await card.getByRole('button', { name: 'Inspect', exact: true }).click();
  const inspector = card.getByRole('region', { name: 'Inspect', exact: true });
  expect(
    await inspector
      .getByRole('region', { name: 'Prompt · user', exact: true })
      .locator('pre')
      .textContent(),
  ).toBe(body.messages[1]!.content);
  expect(
    await inspector
      .getByRole('region', { name: 'Response · raw text', exact: true })
      .locator('pre')
      .textContent(),
  ).toBe(saved.responseRaw);
  const capture = inspector.getByText('Captured context', { exact: true });
  const capturedText = inspector.getByRole('region', { name: 'Selected text', exact: true });
  await expect(capturedText).toHaveCount(0);
  await capture.press('Enter');
  await expect(capturedText.locator('pre')).toHaveText('Gradient descent');
  await expect(capturedText.getByRole('button', { name: 'Copy Selected text' })).toBeVisible();

  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await openActionModal(popup, 'Explain');
  const actionDialog = popup.getByRole('dialog');
  await actionDialog.getByLabel('System instructions', { exact: true }).click();
  await actionDialog
    .getByLabel('Action system instructions', { exact: true })
    .fill('Changed after generation');
  await actionDialog.getByLabel('Prompt template', { exact: true }).fill('Changed {{text}}');
  await actionDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(actionDialog).toHaveCount(0);
  ({ popup } = await sandbox.launch());
  const restored = await getFirstHistory(popup);
  expect(restored.latest.inspection).toEqual(saved.latest.inspection);
  await popup.locator('.history-title').click();
  const controls = popup.getByRole('group', { name: 'Attempt views' });
  const answerTab = controls.getByRole('button', { name: 'Answer', exact: true });
  const detailsTab = controls.getByRole('button', { name: 'Details', exact: true });
  const inspectTab = controls.getByRole('button', { name: 'Inspect', exact: true });
  await expect(answerTab).toHaveCount(0);
  await expect(popup.getByRole('region', { name: 'Answer', exact: true })).toBeVisible();
  await detailsTab.focus();
  await detailsTab.press('Enter');
  await expect(popup.getByRole('region', { name: 'Details', exact: true })).toContainText(
    saved.latest.model,
  );
  await detailsTab.press('Tab');
  await expect(inspectTab).toBeFocused();
  await inspectTab.press('Space');
  const historyInspector = popup.getByRole('region', { name: 'Inspect', exact: true });
  await expect(popup.locator('.saul-attempt-panel:visible')).toHaveCount(1);
  expect(
    await historyInspector
      .getByRole('region', { name: 'Instructions', exact: true })
      .locator('pre')
      .textContent(),
  ).toBe(body.messages[0]!.content);
  // Exercise failure feedback in the extension page without touching the clipboard.
  await popup.evaluate(() =>
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: async () => {
        throw new Error('denied');
      },
    }),
  );
  await historyInspector.getByRole('button', { name: 'Copy Prompt · user', exact: true }).click();
  await expect(historyInspector.getByRole('alert')).toHaveText(
    'Could not copy. Select the text and copy it manually.',
  );
  await inspectTab.press('Escape');
  await expect(inspectTab).toBeFocused();
  await expect(popup.getByRole('region', { name: 'Answer', exact: true })).toBeVisible();
  await inspectTab.click();
  await expect(historyInspector.getByRole('alert')).toHaveCount(0);
  await popup.evaluate(() =>
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: async () => {},
    }),
  );
  const prompt = historyInspector.getByRole('region', { name: 'Prompt · user', exact: true });
  const copy = prompt.getByRole('button', { name: 'Copy Prompt · user', exact: true });
  await copy.click();
  await expect(copy).toHaveAttribute('title', 'Copied');
  await expect(prompt.getByRole('status')).toHaveText('Copied');
  await expect(copy).toHaveAttribute('title', 'Copy Prompt · user');
  await expect(prompt.getByRole('status')).toHaveCount(0);
  for (const width of [360, 900]) {
    for (const colorScheme of ['light', 'dark'] as const) {
      await popup.setViewportSize({ width, height: 850 });
      await popup.emulateMedia({ colorScheme });
      await historyInspector
        .getByRole('region', { name: 'Prompt · user', exact: true })
        .scrollIntoViewIfNeeded();
      expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (reviewScreenshots)
        await popup.screenshot({ path: info.outputPath(`inspection-${width}-${colorScheme}.png`) });
    }
  }
  expect(fixtureServer.requests.length).toBe(initial + 1);
});

test('interrupted inspection preserves literal markup and identifies incomplete output', async ({
  sandbox,
}, info) => {
  const server = await createFixtureServer(taggedAnswer, { ending: 'eof' });
  try {
    const { popup, context } = await sandbox.launch();
    await configureFixtureProvider(popup, server.origin);
    const article = await context.newPage();
    await article.goto(server.origin + '/article');
    await explainSelection(article);
    await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('interrupted');
    await openFirstPageExplanation(article);
    const card = article.getByRole('region', { name: 'Saul explanation' });
    await card.getByRole('button', { name: 'Inspect', exact: true }).click();
    const inspector = card.getByRole('region', { name: 'Inspect', exact: true });
    await expect(card.getByRole('status')).toHaveText('Interrupted');
    const response = inspector.getByRole('region', { name: 'Response · raw text', exact: true });
    expect(await response.locator('pre').textContent()).toBe(taggedAnswer);
    await expect(response.locator('term')).toHaveCount(0);
    await response.scrollIntoViewIfNeeded();
    if (reviewScreenshots)
      await article.screenshot({ path: info.outputPath('interrupted-inspection.png') });
    expect(server.requests).toHaveLength(1);
  } finally {
    await server.close();
  }
});
