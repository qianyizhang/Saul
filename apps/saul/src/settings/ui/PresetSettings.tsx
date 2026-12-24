import { ControlLabel } from '../../ui/ControlLabel';
import { SettingsDialog } from '../../ui/SettingsDialog';
import { configurationNameLimit } from '../../../shared/model/presets.ts';
import { useRef } from 'react';
import { ControlIcon } from '../../ui/ControlIcon';
import { connectionCapabilities } from '../../../shared/protocol/shared-presets-contract.mts';
import { catalogIssue } from '../../../shared/protocol/connections-contract.mts';
import type { ModelPreset } from '../../../shared/model/presets.ts';
import type { PresetInspection } from '../../configuration/inspect';
import type { Configuration } from '../../configuration/definition';
import type { SettingsOperations, SettingsEdit } from '../draft';
import { useConnectionCatalog } from './useConnectionCatalog';
import { CHROME_AI_RETIRED_MESSAGE } from '../../../shared/model/retired-provider.ts';
import { SettingsModalFooter, type ProviderTestState, type SaveState } from './SettingsFeedback';
import { SettingsRecovery } from './SettingsRecovery';
import type { RecoveryChoice, SettingsReview } from '../recovery';
import {
  DrawPresetFields,
  SpeakPresetFields,
  ManagedPlanPresetFields,
  ApiPresetFields,
} from './PresetFields';

type PresetEdit = Extract<
  SettingsEdit,
  {
    type:
      | 'select-preset'
      | 'add-preset'
      | 'preset-name'
      | 'preset-connection'
      | 'preset-local-provider'
      | 'preset'
      | 'preset-profile'
      | 'remove-preset';
  }
>;

function presetSummary(
  preset: ModelPreset,
  settings: Pick<Configuration, 'connections' | 'profiles'>,
) {
  if (preset.provider === 'chrome-ai') return 'Chrome on-device AI (retired)';
  const connection = preset.connectionKey
    ? (settings.connections.find((c) => c.key === preset.connectionKey)?.name ??
      `${preset.connectionKey} · unavailable`)
    : preset.provider === 'chatgpt-plan'
      ? 'ChatGPT plan'
      : (settings.profiles?.find((p) => p.id === preset.profileId)?.name ?? 'API connection');
  const model = preset.model.trim() || 'Needs a model';
  const parts = [connection, model];
  if (preset.fast) parts.push('Fast');
  return parts.join(' · ');
}

export function PresetSettings({
  actions,
  presets,
  defaultPresetId,
  selectedPresetId,
  selectedPreset,
  settings,
  inspection,
  visible,
  modalMode,
  openModal,
  closeModal,
  onSave,
  onRemove,
  draft,
  providerTest,
  error,
  chromeError,
  review,
  applyReview,
  cancelReview,
  locked,
  speechBusy,
  edit,
  search,
  clearTest,
  test,
  onSpeechBusy,
  openConnections,
}: {
  actions: SettingsOperations;
  presets: ModelPreset[];
  defaultPresetId?: string;
  selectedPresetId: string;
  selectedPreset: ModelPreset | undefined;
  settings: Pick<Configuration, 'connections' | 'profiles' | 'sharedCredentials'>;
  inspection: PresetInspection;
  visible: boolean;
  modalMode?: 'edit' | 'add';
  openModal: (mode: 'edit' | 'add', id?: string) => void;
  closeModal: (after?: () => void) => void;
  onSave: () => Promise<void>;
  onRemove: () => void;
  draft: SaveState;
  providerTest: ProviderTestState;
  error: string;
  chromeError?: string;
  review?: Pick<SettingsReview, 'changes'>;
  applyReview: (choices: Record<string, RecoveryChoice | undefined>) => void;
  cancelReview: () => void;
  locked: boolean;
  speechBusy: boolean;
  edit: (edit: PresetEdit) => void;
  search: { value: string; change: (value: string) => void };
  clearTest: () => void;
  test: (mode: 'endpoint' | 'generation') => void;
  onSpeechBusy: (busy: boolean) => void;
  openConnections: (connectionKey?: string) => void;
}) {
  const add = actions['add-preset'];
  const remove = actions['remove-preset'];
  const { value: presetSearch, change: setPresetSearch } = search;
  const modelField = useRef<HTMLInputElement | HTMLSelectElement | null>(null);
  const attachModelField = (node: HTMLInputElement | HTMLSelectElement | null) => {
    modelField.current = node;
  };
  const { connection: selectedConnection, remote, issue } = inspection;
  const managedCheck =
    remote.credentialOwner === 'saul' ||
    (!!selectedPreset?.connectionKey && settings.sharedCredentials !== undefined);
  const localConnection =
    selectedPreset?.provider === 'openai-compatible' && !managedCheck && !issue
      ? remote
      : undefined;
  const modalOpen = visible && Boolean(modalMode && selectedPreset);
  const connectionCatalog = useConnectionCatalog(
    selectedConnection?.key,
    modalOpen && !issue && (settings.sharedCredentials === 'saul' || !!localConnection),
    localConnection,
  );
  const modelOptions =
    connectionCatalog.catalog?.models.filter(
      (m) =>
        !m.capabilities.length || m.capabilities.includes(selectedPreset?.capability ?? 'write'),
    ) ?? [];
  const hasModelPicker = Boolean(selectedPreset && selectedPreset.provider !== 'chrome-ai');
  const blankModel = hasModelPicker && !selectedPreset?.model.trim();
  const removedModel = Boolean(
    selectedPreset?.model &&
    connectionCatalog.catalog?.fetchedAt &&
    !connectionCatalog.catalog.models.some((model) => model.id === selectedPreset.model),
  );
  const selectedModelIssue = blankModel
    ? 'This preset needs a model.'
    : settings.sharedCredentials === 'saul'
      ? catalogIssue(connectionCatalog.catalog, selectedPreset?.model ?? '')
      : undefined;
  const presetConnections = settings.connections;
  const currentConnection = selectedConnection;
  const editPreset = (change: Extract<SettingsEdit, { type: 'preset' }>) => {
    edit(change);
    clearTest();
  };
  const filtered = presets.filter((p) =>
    p.name.toLocaleLowerCase().includes(presetSearch.toLocaleLowerCase()),
  );
  return (
    <section hidden={!visible} className="settings-section" aria-label="Models">
      <div className="row between settings-section-head">
        <h2 className="view-title">Models</h2>
        <button
          type="button"
          className="btn icon"
          aria-label="Add preset"
          title={add.reason ?? 'Add preset'}
          disabled={locked || !add.enabled}
          onClick={() => {
            setPresetSearch('');
            openModal('add');
          }}
        >
          <ControlIcon symbol="add" />
        </button>
      </div>
      <div className="stack">
        {presets.length > 6 && (
          <input
            className="search"
            aria-label="Find a preset"
            placeholder="Search presets…"
            value={presetSearch}
            onChange={(e) => setPresetSearch(e.target.value)}
          />
        )}
        <ul className="settings-item-list" aria-label="Model presets">
          {filtered.map((p) => {
            const broken = p.provider === 'chrome-ai' || !p.model.trim();
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className="settings-item-row"
                  aria-current={p.id === selectedPresetId && modalOpen ? 'true' : undefined}
                  disabled={locked}
                  onClick={() => {
                    clearTest();
                    openModal('edit', p.id);
                  }}
                >
                  <span className="settings-item-copy">
                    <span className="settings-item-title">
                      <strong>{p.name}</strong>
                      {defaultPresetId === p.id && <span className="badge">Default</span>}
                      {p.capability && p.capability !== 'write' && (
                        <span className="badge">
                          {p.capability[0]!.toUpperCase() + p.capability.slice(1)}
                        </span>
                      )}
                    </span>
                    <span className={broken ? 'small settings-item-warn' : 'small muted'}>
                      {presetSummary(p, settings)}
                    </span>
                  </span>
                  <span className="settings-item-action" aria-hidden="true">
                    <ControlIcon symbol="next" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!filtered.length && <p role="status">No matching presets.</p>}
      </div>
      {modalOpen && selectedPreset && (
        <SettingsDialog
          title={modalMode === 'add' ? 'New preset' : `Edit ${selectedPreset.name || 'preset'}`}
          busy={draft.saving || providerTest.testing}
          onClose={() => closeModal()}
          footer={
            !review ? (
              <SettingsModalFooter
                draft={draft}
                providerTest={providerTest}
                error={error}
                chromeError={chromeError}
                speechBusy={speechBusy}
                left={
                  modalMode === 'edit' && (
                    <button
                      type="button"
                      className="btn danger"
                      aria-label="Remove preset"
                      disabled={
                        locked || draft.saving || draft.dirty || draft.blocked || !remove.enabled
                      }
                      title={draft.dirty ? 'Save or cancel your changes first.' : remove.reason}
                      onClick={onRemove}
                    >
                      Remove
                    </button>
                  )
                }
                onCancel={() => closeModal()}
                onSave={() => void onSave()}
              />
            ) : undefined
          }
        >
          {review ? (
            <SettingsRecovery
              review={review}
              error={error}
              apply={applyReview}
              cancel={cancelReview}
            />
          ) : (
            <fieldset
              className="stack settings-fields"
              disabled={providerTest.testing || draft.saving}
            >
              <label className="field">
                Name
                <input
                  aria-label="Preset name"
                  maxLength={configurationNameLimit}
                  value={selectedPreset.name}
                  disabled={locked}
                  onChange={(e) => edit({ type: 'preset-name', name: e.target.value })}
                />
              </label>
              <label className="field">
                Connection
                <select
                  aria-label="Connection"
                  disabled={locked}
                  value={
                    selectedPreset.connectionKey ||
                    (selectedPreset.provider === 'chatgpt-plan'
                      ? 'gpt-plan'
                      : selectedPreset.provider)
                  }
                  onChange={(e) => {
                    if (presetConnections.some((p) => p.key === e.target.value))
                      edit({ type: 'preset-connection', key: e.target.value });
                    else
                      edit({
                        type: 'preset-local-provider',
                        provider: e.target.value as 'openai-compatible' | 'chrome-ai',
                      });
                  }}
                >
                  {presetConnections.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                  <option value="openai-compatible">API connection</option>
                  {selectedPreset.connectionKey && !currentConnection && (
                    <option value={selectedPreset.connectionKey} disabled>
                      {selectedPreset.connectionKey} · unavailable
                    </option>
                  )}
                  {selectedPreset.provider === 'chrome-ai' && (
                    <option value="chrome-ai" disabled>
                      Chrome on-device AI (retired)
                    </option>
                  )}
                </select>
              </label>
              {selectedModelIssue && (
                <div className="notice error row between">
                  <span role="alert">{selectedModelIssue}</span>
                  {(blankModel || removedModel) && hasModelPicker && (
                    <button
                      className="btn"
                      type="button"
                      disabled={locked}
                      onClick={() => modelField.current?.focus()}
                    >
                      Choose model
                    </button>
                  )}
                </div>
              )}
              {connectionCatalog.catalog?.error && connectionCatalog.catalog.fetchedAt > 0 && (
                <p className="notice" role="status">
                  {connectionCatalog.catalog.error} Last known models are shown.
                </p>
              )}
              <label className="field">
                Capability
                <select
                  aria-label="Capability"
                  value={selectedPreset.capability ?? 'write'}
                  disabled={locked}
                  onChange={(e) =>
                    editPreset({
                      type: 'preset',
                      patch: {
                        capability: e.target.value as 'write' | 'draw' | 'speak',
                        model:
                          connectionCatalog.catalog?.models.find((m) =>
                            m.capabilities.includes(e.target.value as 'write' | 'draw' | 'speak'),
                          )?.id ?? '',
                      },
                    })
                  }
                >
                  <option value="write">Write</option>
                  <option
                    value="draw"
                    disabled={
                      !currentConnection ||
                      !connectionCapabilities(currentConnection).includes('draw')
                    }
                  >
                    Draw
                    {!currentConnection ||
                    !connectionCapabilities(currentConnection).includes('draw')
                      ? ' · requires an image-capable connection'
                      : ''}
                  </option>
                  <option
                    value="speak"
                    disabled={
                      !currentConnection ||
                      !connectionCapabilities(currentConnection).includes('speak')
                    }
                  >
                    Speak
                    {!currentConnection ||
                    !connectionCapabilities(currentConnection).includes('speak')
                      ? ' · requires OpenAI API'
                      : ''}
                  </option>
                </select>
              </label>
              {selectedPreset.capability === 'draw' ? (
                <DrawPresetFields
                  selectedPreset={selectedPreset}
                  modelOptions={modelOptions}
                  editPreset={editPreset}
                  modelField={attachModelField}
                  locked={locked}
                  loading={connectionCatalog.loading}
                />
              ) : selectedPreset.capability === 'speak' ? (
                <SpeakPresetFields
                  selectedPreset={selectedPreset}
                  modelOptions={modelOptions}
                  editPreset={editPreset}
                  modelField={attachModelField}
                  locked={locked}
                  visible={modalOpen}
                  saved={!draft.dirty}
                  previewDisabled={providerTest.testing || !!selectedModelIssue}
                  onBusyChange={onSpeechBusy}
                />
              ) : selectedPreset.provider === 'chatgpt-plan' &&
                settings.sharedCredentials === 'saul' ? (
                <ManagedPlanPresetFields
                  selectedPreset={selectedPreset}
                  modelOptions={modelOptions}
                  editPreset={editPreset}
                  modelField={attachModelField}
                />
              ) : selectedPreset.provider === 'chatgpt-plan' ? (
                <p className="notice">Connect to Saul in Connections to use ChatGPT.</p>
              ) : selectedPreset.provider === 'chrome-ai' ? (
                <p className="notice">{CHROME_AI_RETIRED_MESSAGE}</p>
              ) : (
                <ApiPresetFields
                  selectedPreset={selectedPreset}
                  modelOptions={modelOptions}
                  editPreset={editPreset}
                  modelField={attachModelField}
                  profiles={settings.profiles}
                  selectProfile={(id) => edit({ type: 'preset-profile', id })}
                  fallbackTemperature={remote.temperature}
                  testing={providerTest.testing}
                  checkEndpoint={managedCheck ? undefined : () => test('endpoint')}
                  testGeneration={() => test('generation')}
                />
              )}
              <div className="row">
                <button
                  type="button"
                  className="btn quiet"
                  onClick={() => closeModal(() => openConnections(currentConnection?.key))}
                >
                  <ControlLabel symbol="connections" labeled />
                </button>
              </div>
            </fieldset>
          )}
        </SettingsDialog>
      )}
    </section>
  );
}
