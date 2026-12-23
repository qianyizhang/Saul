import type { StorageHelperRequest } from '../../shared/protocol/storage-protocol.mts';
import { installDigestProvider } from './digest-fixture.ts';
import { DEFAULT_CONFIGURATION } from '../../src/configuration/definition';
import type {
  ConnectionDefinition,
  SharedPreset,
  SharedPresets,
} from '../../shared/protocol/shared-presets-contract.mts';
import type { PlanRequest } from '../../shared/protocol/credential-plan.mts';
import type { Worker } from '@playwright/test';

export const accounts = ['bound', 'spare'].map((id) => ({
  id,
  label: 'Same email · ' + id,
  signedIn: true,
  planEnabled: true,
}));
export interface Fixture {
  library: SharedPresets;
  sections: Record<string, { revision: number; value?: Record<string, unknown> }>;
  failChoiceSave: boolean;
  failSettingsRead?: boolean;
}
export async function installSharedSummary(
  worker: Worker,
  connections: ConnectionDefinition[],
  presets: SharedPreset[] = [],
  hold = false,
) {
  await worker.evaluate(
    async ({ defaults, connections, presets }) => {
      const previous = await chrome.storage.local.get('summary_fixture_config');
      const state: Fixture = (previous.summary_fixture_config as Fixture | undefined) ?? {
        library: { revision: 1, connections, presets },
        sections: {},
        failChoiceSave: false,
      };
      Object.assign(globalThis, { summaryConnectionFixture: state });
      if (!previous.summary_fixture_config) {
        await chrome.storage.local.set({
          summary_fixture_config: state,
          saul_user_settings: {
            ...defaults,
            connections,
            sharedCredentials: 'saul',
            sharedPresetRevision: 1,
            chatgptPlan: { accountId: 'spare', model: '' },
          },
        });
      }
      setStorageControlFixture(
        async (_host: string, packet: { id: string; request: StorageHelperRequest }) => {
          const r = packet.request;
          let result: Record<string, unknown>;
          if (r.action === 'presets-read' && state.failSettingsRead)
            return {
              id: packet.id,
              event: { type: 'error', message: 'Model settings disconnected' },
            };
          if (r.action === 'presets-read') result = { library: state.library };
          else if (r.action === 'config-read')
            result = { config: state.sections[r.section] ?? { revision: 0 } };
          else if (r.action === 'config-save' || r.action === 'config-commit') {
            if (state.failChoiceSave && r.action === 'config-save' && r.section === 'calls')
              return {
                id: packet.id,
                event: { type: 'error', message: 'Synthetic settings storage denied' },
              };
            if ((state.sections[r.section]?.revision ?? 0) !== r.revision)
              throw new Error('Scoped settings changed');
            if (r.action === 'config-commit') {
              if (r.presetRevision !== state.library.revision)
                throw new Error('Shared settings changed');
              state.library = {
                revision: r.presetRevision + 1,
                connections: r.connections ?? state.library.connections,
                presets: r.presets,
                actions: r.actions,
              };
            }
            state.sections[r.section] = { revision: r.revision + 1, value: r.value };
            await chrome.storage.local.set({ summary_fixture_config: state });
            result = {
              config: state.sections[r.section],
              ...(r.action === 'config-commit' ? { library: state.library } : {}),
            };
          } else throw new Error('Unexpected summary settings operation: ' + r.action);
          return { id: packet.id, event: { type: 'result', ...result } };
        },
      );
    },
    { defaults: DEFAULT_CONFIGURATION, connections, presets },
  );
  await installDigestProvider(worker, hold, undefined, accounts);
}
export async function generations(worker: Worker) {
  return worker.evaluate(() =>
    (
      globalThis as unknown as { digestFixture: { requests: PlanRequest[] } }
    ).digestFixture.requests.filter((r) => r.action === 'generate'),
  );
}

export const home = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Home Luna',
  model: 'gpt-6-luna',
  effort: 'medium',
  fast: false,
  connectionKey: 'gpt-plan',
};
export const work = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Work careful reading',
  model: 'fixture-work-model',
  effort: 'high',
  fast: true,
  connectionKey: 'work',
};
export const connections: ConnectionDefinition[] = [
  { key: 'gpt-plan', name: 'Home', kind: 'chatgpt-plan', accountId: 'bound' },
  { key: 'work', name: 'Work', kind: 'chatgpt-plan', accountId: 'spare' },
];
