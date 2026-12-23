import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures.ts';
import { settingsSection } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import type { StorageHelperRequest } from '../../shared/protocol/storage-protocol.mts';
import type { SharedPresets } from '../../shared/protocol/shared-presets-contract.mts';

// Replace only the OS message transport. Production Settings, its write owner,
// scoped projection and typed library validation stay in the actual extension.
test('shared provider edits keep stable preset bindings and preserve Draw through unrelated saves', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { popup, worker, context } = await sandbox.launch();
  const connections = JSON.parse(
    readFileSync(
      new URL('../../../../contracts/fixtures/connections.json', import.meta.url),
      'utf8',
    ),
  ).connections;
  await worker.evaluate((connections) => {
    const state = {
      library: {
        revision: 0,
        connections,
        presets: [
          {
            id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
            name: 'Illustration',
            model: 'gpt-image-2.5-flare',
            effort: '',
            fast: false,
            connectionKey: 'openai-api',
            capability: 'draw' as const,
            imageOptions: { size: '1536x1024', quality: 'medium' },
          },
          {
            id: '559977a6-69e5-4014-a562-29b72522780f',
            name: 'Shared model',
            model: 'fixture',
            effort: '',
            fast: false,
            connectionKey: 'openai-api',
          },
          {
            id: 'c71fe86a-97d6-43e4-ad7c-bd1dabf447fd',
            name: 'Alternate',
            model: 'alternate',
            effort: '',
            fast: false,
            connectionKey: 'openai-api',
          },
        ],
      } as SharedPresets,
      sections: {} as Record<string, { revision: number; value?: Record<string, unknown> }>,
    };
    Object.assign(globalThis, { sharedSettingsFixture: state });
    setStorageControlFixture(
      async (_host: string, message: { id: string; request: StorageHelperRequest }) => {
        const request = message.request;
        if (request.action === 'config-commit') {
          if (
            (state.sections[request.section]?.revision || 0) !== request.revision ||
            state.library.revision !== request.presetRevision
          )
            throw new Error('Settings changed. Reload before saving again.');
          state.sections[request.section] = {
            revision: request.revision + 1,
            value: request.value,
          };
          state.library = {
            revision: request.presetRevision + 1,
            actions: request.actions,
            presets: request.presets,
            connections: request.connections || state.library.connections,
          };
          return {
            id: message.id,
            event: {
              type: 'result',
              config: state.sections[request.section],
              library: state.library,
            },
          };
        }
        if (request.action === 'config-read')
          return {
            id: message.id,
            event: { type: 'result', config: state.sections[request.section] || { revision: 0 } },
          };
        if (request.action === 'config-save') {
          if ((state.sections[request.section]?.revision || 0) !== request.revision)
            throw new Error('Scoped settings changed.');
          state.sections[request.section] = {
            revision: request.revision + 1,
            value: request.value,
          };
          return {
            id: message.id,
            event: { type: 'result', config: state.sections[request.section] },
          };
        }
        if (request.action === 'presets-save') {
          if (state.library.revision !== request.revision)
            throw new Error('Shared presets changed.');
          state.library = {
            revision: request.revision + 1,
            presets: request.presets,
            connections: request.connections || state.library.connections,
          };
        }
        if (request.action === 'presets-read' || request.action === 'presets-save')
          return { id: message.id, event: { type: 'result', library: state.library } };
        throw new Error('Unexpected provider operation');
      },
    );
  }, connections);
  const page = await context.newPage();
  await page.goto(popup.url().replace('popup.html', 'library.html'));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(page, 'Model Presets');
  await page.getByRole('button', { name: 'Illustration', exact: true }).click();
  await expect(page.getByLabel('Image model', { exact: true })).toHaveValue('gpt-image-2.5-flare');
  await expect(page.getByLabel('Model name', { exact: true })).toBeHidden();
  await settingsSection(page, 'Actions');
  await page.getByLabel('Response language', { exact: true }).selectOption('Chinese');
  await settingsSection(page, 'Connections');
  await page.getByRole('button', { name: 'My API', exact: true }).click();
  await expect(page.getByLabel('Library connection name', { exact: true })).toHaveValue('My API');
  await page.getByLabel('Library connection name', { exact: true }).fill('Renamed in Saul');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const saved = await worker.evaluate(
    () =>
      (
        globalThis as unknown as {
          sharedSettingsFixture: {
            library: SharedPresets;
            sections: Record<string, { value?: Record<string, unknown> }>;
          };
        }
      ).sharedSettingsFixture,
  );
  expect(saved.library.connections?.[1]).toEqual({
    key: 'openai-api',
    name: 'Renamed in Saul',
    kind: 'openai-api',
  });
  expect(saved.library.presets[0]).toMatchObject({
    connectionKey: 'openai-api',
    capability: 'draw',
    imageOptions: { size: '1536x1024', quality: 'medium' },
  });
  expect(saved.sections.settings?.value).not.toHaveProperty('connections');
  for (const width of [390, 1100])
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (reviewScreenshots)
        await page.screenshot({
          path: info.outputPath(`connections-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
    }
  await settingsSection(page, 'Actions');
  await page.getByRole('button', { name: 'Add action', exact: true }).click();
  await page.getByLabel('Action name', { exact: true }).fill('Find claims');
  await page
    .getByLabel('Action system instructions', { exact: true })
    .fill('List the claims in English.');
  await expect(page.getByLabel('Include permitted context in Saul')).not.toBeChecked();
  await page.getByRole('button', { name: 'Make default' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  for (const width of [390, 1100])
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.setViewportSize({ width, height: 720 });
      await page.emulateMedia({ colorScheme });
      await page.getByLabel('Action system instructions', { exact: true }).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (reviewScreenshots)
        await page.screenshot({
          path: info.outputPath(`settings-shared-action-${width}-${colorScheme}.png`),
          animations: 'disabled',
        });
    }
  await page.reload();
  await settingsSection(page, 'Actions');
  await expect(page.getByLabel('Action name', { exact: true })).toHaveValue('Find claims');
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await article.locator('#concept').click({ clickCount: 3 });
  const runWith = article.getByRole('combobox', { name: 'Run with' });
  await expect(runWith.locator('option:checked')).toHaveText('Shared model');
  await runWith.selectOption({ label: 'Alternate' });
  if (reviewScreenshots)
    await article.screenshot({ path: info.outputPath('shared-selection.png') });
  await article.close();
  await settingsSection(page, 'Calls');
  const picker = page.getByLabel('Call preset', { exact: true });
  await picker.selectOption({ label: 'Find claims' });
  await expect(picker).toHaveValue(/^shared:/);
  await worker.evaluate(() => {
    const state = (globalThis as unknown as { sharedSettingsFixture: { library: SharedPresets } })
      .sharedSettingsFixture;
    state.library.connections![1]!.name = 'Renamed in EZ';
    const actions = state.library.actions!;
    actions[0]!.name = 'Edited in EZ';
    while (actions.length < 32)
      actions.push({ ...actions[0]!, id: crypto.randomUUID(), name: 'Shared ' + actions.length });
    state.library.revision++;
  });
  await page.reload();
  await settingsSection(page, 'Calls');
  await expect(picker.locator('option:checked')).toHaveText('Edited in EZ');
  await settingsSection(page, 'Connections');
  await page.getByRole('button', { name: 'Renamed in EZ', exact: true }).click();
  await expect(page.getByLabel('Library connection name', { exact: true })).toHaveValue(
    'Renamed in EZ',
  );
  await settingsSection(page, 'Actions');
  await expect(page.getByRole('button', { name: 'Add action', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Duplicate', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Add local', exact: true }).click();
  await page.getByText('Edit action', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy to Shared', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Duplicate', exact: true })).toBeEnabled();
});
