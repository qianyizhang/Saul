import { ControlLabel } from '../../ui/ControlLabel';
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

export function PresetSettings({
  actions,
  presets,
  selectedPresetId,
  selectedPreset,
  settings,
  inspection,
  visible,
  saved,
  locked,
  testing,
  edit,
  search,
  clearTest,
  test,
  onSpeechBusy,
  openConnections,
}: {
  actions: SettingsOperations;
  presets: ModelPreset[];
  selectedPresetId: string;
  selectedPreset: ModelPreset | undefined;
  settings: Pick<Configuration, 'connections' | 'profiles' | 'sharedCredentials'>;
  inspection: PresetInspection;
  visible: boolean;
  saved: boolean;
  locked: boolean;
  testing: boolean;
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
  const connectionCatalog = useConnectionCatalog(
    selectedConnection?.key,
    visible && !issue && (settings.sharedCredentials === 'saul' || !!localConnection),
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
  return (
    <section hidden={!visible} className="settings-section" aria-label="Models">
      <h2 className="view-title">Models</h2>
      <div className="settings-models">
        <div className="preset-browser">
          {presets.length > 6 && (
            <input
              className="search"
              aria-label="Find a preset"
              placeholder="Search"
              value={presetSearch}
              onChange={(e) => setPresetSearch(e.target.value)}
            />
          )}
          <div className="preset-list" aria-label="Model presets">
            {presets
              .filter((p) => p.name.toLocaleLowerCase().includes(presetSearch.toLocaleLowerCase()))
              .map((p) => (
                <button
                  type="button"
                  key={p.id}
                  aria-pressed={p.id === selectedPresetId}
                  disabled={locked}
                  onClick={() => {
                    edit({ type: 'select-preset', id: p.id });
                    clearTest();
                  }}
                >
                  {p.name}
                </button>
              ))}
          </div>
          {!presets.some((p) =>
            p.name.toLocaleLowerCase().includes(presetSearch.toLocaleLowerCase()),
          ) && <p role="status">No matching presets.</p>}
          <button
            className="btn icon"
            aria-label="Add preset"
            title={add.reason ?? 'Add preset'}
            disabled={locked || !add.enabled}
            onClick={() => {
              edit({ type: 'add-preset', id: crypto.randomUUID() });
              setPresetSearch('');
            }}
          >
            <ControlIcon symbol="add" />
          </button>
        </div>
        <div className="stack preset-editor">
          <div className="compact-preset row">
            <label className="field grow">
              Preset
              <select
                aria-label="Model Preset"
                value={selectedPresetId}
                disabled={locked}
                onChange={(e) => {
                  edit({ type: 'select-preset', id: e.target.value });
                  clearTest();
                }}
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn icon"
              aria-label="Add preset"
              title={add.reason ?? 'Add preset'}
              disabled={locked || !add.enabled}
              onClick={() => edit({ type: 'add-preset', id: crypto.randomUUID() })}
            >
              <ControlIcon symbol="add" />
            </button>
          </div>
          {selectedPreset && (
            <fieldset className="stack settings-fields" disabled={testing}>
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
                  visible={visible}
                  saved={saved}
                  previewDisabled={testing || !!selectedModelIssue}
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
                  testing={testing}
                  checkEndpoint={managedCheck ? undefined : () => test('endpoint')}
                  testGeneration={() => test('generation')}
                />
              )}
              <div className="row between">
                <button
                  className="btn quiet"
                  onClick={() => openConnections(currentConnection?.key)}
                >
                  <ControlLabel symbol="connections" />
                </button>
                <button
                  className="btn danger"
                  aria-label="Remove preset"
                  disabled={locked || !remove.enabled}
                  title={remove.reason}
                  onClick={() => edit({ type: 'remove-preset' })}
                >
                  Remove
                </button>
              </div>
            </fieldset>
          )}
        </div>
      </div>
    </section>
  );
}
