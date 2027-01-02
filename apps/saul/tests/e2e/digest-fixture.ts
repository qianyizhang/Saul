import { installCredentialPort } from './credential-port.ts';
import type { StorageHelperRequest } from '../../shared/protocol/storage-protocol.mts';
import { expect, type Worker, type BrowserContext, type Page } from '@playwright/test';
import type { CredentialRequest } from '../../shared/protocol/credentials-contract.mts';
import { DEFAULT_CONFIGURATION, type Configuration } from '../../src/configuration/definition';
import type { SharedPresets } from '../../shared/protocol/shared-presets-contract.mts';

import type { PlanAccount } from '../../shared/protocol/credential-plan.mts';
export async function installDigestProvider(
  worker: Worker,
  hold = false,
  failure?: string,
  accounts: PlanAccount[] = [
    { id: 'fixture', label: 'Fixture', signedIn: true, planEnabled: true },
  ],
) {
  await worker.evaluate(installCredentialPort);
  await worker.evaluate(
    async ({ hold, failure, accounts, defaults }) => {
      const settings =
        ((await chrome.storage.local.get('saul_user_settings'))
          .saul_user_settings as Configuration) || defaults;
      const savedFixture = (await chrome.storage.local.get('digest_fixture_config'))
        .digest_fixture_config as
        | {
            library: SharedPresets;
            sections: Record<string, { revision: number; value?: Record<string, unknown> }>;
          }
        | undefined;
      if (settings.sharedCredentials !== 'saul' || savedFixture) {
        const preset = {
          id: '4913d272-90cc-4edc-be19-300f3f99137e',
          name: 'Fixture summary',
          connectionKey: 'gpt-plan',
          model: 'gpt-6-luna',
          effort: 'medium',
          fast: false,
        };
        const connections = settings.connections.map((c) =>
          c.key === 'gpt-plan' ? { ...c, accountId: accounts[0]?.id } : c,
        );
        await chrome.storage.local.set({
          saul_user_settings: { ...settings, connections, sharedCredentials: 'saul' },
        });
        let library: SharedPresets = savedFixture?.library ?? {
          revision: 1,
          connections,
          presets: [preset],
        };
        const sections: Record<string, { revision: number; value?: Record<string, unknown> }> =
          savedFixture?.sections ?? {
            calls: { revision: 1, value: { schema: 2, library: [], builtinPresetId: preset.id } },
          };
        await chrome.storage.local.set({ digest_fixture_config: { library, sections } });
        setStorageControlFixture(
          async (host: string, packet: { id: string; request: StorageHelperRequest }) => {
            if (host !== 'com.saul.chatgpt')
              throw new Error('Configuration must use the storage helper');
            const r = packet.request;
            let result: Record<string, unknown>;
            if (r.action === 'presets-read') result = { library };
            else if (r.action === 'config-read')
              result = { config: sections[r.section] ?? { revision: 0 } };
            else if (r.action === 'config-save' || r.action === 'config-commit') {
              if ((sections[r.section]?.revision ?? 0) !== r.revision)
                throw new Error('Scoped settings changed');
              if (r.action === 'config-commit') {
                if (r.presetRevision !== library.revision)
                  throw new Error('Shared settings changed');
                library = {
                  revision: library.revision + 1,
                  connections: r.connections ?? library.connections,
                  presets: r.presets,
                };
              }
              sections[r.section] = { revision: r.revision + 1, value: r.value };
              await chrome.storage.local.set({ digest_fixture_config: { library, sections } });
              result = {
                config: sections[r.section],
                ...(r.action === 'config-commit' ? { library } : {}),
              };
            } else throw new Error('Unexpected summary settings operation: ' + r.action);
            return { id: packet.id, event: { type: 'result', ...result } };
          },
        );
      }
      const state = {
        requests: [] as CredentialRequest[],
        accounts,
        hold,
        modelsGate: undefined as Promise<void> | undefined,
        activity: undefined as ((phase: 'thinking' | 'output') => void) | undefined,
        active: 0,
        maxActive: 0,
        finishes: new Map<string, () => void>(),
      };
      Object.assign(globalThis, { digestFixture: state });
      globalThis.mockCredentialPort(
        (message, emit) => {
          const request = message.request;
          if (request.action !== 'connection-catalog' && request.action !== 'connection-run-hold')
            state.requests.push(request);
          queueMicrotask(() => {
            const models = ['gpt-6-luna', 'fixture-work-model'];
            if (request.action === 'connection-run-hold')
              emit({ type: 'connection-held', generation: '0'.repeat(64) });
            else if (request.action === 'connection-catalog')
              emit({
                type: 'result',
                catalog: {
                  fetchedAt: Date.now(),
                  models: models.map((id) => ({
                    id,
                    name: id,
                    capabilities: ['write'],
                    efforts: ['medium', 'high'],
                    defaultEffort: 'medium',
                  })),
                },
              });
            else if (request.action === 'accounts')
              emit({
                type: 'result',
                accounts: state.accounts,
              });
            else if (request.action === 'models') {
              const reply = () =>
                emit({
                  type: 'result',
                  models: models.map((slug) => ({
                    slug,
                    display_name: slug,
                    supportedReasoningEfforts: [
                      { effort: 'medium', description: 'Medium' },
                      { effort: 'high', description: 'High' },
                    ],
                    defaultReasoningEffort: 'medium',
                    isDefault: slug === 'gpt-6-luna',
                    ...(slug === 'fixture-work-model' ? { fastTier: 'fast' } : {}),
                  })),
                });
              if (state.modelsGate) void state.modelsGate.then(reply);
              else reply();
            } else if (message.request.action === 'generate') {
              if (failure) {
                emit({ type: 'error', message: failure });
                return;
              }
              state.active++;
              state.maxActive = Math.max(state.maxActive, state.active);
              const p = { en: 'A concise source-backed finding.', zh: '简明且基于来源的结论。' };
              let prefix = '';
              state.activity = (phase) => {
                if (phase === 'thinking') emit({ type: 'activity', phase });
                else if (!prefix) {
                  prefix = '{"lead":';
                  emit({ type: 'delta', text: prefix });
                }
              };
              const finish = () => {
                if (!state.finishes.delete(message.id)) return;
                state.active--;
                emit({
                  type: 'delta',
                  text: JSON.stringify({
                    lead: p,
                    points: [p, p],
                    caution: null,
                    flow: [],
                    terms: [],
                    question: null,
                  }).slice(prefix.length),
                });
                emit({ type: 'complete' });
              };
              state.finishes.set(message.id, finish);
              if (!state.hold) finish();
            }
          });
        },
        ({ id }) => {
          if (state.finishes.delete(id)) state.active--;
        },
      );
    },
    { hold, failure, accounts, defaults: DEFAULT_CONFIGURATION },
  );
}

export async function openDigestReader(
  context: BrowserContext,
  popup: Page,
  worker: Worker,
  urls: string | string[],
) {
  const tabIds = await worker.evaluate(
    async (sources) => {
      const tabs = await chrome.tabs.query({});
      return sources.map((url) => tabs.find((tab) => tab.url === url)!.id!);
    },
    typeof urls === 'string' ? [urls] : urls,
  );
  await expect
    .poll(() =>
      worker.evaluate(async (ids) => {
        const tabs = await Promise.all(ids.map((id) => chrome.tabs.get(id)));
        return tabs.every((tab) => tab.status === 'complete');
      }, tabIds),
    )
    .toBe(true);
  const opened = context.waitForEvent('page');
  await popup.evaluate(
    (tabIds) =>
      chrome.runtime.sendMessage({
        type: 'WORKSPACE_TABS',
        action: 'command',
        method: 'saul_summary_open',
        args: { tabIds },
      }),
    tabIds,
  );
  return opened;
}
