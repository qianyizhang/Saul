import { ControlLabel } from '../../ui/ControlLabel';
import type { SettingsOperations } from '../draft';
import { ConnectionForm } from './ConnectionForm';
import { ControlIcon } from '../../ui/ControlIcon';
import { OverflowMenu } from '../../ui/OverflowMenu';
import { SettingsDialog } from '../../ui/SettingsDialog';
import { useConfirmation } from '../../ui/ConfirmationProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  connectionCapabilities,
  type ConnectionDefinition,
} from '../../../shared/protocol/shared-presets-contract.mts';
import {
  validConnectionStatus,
  type ConnectionStatus,
} from '../../../shared/protocol/connections-contract.mts';
import { credentialCall, credentialErrorDetails } from '../../native/credentials';
import { SettingsError } from './SettingsError';
import type { ModelPreset } from '../../../shared/model/presets.ts';
import type { PlanResults } from '../../../shared/protocol/credential-plan.mts';
import { useConnectionCatalog } from './useConnectionCatalog';
import { ConnectionManagement, type ConnectionManagementAction } from './ConnectionManagement';
import { presetCountLabel, presetsUsingConnection } from '../connection-management';
import { useConnectionSetup } from '../useConnectionSetup';
import type { Configuration } from '../../configuration/definition';
import type { ConnectionChange } from '../connection-management';
import type { CommitSetup } from '../../connections/client';

type Logout = PlanResults['logout'];
const message = (cause: unknown) => (cause instanceof Error ? cause.message : 'Connection failed.');

function PlanSignInAction({
  label,
  onClick,
  primary = false,
}: {
  label: string;
  onClick: () => void;
  primary?: boolean;
}) {
  const className = primary ? 'btn primary' : 'btn';
  // Opening the authorization tab dismisses Chrome's toolbar popup.
  if (document.documentElement.classList.contains('toolbar-popup')) {
    return (
      <a
        className={className}
        href={chrome.runtime.getURL('library.html?section=connections#settings')}
        target="_blank"
        rel="noreferrer"
        aria-label="Open Connections in a tab"
        title="Open Connections in a tab"
      >
        Open tab
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={onClick}>
      {label}
    </button>
  );
}

function ConnectionRow({
  connection,
  presetCount,
  enabled,
  locked,
  dirty,
  logout,
  reveal,
  onRevealed,
  setup,
  remove,
  manage,
  showHelper,
}: {
  connection: ConnectionDefinition;
  presetCount: number;
  enabled: boolean;
  locked: boolean;
  dirty: boolean;
  logout?: Logout;
  reveal: boolean;
  onRevealed: () => void;
  setup: () => void;
  remove: () => void;
  manage: (action: ConnectionManagementAction) => void;
  showHelper: () => void;
}) {
  const [status, setStatus] = useState<ConnectionStatus>();
  const [error, setError] = useState<Error>();
  const [readingStatus, setReadingStatus] = useState(false);
  const statusRequest = useRef<AbortController | null>(null);
  const row = useRef<HTMLElement>(null);
  const ready = enabled && (connection.kind !== 'chatgpt-plan' || !!connection.accountId);
  const signedOut = ready && !!logout && status?.signedIn !== true;
  const { catalog, chromeError, loading, checking, check } = useConnectionCatalog(
    connection.key,
    ready && !signedOut,
  );
  useEffect(() => {
    if (reveal) {
      row.current?.focus();
      onRevealed();
    }
  }, [reveal, onRevealed]);
  const readStatus = useCallback(async () => {
    statusRequest.current?.abort();
    const ac = new AbortController();
    statusRequest.current = ac;
    setReadingStatus(true);
    try {
      const reply = await credentialCall(
        { action: 'connection-status', connectionKey: connection.key },
        AbortSignal.any([ac.signal, AbortSignal.timeout(20_000)]),
      );
      if (!validConnectionStatus(reply.connection)) throw new Error('Invalid connection status.');
      if (!ac.signal.aborted) {
        setStatus(reply.connection);
        setError(undefined);
      }
    } catch (cause) {
      if (!ac.signal.aborted) setError(cause instanceof Error ? cause : new Error(message(cause)));
    } finally {
      if (!ac.signal.aborted) setReadingStatus(false);
    }
  }, [connection.key]);
  useEffect(() => {
    if (ready) void readStatus();
    return () => statusRequest.current?.abort();
  }, [ready, readStatus]);
  const failure = error?.message || catalog?.error || '';
  const identity =
    connection.kind === 'chatgpt-plan'
      ? (status?.identity ?? logout?.account.label) ||
        (connection.accountId ? 'Loading account…' : 'No account selected')
      : `${connection.baseUrl ?? 'https://api.openai.com/v1'}${status?.keySuffix ? ` · sk-***${status.keySuffix}` : ''}`;
  return (
    <article ref={row} tabIndex={-1} className="connection-row" aria-label={connection.name}>
      <div className="row between">
        <div className="row">
          <strong>{connection.name}</strong>
          <span className="small muted standard-only">{presetCountLabel(presetCount)}</span>
        </div>
        <OverflowMenu label={`More for ${connection.name}`} compact className="connection-more">
          <button
            type="button"
            className="btn"
            disabled={locked || dirty}
            onClick={() => manage('rename')}
          >
            Rename connection
          </button>
          {presetCount > 0 && (
            <button
              type="button"
              className="btn"
              disabled={locked || dirty}
              onClick={() => manage('move')}
            >
              Move presets
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={!enabled || locked || dirty}
            onClick={setup}
          >
            {connection.kind === 'chatgpt-plan' ? 'Sign in' : 'Replace key'}
          </button>
          {connection.kind === 'chatgpt-plan' && (
            <button
              type="button"
              className="btn"
              onClick={() => void chrome.tabs.create({ url: 'https://chatgpt.com/settings/usage' })}
            >
              Usage
            </button>
          )}
          <button
            type="button"
            className="btn danger"
            disabled={!enabled || locked || dirty}
            onClick={remove}
          >
            {connection.kind === 'chatgpt-plan' ? 'Sign out' : 'Remove key'}
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={locked || dirty}
            onClick={() => manage('delete')}
          >
            Delete connection
          </button>
        </OverflowMenu>
      </div>
      <p className="connection-capabilities">
        {connectionCapabilities(connection).map((capability) => (
          <span className="badge" key={capability}>
            {capability[0]!.toUpperCase() + capability.slice(1)}
          </span>
        ))}
      </p>
      {identity !== connection.name && <p className="connection-identity">{identity}</p>}
      <div className="row between">
        <span role="status">
          {!enabled
            ? 'Helper disconnected'
            : signedOut || status?.signedIn === false
              ? 'Signed out'
              : readingStatus || loading
                ? 'Checking…'
                : failure
                  ? 'Needs attention'
                  : status?.connected
                    ? '✓ Connected'
                    : 'Not set up'}
        </span>
        {!enabled ? (
          <button type="button" className="btn" onClick={showHelper}>
            Credential helper
          </button>
        ) : !ready || signedOut || status?.connected === false ? (
          <button type="button" className="btn" disabled={locked || dirty} onClick={setup}>
            Set up
          </button>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={locked || checking}
            onClick={() => {
              void readStatus();
              check();
            }}
          >
            <ControlLabel symbol="refresh" label="Check" />
          </button>
        )}
      </div>
      {signedOut && logout?.warning && (
        <p className="notice" role="status">
          {logout.warning}
        </p>
      )}
      <SettingsError
        message={failure}
        chromeError={error ? credentialErrorDetails(error) : chromeError}
      />
    </article>
  );
}

type ConnectionSettingsProps = {
  actions: SettingsOperations;
  settings: Configuration;
  visible: boolean;
  disabled: boolean;
  dirty: boolean;
  commit: CommitSetup;
  manageConnection: (change: ConnectionChange) => Promise<void>;
  showHelper: () => void;
  onDirty: (dirty: boolean) => void;
  focusConnection?: string;
  onConnectionFocused: () => void;
};

export function ConnectionSettings({
  actions,
  settings,
  visible,
  disabled,
  dirty,
  commit,
  manageConnection,
  showHelper,
  onDirty,
  focusConnection,
  onConnectionFocused,
}: ConnectionSettingsProps) {
  const setup = useConnectionSetup({ settings, onDirty, commit, manageConnection }, visible);
  const { draft, pending, status, plan } = setup;
  const { busy, error, chromeError, revision, logouts } = status;
  const { accounts, selectedAccount, defaultPlanName, needsPlanPermission, recoveryIntent } = plan;
  const [management, setManagement] = useState<{
    key: string;
    action: ConnectionManagementAction;
  }>();
  const [returnTo, setReturnTo] = useState<string>();
  const [recoveryKey, setRecoveryKey] = useState<{ id: string; value: string }>();
  const pendingId = pending?.id;
  const targetsPending = pending?.id === draft?.id && pending?.phase === 'credential';
  const editing =
    !pending || targetsPending || pending.definition.key !== (draft?.target?.key ?? draft?.id)
      ? draft
      : undefined;
  const enabled = settings.sharedCredentials === 'saul';
  const planReady = !!(selectedAccount?.signedIn && selectedAccount.planEnabled);
  const target = draft?.target;
  const registration = draft?.registration;
  const preparingRegistration = !!registration && !registration.accountId;
  const finishingRegistration = !!registration?.accountId;
  const boundPlan = draft?.fields.kind === 'plan' && !!target?.accountId;
  const managed = settings.connections.find((connection) => connection.key === management?.key);
  const returningAfterDelete =
    !!returnTo && !settings.connections.some((connection) => connection.key === returnTo);
  useEffect(() => {
    setRecoveryKey(undefined);
  }, [pendingId, pending?.phase]);
  const suggestedNameInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (returningAfterDelete) addButton.current?.focus();
  }, [returningAfterDelete]);
  useEffect(() => {
    if (preparingRegistration) suggestedNameInput.current?.focus();
  }, [preparingRegistration]);
  const requestConfirmation = useConfirmation();
  function cancelSetup() {
    if (!draft?.changed && !draft?.registration) return setup.close();
    requestConfirmation({
      title: 'Discard unsaved changes?',
      message:
        'Discard this connection form. Completed sign-ins and saved setup steps will remain.',
      action: 'Discard',
      onConfirm: setup.close,
    });
  }
  const remove = (connection: ConnectionDefinition) => {
    const action = connection.kind === 'chatgpt-plan' ? 'Sign out' : 'Remove API key';
    requestConfirmation({
      title: `${action}?`,
      message: `${action} in both Saul and EZ. Presets keep this connection and will show that setup is required.`,
      action,
      onConfirm: () => void setup.disconnect(connection),
    });
  };
  return (
    <section hidden={!visible} className="settings-section" aria-label="Connections">
      <div className="row between settings-section-head">
        <h2 className="view-title">Connections</h2>
        <button
          ref={addButton}
          type="button"
          className="btn icon"
          aria-label="Add connection"
          title={actions['add-managed-connection'].reason ?? 'Add connection'}
          disabled={disabled || busy || !actions['add-managed-connection'].enabled}
          onClick={() => setup.open()}
        >
          <ControlIcon symbol="add" />
        </button>
      </div>
      {dirty && (
        <p className="notice">Save the current settings draft before changing connections.</p>
      )}
      {!editing && !management && <SettingsError message={error} chromeError={chromeError} />}
      {!editing &&
        setup.foreignSetups.map((reservation) => {
          const name =
            settings.connections.find((connection) => connection.key === reservation.connectionKey)
              ?.name ?? reservation.connectionKey;
          return (
            <div className="row between" key={reservation.token}>
              <span>
                {reservation.active ? 'Active in EZ' : 'EZ setup'} · {name}
              </span>
              {reservation.active ? (
                <button type="button" className="btn" onClick={() => void setup.refreshPending()}>
                  Check again
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  disabled={busy || dirty || disabled}
                  onClick={() =>
                    requestConfirmation({
                      title: `Release the setup for ${name} from EZ?`,
                      message:
                        'The credential may already have changed. Releasing keeps the current credential and saved connection.',
                      action: 'Release setup',
                      onConfirm: () => void setup.release(reservation),
                    })
                  }
                >
                  Release setup
                </button>
              )}
            </div>
          );
        })}
      {!editing &&
        setup.pendingSetups
          .filter((record) => record.id !== pending?.id)
          .map((record) => (
            <div className="row between" key={record.id}>
              <span>{record.definition.name}</span>
              <button
                type="button"
                className="btn"
                aria-label={`Review setup for ${record.definition.name}`}
                disabled={busy}
                onClick={() => setup.reviewSetup(record.id)}
              >
                Review setup
              </button>
            </div>
          ))}
      {pending && !editing && (
        <fieldset className="stack settings-fields" disabled={busy || dirty || disabled}>
          <h3>Finish setting up {pending.definition.name}</h3>
          <p>{pending.definition.baseUrl ?? pending.definition.accountId}</p>
          <p role="status">
            {pending.phase === 'settings'
              ? pending.definition.kind === 'openai-api'
                ? 'The helper accepted the key. Finish setup checks the saved connection.'
                : 'Account setup finished. Finish setup checks the saved connection.'
              : 'The credential change was not confirmed. Review before submitting it again.'}
          </p>
          {pending.phase === 'credential' && pending.definition.kind === 'openai-api' && (
            <label className="field">
              API key
              <input
                type="password"
                autoComplete="off"
                value={recoveryKey?.id === pending.id ? recoveryKey.value : ''}
                onChange={(e) => setRecoveryKey({ id: pending.id, value: e.target.value })}
              />
            </label>
          )}
          <div className="row">
            {pending.definition.kind === 'chatgpt-plan' && recoveryIntent === 'check' && (
              <button
                type="button"
                className="btn"
                aria-label="Check original account"
                onClick={() => void setup.repairAccount(pending, 'check')}
              >
                <ControlLabel symbol="refresh" label="Check" />
              </button>
            )}
            {pending.definition.kind === 'chatgpt-plan' &&
              recoveryIntent &&
              recoveryIntent !== 'check' && (
                <PlanSignInAction
                  label={recoveryIntent === 'enable' ? 'Enable plan' : 'Sign in'}
                  onClick={() => void setup.repairAccount(pending, recoveryIntent)}
                />
              )}
            <button
              type="button"
              className="btn primary"
              onClick={() =>
                void setup.resume(
                  pending,
                  pending.phase === 'credential' && recoveryKey?.id === pending.id
                    ? recoveryKey.value
                    : '',
                )
              }
            >
              {pending.phase === 'settings' ? 'Finish setup' : 'Submit again'}
            </button>
            <button type="button" className="btn" onClick={() => void setup.discard(pending)}>
              Discard setup
            </button>
          </div>
        </fieldset>
      )}
      {status.signingIn && (
        <div className="row">
          <span role="status">Waiting for ChatGPT…</span>
          <button type="button" className="btn" onClick={setup.cancelSignIn}>
            Cancel sign-in
          </button>
        </div>
      )}
      {visible &&
        settings.connections.map((connection) => (
          <ConnectionRow
            key={JSON.stringify([
              connection.key,
              connection.accountId,
              connection.baseUrl,
              revision,
            ])}
            connection={connection}
            presetCount={presetsUsingConnection(settings, connection.key).length}
            enabled={enabled}
            locked={
              busy ||
              disabled ||
              setup.pendingSetups.some((record) => record.definition.key === connection.key)
            }
            dirty={dirty}
            logout={connection.accountId ? logouts.get(connection.accountId) : undefined}
            reveal={(focusConnection ?? returnTo) === connection.key}
            onRevealed={() => {
              setReturnTo(undefined);
              onConnectionFocused();
            }}
            setup={() => {
              if (!dirty && !disabled) setup.open(connection);
            }}
            remove={() => void remove(connection)}
            manage={(action) => {
              setup.clearError();
              setManagement({ key: connection.key, action });
              onDirty(true);
            }}
            showHelper={showHelper}
          />
        ))}
      {visible && management && managed && (
        <ConnectionManagement
          key={management.action}
          action={management.action}
          connection={managed}
          settings={settings}
          disabled={disabled || dirty}
          commit={(change) => setup.manage(managed, change)}
          close={() => {
            setReturnTo(management.key);
            setManagement(undefined);
            onDirty(false);
          }}
          openMove={() => setManagement({ key: management.key, action: 'move' })}
        />
      )}
      {visible && editing && !management && (
        <SettingsDialog
          title={
            preparingRegistration
              ? 'Register with ChatGPT'
              : finishingRegistration
                ? 'Finish ChatGPT setup'
                : target
                  ? `Set up ${target.name}`
                  : 'Add connection'
          }
          busy={busy}
          onClose={cancelSetup}
        >
          <SettingsError message={error} chromeError={chromeError} />
          <fieldset className="stack settings-fields" disabled={busy || disabled}>
            {!target && !registration && (
              <label className="field">
                Type
                <select
                  value={editing.fields.kind}
                  onChange={(e) =>
                    setup.update({ kind: e.target.value as typeof editing.fields.kind })
                  }
                >
                  <option value="plan">ChatGPT plan</option>
                  <option value="api">OpenAI API</option>
                  <option value="custom">Custom endpoint</option>
                </select>
              </label>
            )}
            {editing.fields.kind === 'plan' ? (
              preparingRegistration && registration ? (
                <>
                  <label className="field">
                    Name to paste in ChatGPT
                    <input
                      ref={suggestedNameInput}
                      readOnly
                      value={registration.name}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <p className="small">Paste this name in ChatGPT before approving.</p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn primary"
                      aria-label="Copy & open ChatGPT"
                      title="Copy name and open ChatGPT"
                      onClick={() => void setup.copyAndSignIn()}
                    >
                      Copy &amp; open
                    </button>
                    {error.startsWith('Could not copy the app name.') && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void setup.copyAndSignIn(false)}
                      >
                        Open ChatGPT
                      </button>
                    )}
                    <button type="button" className="btn" onClick={setup.backFromRegistration}>
                      Back
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {boundPlan || finishingRegistration ? (
                    <p className="small">Account · {selectedAccount?.label ?? 'Loading…'}</p>
                  ) : (
                    <label className="field">
                      Saved account
                      <select
                        value={editing.fields.accountId}
                        onChange={(e) => setup.update({ accountId: e.target.value })}
                      >
                        <option value="">Choose an account</option>
                        {accounts
                          .filter(
                            (account) =>
                              !settings.connections.some(
                                (connection) => connection.accountId === account.id,
                              ),
                          )
                          .map((account) => (
                            <option key={account.id} value={account.id}>
                              {account.label}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {!boundPlan && planReady && (
                    <>
                      {registration && (
                        <label className="row">
                          <input
                            type="checkbox"
                            checked={!!registration.confirmed}
                            onChange={(e) => setup.confirmRegistration(e.target.checked)}
                          />
                          I used {registration.name} in ChatGPT
                        </label>
                      )}
                      {!target && (
                        <ConnectionForm
                          name={{
                            value: editing.fields.name,
                            placeholder: defaultPlanName,
                            change: (name) => setup.update({ name }),
                          }}
                        />
                      )}
                    </>
                  )}
                  {(boundPlan || (!planReady && selectedAccount)) && (
                    <PlanSignInAction
                      label={needsPlanPermission ? 'Enable plan' : 'Sign in'}
                      onClick={() => void setup.signIn()}
                      primary
                    />
                  )}
                  {!boundPlan && !registration && (
                    <PlanSignInAction label="Register app" onClick={setup.register} />
                  )}
                </>
              )
            ) : (
              <>
                <ConnectionForm
                  name={
                    !target
                      ? { value: editing.fields.name, change: (name) => setup.update({ name }) }
                      : undefined
                  }
                  endpoint={
                    editing.fields.kind === 'custom'
                      ? {
                          value: editing.fields.endpoint,
                          disabled: !!target?.baseUrl,
                          placeholder: 'https://example.com/v1',
                          change: (endpoint) => setup.update({ endpoint }),
                        }
                      : undefined
                  }
                  apiKey={{
                    value: editing.fields.key,
                    placeholder:
                      editing.fields.kind === 'custom' ? 'Optional for localhost' : 'API key',
                    change: (key) => setup.update({ key }),
                  }}
                  showKeyOption
                />
                <p className="small">
                  {editing.fields.kind === 'api'
                    ? 'OpenAI API billing is separate from your ChatGPT plan.'
                    : 'Uses this endpoint’s billing. Keys stay bound to this endpoint.'}
                </p>
              </>
            )}
            {!preparingRegistration && (
              <div className="row">
                {(editing.fields.kind !== 'plan' || (!boundPlan && planReady)) && (
                  <button type="button" className="btn primary" onClick={() => void setup.save()}>
                    Save connection
                  </button>
                )}
                <button type="button" className="btn" onClick={cancelSetup}>
                  Cancel
                </button>
              </div>
            )}
          </fieldset>
        </SettingsDialog>
      )}
    </section>
  );
}

/** Show confirmed removals as soon as Settings opens, including unselected presets. */
export function ConnectionPresetWarnings({
  connection,
  presets,
  omitPresetId,
  edit,
}: {
  omitPresetId?: string;
  connection: ConnectionDefinition;
  presets: ModelPreset[];
  edit: (id: string) => void;
}) {
  const { catalog } = useConnectionCatalog(connection.key);
  if (!catalog?.fetchedAt) return null;
  const affected = presets.filter(
    (p) =>
      p.id !== omitPresetId &&
      p.connectionKey === connection.key &&
      p.model &&
      !catalog.models.some((m) => m.id === p.model),
  );
  if (!affected.length) return null;
  return (
    <div className="notice error" role="alert">
      {affected.map((p) => (
        <div className="row between" key={p.id}>
          <span>
            “{p.name}”: model “{p.model}” is no longer available.
          </span>
          <button type="button" className="btn" onClick={() => edit(p.id)}>
            <ControlLabel symbol="edit" label="Edit preset" />
          </button>
        </div>
      ))}
    </div>
  );
}
