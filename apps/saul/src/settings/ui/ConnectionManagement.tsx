import { configurationNameLimit } from '../../../shared/model/presets.ts';
import { useState, type ReactNode } from 'react';
import { OverflowMenu } from '../../ui/OverflowMenu';
import { SettingsDialog } from '../../ui/SettingsDialog';
import { useConfirmation } from '../../ui/ConfirmationProvider';
import type { Configuration } from '../../configuration/definition';
import {
  connectionCapabilities,
  type ConnectionDefinition,
} from '../../../shared/protocol/shared-presets-contract.mts';
import {
  compatibleDestination,
  presetCountLabel,
  connectionManagementLabel,
  presetsUsingConnection,
  type ConnectionChange,
} from '../connection-management';

export type ConnectionManagementAction = ConnectionChange['action'];

export function ConnectionTitle({
  connection,
  count,
}: {
  connection: ConnectionDefinition;
  count: number;
}) {
  return (
    <>
      <strong>{connection.name}</strong>
      <span className="small muted standard-only">{presetCountLabel(count)}</span>
    </>
  );
}

export function CapabilityLabels({
  connection,
  badges = false,
}: {
  connection: ConnectionDefinition;
  badges?: boolean;
}) {
  const labels = connectionCapabilities(connection).map((c) => c[0]!.toUpperCase() + c.slice(1));
  return badges
    ? labels.map((label) => (
        <span key={label} className="badge">
          {label}
        </span>
      ))
    : labels.join(' · ');
}

export function ConnectionName({
  value,
  onChange,
  local = false,
}: {
  value: string;
  onChange: (value: string) => void;
  local?: boolean;
}) {
  return (
    <label className="field">
      {local ? 'Name' : 'Connection name'}
      <input
        name="name"
        aria-label={local ? 'Library connection name' : undefined}
        required={!local}
        maxLength={configurationNameLimit}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function ConnectionMenu({
  label,
  count,
  disabled,
  renameDisabled = disabled,
  manage,
  children,
}: {
  label: string;
  count: number;
  disabled: boolean;
  renameDisabled?: boolean;
  manage: (action: ConnectionManagementAction) => void;
  children?: ReactNode;
}) {
  return (
    <OverflowMenu label={label} compact className="connection-more">
      <button
        type="button"
        className="btn"
        disabled={renameDisabled}
        onClick={() => manage('rename')}
      >
        Rename connection
      </button>
      {count > 0 && (
        <button type="button" className="btn" disabled={disabled} onClick={() => manage('move')}>
          Move presets
        </button>
      )}
      {children}
      <button
        type="button"
        className="btn danger"
        disabled={disabled}
        onClick={() => manage('delete')}
      >
        Delete connection
      </button>
    </OverflowMenu>
  );
}

export function ConnectionManagement({
  action,
  connection,
  settings,
  disabled,
  commit,
  close,
  openMove,
}: {
  action: ConnectionManagementAction;
  connection: ConnectionDefinition;
  settings: Configuration;
  disabled: boolean;
  commit: (change: ConnectionChange) => Promise<void>;
  close: () => void;
  openMove: () => void;
}) {
  const [name, setName] = useState(connection.name);
  const [destinationKey, setDestinationKey] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const requestConfirmation = useConfirmation();
  function cancel() {
    if (name === connection.name && !destinationKey) return close();
    requestConfirmation({
      title: 'Discard unsaved changes?',
      message: 'Discard the connection changes in this dialog.',
      action: 'Discard',
      onConfirm: close,
    });
  }
  const linked = presetsUsingConnection(settings, connection.key);
  const destinations = settings.connections.filter(
    (candidate) =>
      candidate.key !== connection.key &&
      linked.some((preset) => compatibleDestination(preset, candidate)),
  );
  const destination = destinations.find((candidate) => candidate.key === destinationKey);
  const eligible = linked.filter(
    (preset) => destination && compatibleDestination(preset, destination),
  );
  const moving = eligible.filter((preset) => selected.has(preset.id));
  const title =
    action === 'rename'
      ? 'Rename connection'
      : action === 'move'
        ? 'Move presets'
        : 'Delete connection';
  const change: ConnectionChange =
    action === 'rename'
      ? { action, key: connection.key, name }
      : action === 'move'
        ? {
            action,
            key: connection.key,
            destination: destinationKey,
            presets: moving.map((preset) => preset.id),
          }
        : { action, key: connection.key };
  const ready =
    action === 'rename'
      ? !!name.trim() && name.trim() !== connection.name
      : action === 'move'
        ? moving.length > 0
        : linked.length === 0;

  async function save() {
    setError('');
    setSaving(true);
    try {
      await commit(change);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the connection change.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsDialog title={title} busy={saving} onClose={cancel}>
      <form
        className="stack settings-fields"
        aria-label={title}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !disabled && !saving) void save();
        }}
      >
        <p className="small">{connectionManagementLabel(connection)}</p>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        <fieldset className="stack settings-fields" disabled={saving}>
          {action === 'rename' && <ConnectionName value={name} onChange={setName} />}
          {action === 'move' &&
            (destinations.length ? (
              <>
                <label className="field">
                  Move to
                  <select
                    name="destination"
                    value={destinationKey}
                    onChange={(event) => {
                      const candidate = destinations.find(
                        (item) => item.key === event.target.value,
                      );
                      setDestinationKey(event.target.value);
                      setSelected(
                        new Set(
                          candidate
                            ? linked
                                .filter((preset) => compatibleDestination(preset, candidate))
                                .map((preset) => preset.id)
                            : [],
                        ),
                      );
                    }}
                  >
                    <option value="">Choose a connection</option>
                    {destinations.map((candidate) => (
                      <option key={candidate.key} value={candidate.key}>
                        {connectionManagementLabel(candidate)}
                      </option>
                    ))}
                  </select>
                </label>
                {destination && (
                  <fieldset className="stack settings-fields">
                    <legend>Presets to move</legend>
                    {linked.map((preset) => {
                      const supported = eligible.includes(preset);
                      return (
                        <label key={preset.id} className="row">
                          <input
                            type="checkbox"
                            name="preset"
                            value={preset.id}
                            disabled={!supported}
                            checked={supported && selected.has(preset.id)}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setSelected((current) => {
                                const next = new Set(current);
                                if (checked) next.add(preset.id);
                                else next.delete(preset.id);
                                return next;
                              });
                            }}
                          />
                          <span>
                            {preset.name}
                            {!supported && ' · Unsupported by this destination'}
                          </span>
                        </label>
                      );
                    })}
                  </fieldset>
                )}
                <p className="small">
                  Moved presets use the destination’s billing. Their models and options stay saved
                  and may need review.
                </p>
              </>
            ) : (
              <p className="small">
                {linked.length
                  ? 'Add a compatible destination connection first.'
                  : 'No presets use this connection.'}
              </p>
            ))}
          {action === 'delete' &&
            (linked.length ? (
              <>
                <p>Move these presets before deleting this connection.</p>
                <ul>
                  {linked.map((preset) => (
                    <li key={preset.id}>{preset.name}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                This removes the saved connection from Settings. Its credentials are managed
                separately.
              </p>
            ))}
          <div className="row">
            {action === 'delete' && linked.length > 0 ? (
              <button type="button" className="btn primary" onClick={openMove}>
                Move presets
              </button>
            ) : (
              <button
                type="submit"
                className={`btn ${action === 'delete' ? 'danger' : 'primary'}`}
                disabled={!ready || disabled}
              >
                {action === 'rename' ? 'Save name' : title}
              </button>
            )}
            <button type="button" className="btn" onClick={cancel}>
              Cancel
            </button>
          </div>
        </fieldset>
      </form>
    </SettingsDialog>
  );
}
