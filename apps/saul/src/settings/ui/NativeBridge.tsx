import { ControlLabel } from '../../ui/ControlLabel';
import { reconnectNative } from '../../native/control-messages';
import { useEffect, useRef, useState } from 'react';
import { CommandCopy } from '../../ui/CommandCopy';

import { accessLevel } from '../../../shared/protocol/local-access.mts';
import { STATUS_KEY, isNativeBridgeStatus, type NativeBridgeStatus } from '../../native/bridge';
import {
  localAccessKeys,
  isLocalAccessChange,
  readLocalAccess,
  type LocalAccessPreferences,
} from '../../native/local-access';

const permissions = [
  {
    key: 'pages',
    name: 'Pages',
    effects: {
      off: 'Local tools cannot access page content.',
      read: 'Read live page content and preview changes.',
      write: 'Read and change pages. Starting a summary sends page content to its provider.',
    },
  },
  {
    key: 'annotations',
    name: 'Annotations',
    effects: {
      off: 'Local tools cannot access saved notes, screenshots or traces.',
      read: 'Read saved notes, screenshots and traces in the requested scope.',
      write:
        'Read notes, screenshots and traces, and add, edit or remove notes in the requested scope.',
    },
  },
] as const;

export function NativeBridge() {
  const [access, setAccess] = useState<LocalAccessPreferences>();
  const [status, setStatus] = useState<NativeBridgeStatus>({ state: 'disabled' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const setup = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    let active = true;
    let accessRevision = 0;
    let statusRevision = 0;
    const readStatus = (value: unknown) => {
      if (active && isNativeBridgeStatus(value)) setStatus(value);
    };
    const refresh = () => {
      const revision = ++accessRevision;
      void readLocalAccess()
        .then((value) => {
          if (active && revision === accessRevision) setAccess(value);
        })
        .catch((cause) => {
          if (active && revision === accessRevision) setError(String(cause));
        });
    };
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes[STATUS_KEY]) {
        statusRevision++;
        readStatus(changes[STATUS_KEY].newValue);
      }
      if (area === 'local' && isLocalAccessChange(changes)) refresh();
    };
    chrome.storage.onChanged.addListener(listener);
    const revision = statusRevision;
    void chrome.storage.session.get(STATUS_KEY).then(
      (data) => {
        if (revision === statusRevision) readStatus(data[STATUS_KEY]);
      },
      (cause) => {
        if (active && revision === statusRevision) setError(String(cause));
      },
    );
    refresh();
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

  async function save<K extends keyof LocalAccessPreferences>(
    key: K,
    value: LocalAccessPreferences[K],
  ) {
    const before = access;
    if (!before) return;
    setAccess({ ...before, [key]: value });
    setSaving(true);
    try {
      await chrome.storage.local.set({ [localAccessKeys[key]]: value });
      setError('');
    } catch (cause) {
      setAccess(await readLocalAccess().catch(() => before));
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function reconnect() {
    try {
      await reconnectNative();
      setError('');
    } catch (cause) {
      setError(String(cause));
    }
  }

  const missingHelper = status.error?.includes('Specified native messaging host not found');
  const install = `node scripts/setup.mts --components tabs --extension-id ${chrome.runtime.id}`;
  return (
    <section className="panel stack local-tools">
      <label className="toggle preference-row">
        <ControlLabel symbol="localTools" labeled />
        <input
          type="checkbox"
          aria-describedby="local-tool-access-effects"
          checked={access?.enabled ?? false}
          disabled={!access || saving}
          onChange={(event) => void save('enabled', event.target.checked)}
        />
      </label>
      <p id="local-tool-access-effects" className="small muted">
        Allows local apps to read tab titles and URLs.
        <span className="standard-only">
          {' '}
          This includes windows and groups. Incognito tabs are excluded. Saul’s Window view works
          independently.
        </span>
      </p>
      {access?.enabled && (
        <fieldset className="stack settings-fields" disabled={saving}>
          <section className="stack" aria-labelledby="local-tools-tabs">
            <strong id="local-tools-tabs">Tabs</strong>
            <label className="toggle">
              Organize tabs and windows
              <input
                type="checkbox"
                checked={access?.organize ?? false}
                onChange={(event) => void save('organize', event.target.checked)}
              />
            </label>
          </section>
          <label className="toggle">
            <span>
              <strong>History Read</strong>
              <span className="small muted">
                {' '}
                · Saved Saul passages, EZ lookups and their traces
              </span>
            </span>
            <input
              type="checkbox"
              checked={access?.history ?? false}
              onChange={(event) => void save('history', event.target.checked)}
            />
          </label>
          <label className="toggle">
            <span>
              <strong>Calls Read</strong>
              <span className="small muted">
                {' '}
                · Call results and traces, including failed launches in this profile
              </span>
            </span>
            <input
              type="checkbox"
              checked={access.calls}
              onChange={(event) => void save('calls', event.target.checked)}
            />
          </label>
          {permissions.map(({ key, name, effects }) => {
            const selectedLevel = access?.[key] ?? 'off';
            return (
              <div key={key} className="permission-setting">
                <label className="toggle">
                  <strong>{name}</strong>
                  <select
                    value={selectedLevel}
                    aria-describedby={`local-tools-${key}`}
                    onChange={(event) => void save(key, accessLevel.parse(event.target.value))}
                  >
                    <option value="off">Off</option>
                    <option value="read">Read</option>
                    <option value="write">Write</option>
                  </select>
                </label>
                <p id={`local-tools-${key}`} className="small muted">
                  {effects[selectedLevel]}
                </p>
              </div>
            );
          })}
        </fieldset>
      )}
      <div className={status.state === 'disabled' ? 'standard-only' : 'row between'}>
        <span className="badge" role="status">
          {status.state === 'connected'
            ? 'Connected to native host'
            : status.state === 'disabled'
              ? 'Bridge off'
              : status.state === 'connecting'
                ? 'Connecting…'
                : 'Disconnected'}
        </span>
        {status.state !== 'disabled' && !missingHelper && status.state !== 'connecting' && (
          <button type="button" className="btn" onClick={() => void reconnect()}>
            Reconnect
          </button>
        )}
      </div>
      {missingHelper && (
        <div className="notice error row between">
          <span role="alert">Chrome could not find the tab helper for this profile.</span>
          <button
            type="button"
            className="btn"
            aria-label="Set up tab helper"
            onClick={() => {
              if (!setup.current) return;
              setup.current.open = true;
              setup.current.querySelector('summary')?.focus();
            }}
          >
            Tab helper
          </button>
        </div>
      )}
      {(error || (status.error && !missingHelper)) && (
        <p className="notice error" role="alert">
          {error || status.error}
        </p>
      )}
      <details ref={setup}>
        <summary className="preference-row">
          <ControlLabel symbol="helperSetup" labeled />
        </summary>
        <div className="stack" style={{ marginTop: 12 }}>
          <p className="small muted standard-only">
            1. From the monorepo root, run this command to build and install the tab helper. Use
            --codex only to register a new Tab board. For an existing helper, follow docs/setup.md
            before upgrading:
          </p>
          {missingHelper && (
            <p className="small">
              Run this setup command from the Saul repository, then reconnect.
            </p>
          )}
          <CommandCopy command={install} label="Copy setup command" />
          {missingHelper && status.state !== 'disabled' && (
            <div className="row">
              <button
                type="button"
                className="btn"
                aria-label="Reconnect after setup"
                onClick={() => void reconnect()}
              >
                Reconnect
              </button>
            </div>
          )}
          <p className="small muted standard-only">
            2. Connect an agent above or enable Local tool access. Use Reconnect if the helper was
            just installed and access was already on.
          </p>
          <p className="small muted standard-only">
            3. After current work finishes, fully quit and reopen Codex to load the installed tools.
            Verify paired access with shares list or Local tool access with a tab preview.
          </p>
          <p className="small muted standard-only">
            Host missing? Check that the installed extension ID matches this one. After updating
            Node or the bridge, rerun the installer and reconnect. With multiple browser profiles,
            choose a session explicitly.
          </p>
          <code className="code">Extension ID: {chrome.runtime.id}</code>
          <details>
            <summary>History and configuration helper setup</summary>
            <CommandCopy
              command={`pnpm native:install --components chatgpt --extension-id ${chrome.runtime.id}`}
              label="Copy history and configuration helper setup command"
            />
          </details>
          <p className="small muted standard-only">
            Local tool access lets programs under your login use its grants. Turning it off leaves
            independent pairings unchanged.
          </p>
        </div>
      </details>
    </section>
  );
}
