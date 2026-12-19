import { configurationNameLimit } from '../../../shared/model/presets.ts';
import type { SettingsOperations } from '../draft';
import { ConnectionForm } from './ConnectionForm';
import { ControlIcon } from '../../ui/ControlIcon';
import { useEffect, useState } from 'react';
import { OverflowMenu } from '../../ui/OverflowMenu';
import { connectionCapabilities } from '../../../shared/protocol/shared-presets-contract.mts';
import type { Configuration } from '../../configuration/definition';
import { localProfile, selectLocalProfile } from '../../configuration/connections';
import type { DraftInspectionSettings } from '../draft-storage';
import type { SettingsEdit } from '../draft';
import { officialOpenAI } from '../../../shared/protocol/credentials-contract.mts';
import { ConnectionManagement, type ConnectionManagementAction } from './ConnectionManagement';
import {
  presetCountLabel,
  presetsUsingConnection,
  type ConnectionChange,
} from '../connection-management';

export function BrowserLocalConnections({
  actions,
  settings,
  initialProfileId,
  allConnections,
  target,
  onTargetReached,
  edit,
  disabled,
  managementDisabled,
  manageConnection,
  onDirty,
  visible,
  integrations,
}: {
  actions: SettingsOperations;
  settings: DraftInspectionSettings;
  initialProfileId?: string;
  allConnections?: () => void;
  target?: { key?: string; profileId?: string };
  onTargetReached: () => void;
  edit: (edit: SettingsEdit) => void;
  disabled: boolean;
  managementDisabled: boolean;
  manageConnection: (change: ConnectionChange) => Promise<void>;
  onDirty: (dirty: boolean) => void;
  visible: boolean;
  integrations: () => void;
}) {
  const connections = allConnections ? [] : settings.connections;
  const [key, setKey] = useState(initialProfileId ? 'local-api-connections' : 'gpt-plan'),
    [profileId, setProfileId] = useState(initialProfileId || '');
  const [management, setManagement] = useState<ConnectionManagementAction>();
  useEffect(() => {
    if (!visible || !target) return;
    setKey(target.key ?? 'local-api-connections');
    if (target.profileId) setProfileId(target.profileId);
    onTargetReached();
  }, [visible, target, onTargetReached]);
  const connection = connections.find((p) => p.key === key);
  const selectedId =
    connection?.kind === 'openai-api'
      ? selectLocalProfile(settings, connection)
      : profileId || settings.activeProfileId;
  const profile = localProfile(settings, selectedId);
  const selectProfile = (id: string) => {
    if (connection?.kind === 'openai-api') edit({ type: 'connection-profile', key, profileId: id });
    else setProfileId(id);
  };
  const editProfile = (patch: Partial<Configuration['openaiCompatible']>) => {
    if (profile) edit({ type: 'connection', id: profile.id, patch });
  };
  const options: { key: string; name: string; presetCount?: number }[] = [
    ...connections.map((p) => ({
      key: p.key,
      name: p.name,
      presetCount: presetsUsingConnection(settings, p.key).length,
    })),
    { key: 'local-api-connections', name: 'Browser API profiles' },
  ];
  const selectedPresetCount = options.find((option) => option.key === key)?.presetCount ?? 0;
  const officialEndpoint = profile ? officialOpenAI(profile.config.baseUrl) : false;
  const sharedKeyUnavailable = settings.sharedCredentials === 'disconnected' && officialEndpoint;
  if (management && connection)
    return (
      <section hidden={!visible} className="settings-section" aria-label="Connections">
        <h2 className="view-title">Connections</h2>
        <ConnectionManagement
          key={management}
          action={management}
          connection={connection}
          settings={settings}
          disabled={managementDisabled}
          commit={async (change) => {
            await manageConnection(change);
            if (change.action === 'delete') setKey('local-api-connections');
          }}
          close={() => {
            setManagement(undefined);
            onDirty(false);
          }}
          openMove={() => setManagement('move')}
        />
      </section>
    );
  return (
    <section hidden={!visible} className="settings-section" aria-label="Connections">
      <h2 className="view-title">Connections</h2>
      {allConnections && (
        <button
          type="button"
          className="btn"
          disabled={managementDisabled}
          onClick={allConnections}
        >
          All connections
        </button>
      )}
      <div className="settings-models">
        <div className="preset-browser">
          <div className="preset-list" aria-label="Library connections and browser profiles">
            {options.map((p) => (
              <button
                type="button"
                key={p.key}
                aria-pressed={key === p.key}
                disabled={disabled}
                onClick={() => setKey(p.key)}
              >
                {p.name}
                {p.presetCount !== undefined && (
                  <span className="small muted standard-only">
                    {' · '}
                    {presetCountLabel(p.presetCount)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        <div className="stack preset-editor">
          <label className="field compact-preset">
            Library connection
            <select disabled={disabled} value={key} onChange={(e) => setKey(e.target.value)}>
              {options.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                  {p.presetCount !== undefined && ` · ${presetCountLabel(p.presetCount)}`}
                </option>
              ))}
            </select>
          </label>
          {connection && (
            <>
              <label className="field">
                Library connection name
                <input
                  aria-label="Library connection name"
                  value={connection.name}
                  maxLength={configurationNameLimit}
                  disabled={disabled}
                  onChange={(e) => edit({ type: 'connection-name', key, name: e.target.value })}
                />
              </label>
              <dl className="saul-metadata">
                <dt>Capabilities</dt>
                <dd>
                  {connectionCapabilities(connection)
                    .map((c) => c[0]!.toUpperCase() + c.slice(1))
                    .join(' · ')}
                </dd>
              </dl>
            </>
          )}
          {connection?.kind === 'chatgpt-plan' ? (
            <div className="stack">
              <p className="notice">ChatGPT uses the signed Saul helper.</p>
              <button type="button" className="btn" onClick={integrations}>
                Open Integrations
              </button>
            </div>
          ) : (
            <fieldset className="stack settings-fields" disabled={disabled}>
              <div className="row">
                <label className="field grow">
                  Endpoint profile
                  <select value={selectedId || ''} onChange={(e) => selectProfile(e.target.value)}>
                    <option value="">Choose an endpoint profile</option>
                    {selectedId && !profile && (
                      <option value={selectedId}>Unavailable endpoint profile</option>
                    )}
                    {settings.profiles?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn icon"
                  aria-label="Add endpoint profile"
                  title={actions['add-connection'].reason ?? 'Add endpoint profile'}
                  disabled={!actions['add-connection'].enabled}
                  onClick={() => {
                    const id = crypto.randomUUID();
                    edit({ type: 'add-connection', id });
                    selectProfile(id);
                  }}
                >
                  <ControlIcon symbol="add" />
                </button>
              </div>
              {profile ? (
                <>
                  <ConnectionForm
                    key={`${visible}:${key}:${profile.id}`}
                    nameLabel="Endpoint profile name"
                    name={{
                      value: profile.name,
                      change: (name) =>
                        edit({ type: 'connection', id: profile.id, patch: {}, name }),
                    }}
                    endpoint={{
                      value: profile.config.baseUrl,
                      placeholder: 'https://api.openai.com/v1',
                      change: (baseUrl) => editProfile({ baseUrl }),
                    }}
                    apiKey={
                      sharedKeyUnavailable
                        ? undefined
                        : {
                            value: profile.config.apiKey,
                            placeholder:
                              profile.config.credentialOwner === 'saul'
                                ? 'Replacement shared API key'
                                : 'Optional for local models',
                            change: (apiKey) => editProfile({ apiKey }),
                          }
                    }
                    showKeyOption
                  />
                  {sharedKeyUnavailable ? (
                    <div className="row">
                      <p className="small">
                        This connection uses the shared API key. Connect the Saul helper to manage
                        it.
                      </p>
                      <button type="button" className="btn" onClick={integrations}>
                        Open Integrations
                      </button>
                    </div>
                  ) : (
                    <p className="small">
                      {profile.config.credentialOwner === 'saul'
                        ? 'The Saul helper stores this API key in the Keychain for Saul and EZ.'
                        : 'This API key is stored in this Chrome profile.'}
                    </p>
                  )}
                  <p className="small">
                    Requests use this endpoint’s billing, separate from a ChatGPT plan.
                    {connection?.kind === 'openai-api' &&
                      !officialEndpoint &&
                      ' Speak requires the official OpenAI endpoint.'}
                  </p>
                  <details>
                    <summary>Endpoint templates</summary>
                    <div className="row settings-disclosure">
                      {[
                        ['OpenAI', 'https://api.openai.com/v1'],
                        ['DeepSeek', 'https://api.deepseek.com/v1'],
                        ['Ollama', 'http://localhost:11434/v1'],
                        ['OpenRouter', 'https://openrouter.ai/api/v1'],
                      ].map(([name, baseUrl]) => (
                        <button className="btn" key={name} onClick={() => editProfile({ baseUrl })}>
                          {name}
                        </button>
                      ))}
                    </div>
                  </details>
                  <p className="small muted standard-only">
                    Changing endpoint origin clears this connection's key. Save does not send a test
                    request.
                  </p>
                </>
              ) : (
                <p className="notice">Choose or add an endpoint profile.</p>
              )}
            </fieldset>
          )}
          {connection && (
            <OverflowMenu label="Manage library connection">
              {selectedPresetCount > 0 && (
                <button
                  type="button"
                  className="btn"
                  disabled={managementDisabled}
                  onClick={() => {
                    setManagement('move');
                    onDirty(true);
                  }}
                >
                  Move presets
                </button>
              )}
              <button
                type="button"
                className="btn danger"
                disabled={managementDisabled}
                onClick={() => {
                  setManagement('delete');
                  onDirty(true);
                }}
              >
                Delete connection
              </button>
            </OverflowMenu>
          )}
        </div>
      </div>
    </section>
  );
}
