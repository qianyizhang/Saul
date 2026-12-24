import { openActionModal, openPresetModal, settingsSection } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures.ts';
import { DEFAULT_CONFIGURATION } from '../../src/configuration/definition';
import type { Configuration } from '../../src/configuration/definition';
import { installDigestProvider } from './digest-fixture';
import type { SharedPresets } from '../../shared/protocol/shared-presets-contract.mts';

test('bound plan inspection and preset edits preserve the saved account binding', async ({
  sandbox,
}, info) => {
  const { popup, worker } = await sandbox.launch();
  await worker.evaluate(async (defaults) => {
    const library: SharedPresets = {
      revision: 1,
      connections: [
        ...defaults.connections.map((connection) =>
          connection.key === 'gpt-plan' ? { ...connection, accountId: 'other-A' } : connection,
        ),
        { key: 'bound-plan', name: 'Bound plan', kind: 'chatgpt-plan', accountId: 'bound-B' },
      ],
      presets: [
        {
          id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
          name: 'Bound plan preset',
          connectionKey: 'bound-plan',
          capability: 'write',
          model: 'gpt-6-luna',
          effort: '',
          fast: false,
        },
      ],
    };
    await chrome.storage.local.set({
      saul_user_settings: {
        ...defaults,
        connections: library.connections,
        sharedCredentials: 'saul',
        sharedPresetRevision: 1,
      },
      digest_fixture_config: { library, sections: {} },
    });
  }, DEFAULT_CONFIGURATION);
  await installDigestProvider(worker, false, undefined, [
    { id: 'other-A', label: 'Other account', signedIn: true, planEnabled: true },
    { id: 'bound-B', label: 'Bound account', signedIn: true, planEnabled: true },
  ]);
  await popup.reload();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await openPresetModal(popup, /^Bound plan preset\b/);
  const dialog = popup.getByRole('dialog');
  const model = dialog.getByLabel('ChatGPT model', { exact: true });
  await expect(model).toHaveValue('gpt-6-luna');
  await expect(dialog.getByLabel('Connection', { exact: true })).toHaveValue('bound-plan');
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await settingsSection(popup, 'Actions');
  await popup.getByLabel('Response language', { exact: true }).selectOption('Chinese');
  const savedLibrary = () =>
    worker.evaluate(async () => {
      const saved = (await chrome.storage.local.get('digest_fixture_config'))
        .digest_fixture_config as { library: SharedPresets };
      return saved.library;
    });
  await expect
    .poll(async () => (await savedLibrary()).connections)
    .toContainEqual(expect.objectContaining({ key: 'bound-plan', accountId: 'bound-B' }));
  await openPresetModal(popup, /^Bound plan preset\b/);
  await model.selectOption('fixture-work-model');
  await dialog
    .locator('summary')
    .filter({ hasText: /^Options$/ })
    .click();
  await dialog.getByRole('combobox', { name: /^Effort/ }).selectOption('high');
  if (reviewScreenshots)
    await popup.screenshot({ path: info.outputPath('bound-plan-inspection.png') });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const library = await savedLibrary();
  expect(library.connections).toContainEqual(
    expect.objectContaining({ key: 'bound-plan', accountId: 'bound-B' }),
  );
  expect(library.presets).toContainEqual(
    expect.objectContaining({
      name: 'Bound plan preset',
      connectionKey: 'bound-plan',
      model: 'fixture-work-model',
      effort: 'high',
    }),
  );
});

test('preset inspection stays clean through an unrelated save and stale-save review', async ({
  sandbox,
  fixtureServer,
}) => {
  const { popup, worker, context } = await sandbox.launch();
  const source = structuredClone(DEFAULT_CONFIGURATION);
  source.activeProfileId = 'default';
  source.openaiCompatible = {
    ...source.openaiCompatible,
    baseUrl: fixtureServer.origin + '/v1',
    model: 'saved-default',
  };
  source.chatgptPlan = { accountId: 'saved-local-account', model: 'saved-plan-model' };
  source.profiles = [
    { id: 'default', name: 'Default', config: { ...source.openaiCompatible } },
    {
      id: 'other',
      name: 'Other',
      config: { ...source.openaiCompatible, baseUrl: fixtureServer.origin + '/other/v1' },
    },
  ];
  source.configuration!.presets.push({
    id: 'other',
    name: 'Other preset',
    provider: 'openai-compatible',
    profileId: 'other',
    model: 'inspected-model',
  });
  source.configuration!.presets.push(
    ...Array.from({ length: 4 }, (_, index) => ({
      id: `spare-${index}`,
      name: `Spare ${index}`,
      provider: 'openai-compatible' as const,
      profileId: 'default',
      model: 'saved-default',
    })),
  );
  await worker.evaluate(
    (settings) => chrome.storage.local.set({ saul_user_settings: settings }),
    source,
  );
  await popup.reload();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Models');
  await popup.getByLabel('Find a preset', { exact: true }).fill('Other');
  await openPresetModal(popup, /^Other preset\b/);
  const dialog = popup.getByRole('dialog');
  await expect(dialog.getByLabel('Model name', { exact: true })).toHaveValue('inspected-model');
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  const other = await context.newPage();
  await other.goto(popup.url().replace('popup.html', 'library.html'));
  await settingsSection(other, 'Actions');
  await other.getByLabel('Response language', { exact: true }).selectOption('English');
  await expect
    .poll(async () =>
      worker.evaluate(
        async () =>
          (
            (await chrome.storage.local.get('saul_user_settings'))
              .saul_user_settings as Configuration
          ).responseLanguage,
      ),
    )
    .toBe('English');
  await settingsSection(popup, 'Actions');
  await popup.getByLabel('Response language', { exact: true }).selectOption('Chinese');
  await expect(popup.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await popup.getByRole('button', { name: 'Review latest', exact: true }).click();
  await expect(popup.getByRole('group')).toHaveCount(1);
  await popup.getByRole('radio', { name: 'Mine', exact: true }).check();
  await popup.getByRole('button', { name: 'Apply', exact: true }).click();
  await popup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(popup.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  await settingsSection(popup, 'Models');
  await expect(popup.getByLabel('Find a preset', { exact: true })).toHaveValue('Other');
  await openPresetModal(popup, /^Other preset\b/);
  await expect(dialog.getByLabel('Model name', { exact: true })).toHaveValue('inspected-model');
  const saved = await worker.evaluate(
    async () =>
      (await chrome.storage.local.get('saul_user_settings')).saul_user_settings as Configuration,
  );
  expect(saved.openaiCompatible).toEqual(source.openaiCompatible);
  expect(saved.activeProfileId).toBe(source.activeProfileId);
  expect(saved.chatgptPlan).toEqual(source.chatgptPlan);
  expect(saved.configuration?.selectedRecipeId).toBe(source.configuration!.selectedRecipeId);
  expect(saved.responseLanguage).toBe('Chinese');
});

test('two Settings surfaces retain a stale draft until deliberate discard', async ({
  sandbox,
}, info) => {
  const { popup, context } = await sandbox.launch();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  const other = await context.newPage();
  await other.goto(popup.url().replace('popup.html', 'library.html'));
  await settingsSection(other, 'Models');
  await openActionModal(popup, 'Explain');
  const firstDialog = popup.getByRole('dialog');
  await firstDialog.getByLabel('Action name', { exact: true }).fill('Saved in first surface');
  await openActionModal(other, 'Lookup');
  const otherDialog = other.getByRole('dialog');
  await otherDialog
    .getByLabel('Prompt template', { exact: true })
    .fill('Keep this draft: {{text}}');
  await firstDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(firstDialog).toHaveCount(0);
  await otherDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(otherDialog.getByRole('alert')).toContainText('Settings changed in another surface');
  await expect(otherDialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(otherDialog.getByLabel('Prompt template', { exact: true })).toHaveValue(
    'Keep this draft: {{text}}',
  );
  const stored = await other.evaluate(
    async () => (await chrome.storage.local.get('saul_user_settings')).saul_user_settings,
  );
  expect(stored).toHaveProperty('configuration.recipes.0.name', 'Saved in first surface');
  for (const width of [440, 1000]) {
    await other.setViewportSize({ width, height: 700 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await other.emulateMedia({ colorScheme });
      expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (reviewScreenshots)
        await other.screenshot({
          path: info.outputPath(`conflict-minimum-${width}-${colorScheme}.png`),
        });
    }
  }
  await otherDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  const discard = other.getByRole('dialog', { name: 'Discard unsaved changes?' });
  await discard.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(otherDialog.getByLabel('Prompt template', { exact: true })).toHaveValue(
    'Keep this draft: {{text}}',
  );
  await otherDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await discard.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(otherDialog).toHaveCount(0);
  await expect(
    other
      .getByRole('list', { name: 'Reading actions' })
      .getByText('Saved in first surface', { exact: true }),
  ).toBeVisible();
});

test('removing an action confirms its identity and cannot save a pending draft', async ({
  sandbox,
}) => {
  const { popup } = await sandbox.launch();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await openActionModal(popup, 'Lookup');
  const editor = popup.getByRole('dialog', { name: 'Edit Lookup', exact: true });
  const remove = editor.getByRole('button', { name: 'Remove action', exact: true });
  await remove.click();
  const confirmRemoval = popup.getByRole('dialog', { name: 'Remove action?' });
  await expect(confirmRemoval).toContainText('Lookup');
  await confirmRemoval.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirmRemoval).toHaveCount(0);
  await editor.getByLabel('Prompt template', { exact: true }).fill('Pending {{text}}');
  await expect(remove).toBeDisabled();
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await popup
    .getByRole('dialog', { name: 'Discard unsaved changes?' })
    .getByRole('button', { name: 'Discard' })
    .click();
  await openActionModal(popup, 'Lookup');
  await remove.click();
  await confirmRemoval.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(popup.getByRole('dialog')).toHaveCount(0);
  const actions = popup.getByRole('list', { name: 'Reading actions' });
  await expect(actions.getByText('Lookup', { exact: true })).toHaveCount(0);
  await expect(actions.getByRole('button', { name: /^Explain/ })).toBeEnabled();
  await popup.reload();
  await expect(actions).toBeVisible();
  await expect(actions.getByText('Lookup', { exact: true })).toHaveCount(0);
});

test('an uncertain commit reply keeps the draft and never sends the commit again', async ({
  sandbox,
}) => {
  const { popup } = await sandbox.launch();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await openActionModal(popup, 'Explain');
  const dialog = popup.getByRole('dialog');
  await dialog.getByLabel('Action name', { exact: true }).fill('Saved but acknowledgement lost');
  await popup.evaluate(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime) as (
      message: unknown,
    ) => Promise<unknown>;
    const state = globalThis as typeof globalThis & { commitCount?: number };
    state.commitCount = 0;
    chrome.runtime.sendMessage = (async (message: {
      target?: string;
      message?: { action?: string };
    }) => {
      const reply = await original(message);
      if (message.target === 'saul-settings' && message.message?.action === 'commit') {
        state.commitCount!++;
        throw new Error('Synthetic lost response');
      }
      return reply;
    }) as typeof chrome.runtime.sendMessage;
  });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('save outcome is unknown');
  await expect(dialog.getByLabel('Action name', { exact: true })).toHaveValue(
    'Saved but acknowledgement lost',
  );
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  expect(
    await popup.evaluate(
      () => (globalThis as typeof globalThis & { commitCount?: number }).commitCount,
    ),
  ).toBe(1);
  await dialog.getByRole('button', { name: 'Review latest', exact: true }).click();
  await expect(
    dialog.getByText('Your edits already match the saved values.', { exact: true }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByLabel('Action name', { exact: true })).toHaveValue(
    'Saved but acknowledgement lost',
  );
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  expect(
    await popup.evaluate(
      () => (globalThis as typeof globalThis & { commitCount?: number }).commitCount,
    ),
  ).toBe(1);
});

test('review latest keeps edits through read failure and cancel, resolves fields, then saves explicitly', async ({
  sandbox,
}, info) => {
  const { popup, context } = await sandbox.launch();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  const other = await context.newPage();
  await other.goto(popup.url().replace('popup.html', 'library.html'));
  await openActionModal(other, 'Explain');
  const otherDialog = other.getByRole('dialog');
  await otherDialog.getByLabel('Action name', { exact: true }).fill('My reading');
  await openActionModal(popup, 'Explain');
  const popupDialog = popup.getByRole('dialog');
  await popupDialog.getByLabel('Action name', { exact: true }).fill('Remote name');
  await popupDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(popupDialog).toHaveCount(0);
  await openPresetModal(popup, /^Current\b/);
  await popupDialog.getByLabel('Model name', { exact: true }).fill('remote-model');
  await popupDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(popupDialog).toHaveCount(0);
  await otherDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(otherDialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await other.evaluate(() => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime) as (
      message: unknown,
    ) => Promise<unknown>;
    let failRead = true;
    chrome.runtime.sendMessage = (async (value: {
      target?: string;
      message?: { action?: string };
    }) => {
      if (failRead && value.target === 'saul-settings' && value.message?.action === 'read') {
        failRead = false;
        throw new Error('Synthetic read failure');
      }
      return original(value);
    }) as typeof chrome.runtime.sendMessage;
  });
  const review = otherDialog.getByRole('button', { name: 'Review latest', exact: true });
  await review.click();
  await expect(otherDialog.getByRole('alert')).toContainText('Your draft is still here');
  await expect(otherDialog.getByLabel('Action name', { exact: true })).toHaveValue('My reading');
  await review.click();
  const heading = otherDialog.getByRole('heading', { name: 'Review latest settings', exact: true });
  await expect(heading).toBeFocused();
  await otherDialog.getByRole('button', { name: 'Cancel review', exact: true }).click();
  await expect(otherDialog.getByLabel('Action name', { exact: true })).toHaveValue('My reading');
  await review.click();
  const name = otherDialog.getByRole('group', { name: 'Action “My reading” · Name', exact: true });
  await expect(name.getByRole('radio', { name: 'Mine', exact: true })).not.toBeChecked();
  await expect(name.getByRole('radio', { name: 'Latest', exact: true })).not.toBeChecked();
  await otherDialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(heading).toBeVisible();
  await name.getByRole('radio', { name: 'Mine', exact: true }).check();
  for (const width of [390, 1000]) {
    await other.setViewportSize({ width, height: 800 });
    await other.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light' });
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (reviewScreenshots)
      await other.screenshot({
        path: info.outputPath(`review-edits-${width}.png`),
        fullPage: true,
      });
  }
  await otherDialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(otherDialog.getByLabel('Action name', { exact: true })).toHaveValue('My reading');
  const readSaved = () =>
    other.evaluate(
      async () => (await chrome.storage.local.get('saul_user_settings')).saul_user_settings,
    );
  expect(await readSaved()).toHaveProperty('configuration.recipes.0.name', 'Remote name');
  await otherDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(otherDialog).toHaveCount(0);
  const saved = await readSaved();
  expect(saved).toHaveProperty('configuration.recipes.0.name', 'My reading');
  expect(saved).toHaveProperty('configuration.presets.0.model', 'remote-model');
});

test('an appearance change in another surface does not conflict with a settings draft', async ({
  sandbox,
}) => {
  const { popup, context } = await sandbox.launch();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await openActionModal(popup, 'Explain');
  const dialog = popup.getByRole('dialog');
  await dialog.getByLabel('Action name', { exact: true }).fill('Personal recipe');
  const other = await context.newPage();
  await other.goto(popup.url().replace('popup.html', 'library.html'));
  await settingsSection(other, 'Preferences');
  await other.getByRole('checkbox', { name: 'Min Mode', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(
    (await popup.evaluate(() => chrome.storage.local.get('saul_minimum_mode'))).saul_minimum_mode,
  ).toBe(false);
});
