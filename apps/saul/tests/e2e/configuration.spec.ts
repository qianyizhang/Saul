import { settingsSection } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures.ts';
import { configureFixtureProvider, createFixtureServer } from './support.ts';
import { getFirstHistory, getHistory, openFirstPageExplanation, sendDb } from './driver.ts';
import type { Page } from '@playwright/test';
import type { Configuration } from '../../src/configuration/definition';
import {
  DEFAULT_CONNECTIONS,
  type ScopedConfig,
} from '../../shared/protocol/shared-presets-contract.mts';
import type { StorageHelperRequest } from '../../shared/protocol/storage-protocol.mts';

test('a saved attempt with a changed credential owner shows a preset-selection hint without sending', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup, context } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await selectRecipe(article, 'recipe-explain');
  await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
  const saved = await getFirstHistory(popup);
  const calls = fixtureServer.requests.length;
  await popup.evaluate(async () => {
    const stored = await chrome.storage.local.get('saul_user_settings');
    const settings = stored.saul_user_settings as Configuration;
    settings.sharedCredentials = 'saul';
    settings.openaiCompatible.credentialOwner = 'saul';
    for (const profile of settings.profiles ?? []) profile.config.credentialOwner = 'saul';
    await chrome.storage.local.set({ saul_user_settings: settings });
  });
  await openFirstPageExplanation(article);
  const card = article.getByRole('region', { name: 'Saul explanation' });
  await card.getByRole('button', { name: 'More', exact: true }).click();
  await card.getByRole('button', { name: 'Simpler', exact: true }).click();
  await expect(article.getByRole('alert')).toContainText('Select a new preset in Settings');
  expect(fixtureServer.requests).toHaveLength(calls);
  expect((await getFirstHistory(popup)).latest.id).toBe(saved.latest.id);
  await article.screenshot({ path: info.outputPath('changed-route-hint.png') });
});

async function selectRecipe(
  page: Page,
  recipeId: 'recipe-explain' | 'recipe-lookup' | 'recipe-nudge',
) {
  await page.locator('#concept').click({ clickCount: 3 });
  await expect(page.getByRole('combobox', { name: 'Action', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Action', exact: true }).selectOption(recipeId);
  const names = { 'recipe-explain': 'Explain', 'recipe-lookup': 'Lookup', 'recipe-nudge': 'Nudge' };
  await page.getByRole('button', { name: `${names[recipeId]} & open`, exact: true }).click();
}
function sentRequest(server: Awaited<ReturnType<typeof createFixtureServer>>, index: number) {
  return JSON.parse(server.requests[index]!.body) as {
    model: string;
    messages: { role: string; content: string }[];
  };
}

test('a missing default preset is repairable from the selected text and does not send until run', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup, worker, context } = await sandbox.launch();
  const initialRequests = fixtureServer.requests.length;
  await configureFixtureProvider(popup, fixtureServer.origin);
  await worker.evaluate(
    async (connections) => {
      const data = await chrome.storage.local.get('saul_user_settings');
      const settings = data.saul_user_settings as Configuration;
      settings.sharedPresetRevision = 1;
      settings.configuration!.selectedRecipeId = 'recipe-lookup';
      for (const recipe of settings.configuration!.recipes) {
        if (recipe.id === 'recipe-lookup' || recipe.id === 'recipe-nudge')
          recipe.presetId = '559977a6-69e5-4014-a562-29b72522780f';
      }
      await chrome.storage.local.set({ saul_user_settings: settings });
      let config: ScopedConfig = { revision: 0 };
      let library = { revision: 1, presets: [], connections };
      setStorageControlFixture(
        async (_host, { id, request }: { id: string; request: StorageHelperRequest }) => {
          switch (request.action) {
            case 'presets-read':
              return { id, event: { type: 'result', library } };
            case 'config-read':
              return { id, event: { type: 'result', config } };
            case 'config-save':
              config = { revision: 1, value: request.value };
              return { id, event: { type: 'result', config } };
            case 'config-commit':
              config = { revision: config.revision + 1, value: request.value };
              library = { ...library, revision: library.revision + 1 };
              return { id, event: { type: 'result', config, library } };
          }
        },
      );
    },
    [...DEFAULT_CONNECTIONS],
  );

  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await article.locator('#concept').click({ clickCount: 3 });
  const choices = article.getByRole('combobox', { name: 'Action', exact: true });
  await expect(choices).toHaveValue('recipe-lookup');
  await expect(article.getByText('Lookup needs a preset', { exact: true })).toBeVisible();
  await article.keyboard.press('ControlOrMeta+Enter');
  await expect(article.getByRole('button', { name: 'Lookup & open' })).toHaveCount(0);
  await choices.selectOption('recipe-explain');
  await expect(article.getByRole('button', { name: 'Explain & open', exact: true })).toBeVisible();
  await choices.selectOption('recipe-lookup');
  if (reviewScreenshots)
    await article.screenshot({ path: info.outputPath('lookup-needs-preset.png') });

  const opened = context.waitForEvent('page');
  await article.getByRole('button', { name: 'Choose preset', exact: true }).click();
  const settings = await opened;
  await expect(settings.getByRole('region', { name: 'Edit Lookup', exact: true })).toBeVisible();
  const actions = settings.getByRole('list', { name: 'Reading actions' });
  const lookup = actions.getByRole('button', { name: /^Lookup/ });
  await expect(lookup).toContainText('Default');
  await expect(lookup).toContainText('Choose preset');
  await expect(actions.getByRole('button', { name: /^Nudge/ })).toContainText('Choose preset');
  const preset = settings.getByRole('combobox', {
    name: 'Default Model Preset for Lookup',
    exact: true,
  });
  await expect(preset).toBeFocused();
  await expect(preset).toHaveValue('');
  if (reviewScreenshots) await settings.screenshot({ path: info.outputPath('lookup-repair.png') });
  await preset.selectOption('preset-current');
  await settings.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(settings.getByText('Saved', { exact: true })).toBeVisible();
  await settings.getByRole('button', { name: 'Selection', exact: true }).click();
  const run = article.getByRole('button', { name: 'Lookup & open', exact: true });
  await expect(run).toBeVisible();
  expect(fixtureServer.requests).toHaveLength(initialRequests);
  await run.click();
  await expect.poll(() => fixtureServer.requests.length).toBe(initialRequests + 1);
  expect(
    sentRequest(fixtureServer, initialRequests).messages.find((message) => message.role === 'user')
      ?.content,
  ).toContain('Define this word or phrase in context.');
  await expect
    .poll(async () => (await getFirstHistory(popup)).latest.recipe?.id)
    .toBe('recipe-lookup');
});

test('named presets and recipes save, choose their models, and create a new attempt on the same source', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup, context } = await sandbox.launch();
  const initialRequests = fixtureServer.requests.length;
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Model Presets');
  await expect(popup.getByLabel('Preset name', { exact: true })).toHaveValue('Current');
  await settingsSection(popup, 'Model Presets');
  await popup.getByLabel('Preset name', { exact: true }).fill('Short');
  await popup.getByRole('button', { name: 'Add preset', exact: true }).click();
  await settingsSection(popup, 'Model Presets');
  await popup.getByLabel('Preset name', { exact: true }).fill('Careful');
  await settingsSection(popup, 'Model Presets');
  await popup.getByLabel('Model name', { exact: true }).fill('careful-model');
  const carefulId = await popup.getByLabel('Model Preset', { exact: true }).inputValue();
  await settingsSection(popup, 'Actions');
  await popup.getByRole('button', { name: /^Lookup / }).click();
  await popup
    .getByLabel('Default Model Preset for Lookup', { exact: true })
    .selectOption(carefulId);
  await popup.getByText('Edit action', { exact: true }).click();
  await popup
    .getByLabel('Prompt template', { exact: true })
    .fill('Look up {{text}}.\nUse this source:\n{{context}}');
  await popup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(popup.getByText('Saved', { exact: true })).toBeVisible();
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await selectRecipe(article, 'recipe-explain');
  await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
  const first = await getFirstHistory(popup);
  await selectRecipe(article, 'recipe-lookup');
  await expect
    .poll(async () => (await getHistory(popup))[0]?.latest.recipe?.id)
    .toBe('recipe-lookup');
  await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
  expect(await getHistory(popup)).toHaveLength(1);
  expect(
    await sendDb(popup, { type: 'DB_RUNS', payload: { selectionId: first.selectionId } }),
  ).toHaveLength(2);
  expect(sentRequest(fixtureServer, initialRequests).model).toBe('test-model');
  expect(sentRequest(fixtureServer, initialRequests + 1).model).toBe('careful-model');
  const prompt = sentRequest(fixtureServer, initialRequests + 1).messages.find(
    (message) => message.role === 'user',
  )!.content;
  expect(prompt).toContain('Look up Gradient descent.');
  expect(prompt).not.toContain('Please explain this concept');
  expect(prompt.match(/Title: Calculus reading fixture/g)).toHaveLength(1);
  await settingsSection(popup, 'Actions');
  await popup.getByRole('button', { name: /^Lookup / }).click();
  await popup.getByRole('button', { name: 'Make default', exact: true }).click();
  await popup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(popup.getByText('Saved', { exact: true })).toBeVisible();
  await popup.reload();
  await settingsSection(popup, 'Actions');
  await expect(popup.getByRole('button', { name: /^Lookup .*Default/ })).toBeVisible();
  await settingsSection(popup, 'Model Presets');
  await expect(popup.getByLabel('Preset name', { exact: true })).toHaveValue('Careful');
  await article.reload();
  await article.locator('#second').click({ clickCount: 3 });
  await expect(article.getByLabel('Action', { exact: true })).toHaveValue('recipe-lookup');
  await article.keyboard.press('ControlOrMeta+Enter');
  await expect.poll(() => fixtureServer.requests.length).toBe(initialRequests + 3);
  expect(sentRequest(fixtureServer, initialRequests + 2).model).toBe('careful-model');

  for (const width of [360, 440]) {
    for (const scheme of ['light', 'dark'] as const) {
      await popup.setViewportSize({ width, height: 700 });
      await popup.emulateMedia({ colorScheme: scheme });
      await settingsSection(popup, 'Actions');
      await popup.getByRole('button', { name: /^Lookup / }).click();
      await popup
        .getByLabel('Default Model Preset for Lookup', { exact: true })
        .scrollIntoViewIfNeeded();
      expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (reviewScreenshots)
        await popup.screenshot({ path: info.outputPath(`recipes-${width}-${scheme}.png`) });
      await settingsSection(popup, 'Model Presets');
      await popup.getByLabel('Model Preset', { exact: true }).scrollIntoViewIfNeeded();
      if (reviewScreenshots)
        await popup.screenshot({ path: info.outputPath(`presets-${width}-${scheme}.png`) });
      await article.setViewportSize({ width, height: 700 });
      await article.emulateMedia({ colorScheme: scheme });
      const cdp = await context.newCDPSession(article);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      await article.locator('#third').click({ clickCount: 3 });
      const choice = article.getByLabel('Action', { exact: true });
      await expect(choice.locator('option:checked')).toHaveText('Lookup');
      const box = (await choice.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      if (reviewScreenshots)
        await article.screenshot({ path: info.outputPath(`recipe-picker-${width}-${scheme}.png`) });
      await article.keyboard.press('Escape');
    }
  }
});

test('failed different-recipe attempts keep shown-answer metadata; Retry and follow-up use the correct frozen request', async ({
  sandbox,
}) => {
  const server = await createFixtureServer('A saved answer for the selected text.');
  try {
    const { popup, context } = await sandbox.launch();
    await configureFixtureProvider(popup, server.origin);
    const article = await context.newPage();
    await article.goto(server.origin + '/article');
    await selectRecipe(article, 'recipe-explain');
    await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
    const saved = await getFirstHistory(popup);
    await popup.getByRole('button', { name: 'Settings', exact: true }).click();
    await settingsSection(popup, 'Model Presets');
    await popup.getByLabel('Model name', { exact: true }).fill('model-b');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(popup.getByText('Saved', { exact: true })).toBeVisible();
    server.setEnding('eof');
    await selectRecipe(article, 'recipe-lookup');
    await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('interrupted');
    await openFirstPageExplanation(article);
    const card = article.getByRole('region', { name: 'Saul explanation' });
    await card.getByRole('tab', { name: 'Details' }).click();
    await expect(card.getByRole('button', { name: 'Retry explanation', exact: true })).toHaveCount(
      0,
    );
    const details = card.getByRole('tabpanel', { name: 'Details' });
    await expect(details).toContainText('Explain');
    await expect(details).toContainText('test-model');
    await expect(details).not.toContainText('model-b');
    await expect(card.getByRole('alert')).toBeVisible();
    expect((await getFirstHistory(popup)).completed?.id).toBe(saved.completed?.id);
    // Both the shown successful answer and the interrupted latest attempt retain their own prompts.
    const attempts = await sendDb(popup, {
      type: 'DB_RUNS',
      payload: { selectionId: saved.selectionId },
    });
    expect(attempts[0]!.inspection!.userPrompt).toBe(sentRequest(server, 1).messages[1]!.content);
    expect(attempts[1]!.inspection!.userPrompt).toBe(sentRequest(server, 0).messages[1]!.content);
    await settingsSection(popup, 'Model Presets');
    await popup.getByLabel('Model name', { exact: true }).fill('model-c');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(popup.getByText('Saved', { exact: true })).toBeVisible();
    await card.getByRole('tab', { name: 'Answer' }).click();
    await card.getByRole('button', { name: 'Retry explanation', exact: true }).click();
    await expect.poll(() => server.requests.length).toBe(3);
    await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('interrupted');
    expect(sentRequest(server, 2)).toEqual(sentRequest(server, 1));
    server.setEnding('done');
    await card.getByRole('button', { name: 'More', exact: true }).click();
    await card.getByRole('button', { name: 'Simpler', exact: true }).click();
    await expect.poll(() => server.requests.length).toBe(4);
    await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
    const followup = sentRequest(server, 3);
    expect(followup.model).toBe('test-model');
    const system = followup.messages.find((message) => message.role === 'system')!.content;
    expect(system).toContain(
      sentRequest(server, 0).messages.find((message) => message.role === 'system')!.content,
    );
    expect(system).toContain('Answer the latest follow-up question');
    expect(followup.messages.find((message) => message.role === 'user')!.content).toContain(
      '--- Follow-up question ---\nSimpler',
    );
    expect((await getFirstHistory(popup)).latest.recipe?.id).toBe('recipe-explain');
  } finally {
    await server.close();
  }
});

test('missing recipe context or connection blocks submission without using another preset', async ({
  sandbox,
  fixtureServer,
}) => {
  const { popup, context } = await sandbox.launch();
  const initialRequests = fixtureServer.requests.length;
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Actions');
  await popup.getByLabel('Include with selected text', { exact: true }).click();
  await popup.getByRole('button', { name: /^Nudge / }).click();
  await popup.getByText('Edit action', { exact: true }).click();
  await popup.getByLabel('Prompt template', { exact: true }).fill('{{text}}\n{{heading}}');
  await popup.getByLabel('Section heading', { exact: true }).uncheck();
  await popup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(popup.getByText('Saved', { exact: true })).toBeVisible();
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await selectRecipe(article, 'recipe-nudge');
  await expect(article.getByRole('alert')).toContainText('needs {{heading}}');
  expect(fixtureServer.requests).toHaveLength(initialRequests);
  await popup.evaluate(async () => {
    const stored = await chrome.storage.local.get('saul_user_settings');
    const settings = stored.saul_user_settings as Configuration;
    settings.configuration!.presets[0]!.profileId = 'removed-connection';
    await chrome.storage.local.set({ saul_user_settings: settings });
  });
  await selectRecipe(article, 'recipe-explain');
  await expect(article.getByRole('alert')).toContainText('saved connection');
  expect(fixtureServer.requests).toHaveLength(initialRequests);
});
