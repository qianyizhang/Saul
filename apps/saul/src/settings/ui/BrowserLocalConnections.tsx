import { configurationNameLimit } from '../../../shared/model/presets.ts';
import type { SettingsOperations } from '../draft';
import { ConnectionForm } from './ConnectionForm';
import { ControlIcon } from '../../ui/ControlIcon';
import { SettingsDialog } from '../../ui/SettingsDialog';
import { useEffect, useRef, useState } from 'react';
import { OverflowMenu } from '../../ui/OverflowMenu';
import { connectionCapabilities } from '../../../shared/protocol/shared-presets-contract.mts';
import type { Configuration } from '../../configuration/definition';
import { localProfile, selectLocalProfile } from '../../configuration/connections';
import type { DraftInspectionSettings } from '../draft-storage';
import type { SettingsEdit } from '../draft';
import { officialOpenAI } from '../../../shared/protocol/credentials-contract.mts';
import { ConnectionManagement, type ConnectionManagementAction } from './ConnectionManagement';
import { SettingsModalFooter, type SaveState } from './SettingsFeedback';
import { SettingsRecovery } from './SettingsRecovery';
import type { RecoveryChoice, SettingsReview } from '../recovery';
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
  modal,
  openProfileModal,
  openConnectionModal,
  closeModal,
  onSave,
  draft,
  error,
  chromeError,
  review,
  applyReview,
  cancelReview,
  edit,
  commitEdit,
  disabled,
  managementDisabled,
  manageConnection,
  onDirty,
  visible,
  showHelper,
}: {
  actions: SettingsOperations;
  settings: DraftInspectionSettings;
  initialProfileId?: string;
  allConnections?: () => void;
  target?: { key: string; chooseProfile?: boolean };
  onTargetReached: () => void;
  modal?:
    | { kind: 'profile'; mode: 'edit' | 'add'; id: string }
    | { kind: 'library-connection'; key: string };
  openProfileModal: (mode: 'edit' | 'add', id?: string) => void;
  openConnectionModal: (key: string) => void;
  closeModal: (after?: () => void) => void;
  onSave: () => Promise<void>;
  draft: SaveState;
  error: string;
  chromeError?: string;
  review?: Pick<SettingsReview, 'changes'>;
  applyReview: (choices: Record<string, RecoveryChoice | undefined>) => void;
  cancelReview: () => void;
  edit: (edit: SettingsEdit) => void;
  commitEdit: (edit: SettingsEdit | SettingsEdit[]) => Promise<boolean>;
  disabled: boolean;
  managementDisabled: boolean;
  manageConnection: (change: ConnectionChange) => Promise<void>;
  onDirty: (dirty: boolean) => void;
  visible: boolean;
  showHelper: () => void;
}) {
  const connections = allConnections ? [] : settings.connections;
  const [management, setManagement] = useState<{
    key: string;
    action: ConnectionManagementAction;
  }>();
  const profilePicker = useRef<HTMLSelectElement>(null);
  const [openedInitial, setOpenedInitial] = useState(false);

  useEffect(() => {
    if (!visible || !initialProfileId || openedInitial) return;
    setOpenedInitial(true);
    openProfileModal('edit', initialProfileId);
  }, [visible, initialProfileId, openedInitial, openProfileModal]);

  useEffect(() => {
    if (!visible || !target) return;
    if (target.chooseProfile) profilePicker.current?.focus();
    else if (target.key && connections.some((c) => c.key === target.key))
      openConnectionModal(target.key);
    onTargetReached();
  }, [visible, target, connections, openConnectionModal, onTargetReached]);

  const managedConnection = connections.find((c) => c.key === management?.key);
  const editingConnection =
    visible && modal?.kind === 'library-connection'
      ? connections.find((c) => c.key === modal.key)
      : undefined;
  const editingProfile =
    visible && modal?.kind === 'profile' ? localProfile(settings, modal.id) : undefined;
  const officialEndpoint = editingProfile ? officialOpenAI(editingProfile.config.baseUrl) : false;
  const sharedKeyUnavailable = settings.sharedCredentials === 'disconnected' && officialEndpoint;
  const editProfile = (patch: Partial<Configuration['openaiCompatible']>) => {
    if (editingProfile) edit({ type: 'connection', id: editingProfile.id, patch });
  };
  return (
    <section hidden={!visible} className="settings-section" aria-label="Connections">
      <div className="row between settings-section-head">
        <h2 className="view-title">Connections</h2>
        <button
          type="button"
          className="btn icon"
          aria-label="Add endpoint profile"
          title={actions['add-connection'].reason ?? 'Add endpoint profile'}
          disabled={disabled || draft.saving || !actions['add-connection'].enabled}
          onClick={() => openProfileModal('add')}
        >
          <ControlIcon symbol="add" />
        </button>
      </div>
      {allConnections && (
        <div className="row">
          <button
            type="button"
            className="btn"
            disabled={managementDisabled}
            onClick={allConnections}
          >
            All connections
          </button>
        </div>
      )}
      <div className="stack">
        {connections.length > 0 && (
          <ul className="settings-item-list" aria-label="Library connections">
            {connections.map((c) => {
              const presetCount = presetsUsingConnection(settings, c.key).length;
              const selectedProfileId =
                c.kind === 'openai-api' ? selectLocalProfile(settings, c) : '';
              const selectedProfile = selectedProfileId
                ? localProfile(settings, selectedProfileId)
                : undefined;
              return (
                <li key={c.key} className="action-row">
                  <button
                    type="button"
                    className="action-row-main"
                    disabled={disabled}
                    onClick={() => openConnectionModal(c.key)}
                  >
                    <span className="action-row-title">
                      <strong>{c.name}</strong>
                      <span className="small muted standard-only">
                        {presetCountLabel(presetCount)}
                      </span>
                    </span>
                    <span className="small muted">
                      {connectionCapabilities(c)
                        .map((cap) => cap[0]!.toUpperCase() + cap.slice(1))
                        .join(' · ')}
                    </span>
                  </button>
                  <div className="action-row-controls">
                    {c.kind === 'openai-api' && (
                      <select
                        className="action-preset-select"
                        ref={target?.key === c.key ? profilePicker : undefined}
                        aria-label={`Endpoint profile for ${c.name}`}
                        disabled={disabled || draft.saving}
                        value={selectedProfileId || ''}
                        onChange={(e) =>
                          void commitEdit({
                            type: 'connection-profile',
                            key: c.key,
                            profileId: e.target.value,
                          })
                        }
                      >
                        <option value="">Choose profile</option>
                        {selectedProfileId && !selectedProfile && (
                          <option value={selectedProfileId}>Unavailable profile</option>
                        )}
                        {settings.profiles?.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <OverflowMenu label={`Manage ${c.name}`} compact className="connection-more">
                      <button
                        type="button"
                        className="btn"
                        disabled={disabled}
                        onClick={() => openConnectionModal(c.key)}
                      >
                        Rename connection
                      </button>
                      {presetCount > 0 && (
                        <button
                          type="button"
                          className="btn"
                          disabled={managementDisabled}
                          onClick={() => {
                            setManagement({ key: c.key, action: 'move' });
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
                          setManagement({ key: c.key, action: 'delete' });
                          onDirty(true);
                        }}
                      >
                        Delete connection
                      </button>
                    </OverflowMenu>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="stack settings-section-divider">
          <div className="row between">
            <h3 className="settings-subheading">Browser API profiles</h3>
          </div>
          {settings.profiles?.length ? (
            <ul className="settings-item-list" aria-label="Browser API profiles">
              {settings.profiles.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="settings-item-row"
                    disabled={disabled}
                    onClick={() => openProfileModal('edit', p.id)}
                  >
                    <span className="settings-item-copy">
                      <span className="settings-item-title">
                        <strong>{p.name}</strong>
                      </span>
                      <span className="small muted">{p.config.baseUrl}</span>
                    </span>
                    <span className="settings-item-action" aria-hidden="true">
                      <ControlIcon symbol="next" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="notice">Add an endpoint profile to configure a browser API connection.</p>
          )}
        </div>
      </div>

      {visible && management && managedConnection && (
        <ConnectionManagement
          key={`${management.key}:${management.action}`}
          action={management.action}
          connection={managedConnection}
          settings={settings}
          disabled={managementDisabled}
          commit={async (change) => {
            await manageConnection(change);
          }}
          close={() => {
            setManagement(undefined);
            onDirty(false);
          }}
          openMove={() => setManagement({ key: managedConnection.key, action: 'move' })}
        />
      )}

      {editingConnection && (
        <SettingsDialog
          title={`Edit ${editingConnection.name}`}
          busy={draft.saving}
          onClose={() => closeModal()}
          footer={
            !review ? (
              <SettingsModalFooter
                draft={draft}
                error={error}
                chromeError={chromeError}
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
            <fieldset className="stack settings-fields" disabled={disabled || draft.saving}>
              <label className="field">
                Name
                <input
                  aria-label="Library connection name"
                  value={editingConnection.name}
                  maxLength={configurationNameLimit}
                  onChange={(e) =>
                    edit({
                      type: 'connection-name',
                      key: editingConnection.key,
                      name: e.target.value,
                    })
                  }
                />
              </label>
              <dl className="saul-metadata">
                <div>
                  <dt>Capabilities</dt>
                  <dd>
                    {connectionCapabilities(editingConnection)
                      .map((c) => c[0]!.toUpperCase() + c.slice(1))
                      .join(' · ')}
                  </dd>
                </div>
              </dl>
            </fieldset>
          )}
        </SettingsDialog>
      )}

      {visible && modal?.kind === 'profile' && editingProfile && (
        <SettingsDialog
          title={
            modal.mode === 'add'
              ? 'New endpoint profile'
              : `Edit ${editingProfile.name || 'endpoint profile'}`
          }
          busy={draft.saving}
          onClose={() => closeModal()}
          footer={
            !review ? (
              <SettingsModalFooter
                draft={draft}
                error={error}
                chromeError={chromeError}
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
            <fieldset className="stack settings-fields" disabled={disabled || draft.saving}>
              <ConnectionForm
                key={`${modal.id}:${editingProfile.id}`}
                nameLabel="Endpoint profile name"
                name={{
                  value: editingProfile.name,
                  change: (name) =>
                    edit({ type: 'connection', id: editingProfile.id, patch: {}, name }),
                }}
                endpoint={{
                  value: editingProfile.config.baseUrl,
                  placeholder: 'https://api.openai.com/v1',
                  change: (baseUrl) => editProfile({ baseUrl }),
                }}
                apiKey={
                  sharedKeyUnavailable
                    ? undefined
                    : {
                        value: editingProfile.config.apiKey,
                        placeholder:
                          editingProfile.config.credentialOwner === 'saul'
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
                    This connection uses the shared API key. Connect the Saul helper to manage it.
                  </p>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => closeModal(() => showHelper())}
                  >
                    Credential helper
                  </button>
                </div>
              ) : (
                <p className="small muted">
                  {editingProfile.config.credentialOwner === 'saul'
                    ? 'The Saul helper stores this API key in the Keychain for Saul and EZ.'
                    : 'This API key is stored in this Chrome profile.'}
                </p>
              )}
              <p className="small muted">
                Requests use this endpoint’s billing, separate from a ChatGPT plan.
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
                    <button
                      type="button"
                      className="btn"
                      key={name}
                      onClick={() => editProfile({ baseUrl })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </details>
              <p className="small muted standard-only">
                Changing endpoint origin clears this connection’s key. Save does not send a test
                request.
              </p>
            </fieldset>
          )}
        </SettingsDialog>
      )}
    </section>
  );
}
