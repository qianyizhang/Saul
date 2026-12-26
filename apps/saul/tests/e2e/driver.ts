import { DEFAULT_CONFIGURATION } from '../../src/configuration/definition.ts';
import { expect, type Page } from '@playwright/test';
import type {
  DbOperations,
  DbRequest,
  DbType,
  HistoryItem,
  Reply,
} from '../../shared/protocol/history-types.ts';
import type { WorkspaceRequest, WorkspaceResultFor } from '../../src/native/workspace';

export async function sendDb<K extends DbType>(
  page: Page,
  message: DbRequest<K>,
): Promise<DbOperations[K]['result']> {
  return page.evaluate(async (message) => {
    const reply = (await chrome.runtime.sendMessage({
      target: 'saul-workspace',
      message,
    })) as Reply<DbOperations[K]['result']> | undefined;
    if (!reply) throw new Error('Saul did not respond');
    if (!reply.success) throw new Error(reply.error);
    return reply.result;
  }, message);
}

export async function getHistory(page: Page): Promise<HistoryItem[]> {
  return (await sendDb(page, { type: 'DB_HISTORY_PAGE', payload: {} })).items;
}

export async function getFirstHistory(page: Page): Promise<HistoryItem> {
  const [first] = await getHistory(page);
  if (!first) throw new Error('Expected at least one saved reading');
  return first;
}

export async function sendWorkspace<T extends WorkspaceRequest>(
  page: Page,
  message: T,
): Promise<WorkspaceResultFor<T>> {
  return page.evaluate(async (message) => {
    const reply = (await chrome.runtime.sendMessage({
      type: 'WORKSPACE_TABS',
      ...message,
    })) as Reply<WorkspaceResultFor<T>> | undefined;
    if (!reply) throw new Error('Saul did not respond');
    if (!reply.success) throw new Error(reply.error);
    return reply.result;
  }, message);
}

export async function configureFixtureProvider(
  page: Page,
  origin: string,
  presetCount = 0,
): Promise<void> {
  const settings = structuredClone(DEFAULT_CONFIGURATION);
  settings.openaiCompatible = {
    baseUrl: origin + '/v1',
    apiKey: '',
    model: 'test-model',
    temperature: 0.3,
  };
  settings.activeProfileId = 'default';
  settings.profiles = [
    { id: 'default', name: 'Default', config: { ...settings.openaiCompatible } },
  ];
  settings.configuration!.presets[0] = {
    ...settings.configuration!.presets[0]!,
    model: 'test-model',
    profileId: 'default',
  };
  const presets = settings.configuration!.presets;
  while (presets.length < presetCount) {
    const id = 'seed-' + presets.length;
    presets.push({ ...presets[0]!, id, name: id });
  }
  await page.evaluate(async (settings) => {
    await chrome.storage.local.set({ saul_user_settings: settings });
  }, settings);
}

export async function explainSelection(page: Page, selector = '#concept'): Promise<void> {
  await expect(page.locator('saul-root')).toBeAttached();
  await page.locator(selector).click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Explain & open', exact: true }).click();
}

/** The keyboard entry deliberately leaves the page open without an answer card. */
export async function queueSelection(page: Page, selector = '#concept'): Promise<void> {
  await expect(page.locator('saul-root')).toBeAttached();
  await page.locator(selector).click({ clickCount: 3 });
  await expect(page.getByRole('button', { name: 'Explain & open', exact: true })).toBeVisible();
  await page.keyboard.press('Alt+Shift+KeyE');
}

export async function openFirstPageExplanation(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Page explanations', exact: true }).click();
  await page
    .getByRole('region', { name: 'Page explanations', exact: true })
    .getByRole('button')
    .first()
    .click();
}

type SettingsSection = 'Models' | 'Actions' | 'Preferences' | 'Connections';

export async function openSettings(page: Page, section?: SettingsSection): Promise<void> {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  if (section) await settingsSection(page, section);
}

/** Switch sections without leaving Settings or discarding the mounted draft. */
export async function settingsSection(page: Page, section: SettingsSection): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: section, exact: true })
    .click();
}

export async function readingMore(page: Page): Promise<void> {
  const card = page.getByRole('region', { name: 'Saul explanation' });
  await expect(card).toBeVisible();
  const more = card.getByRole('button', { name: 'More', exact: true });
  if ((await more.isVisible()) && (await more.getAttribute('aria-expanded')) !== 'true')
    await more.click();
}

export async function summaryMore(page: Page): Promise<void> {
  const tools = page.locator('.summary-tools');
  if ((await tools.isVisible()) && (await tools.getAttribute('open')) === null)
    await tools.locator('summary').click();
}

/** Open the browser endpoint profile modal through visible navigation. */
export async function apiConnections(page: Page, profileName = 'Default'): Promise<void> {
  await settingsSection(page, 'Connections');
  await page
    .getByRole('list', { name: 'Browser API profiles', exact: true })
    .getByRole('button', { name: new RegExp(`^${profileName}\\b`) })
    .click();
}

/** Open the preset editor modal for a named preset. */
export async function openPresetModal(page: Page, name: string | RegExp): Promise<void> {
  await settingsSection(page, 'Models');
  await page
    .getByRole('list', { name: 'Model presets', exact: true })
    .getByRole('button', { name })
    .click();
}

/** Open the action editor modal for a named action. */
export async function openActionModal(page: Page, name: string): Promise<void> {
  await settingsSection(page, 'Actions');
  await page
    .getByRole('list', { name: 'Reading actions' })
    .getByText(name, { exact: true })
    .click();
}
