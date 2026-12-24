import { ControlLabel } from '../../ui/ControlLabel';
import { pairedGrants } from '../../../shared/protocol/paired-tools.mts';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  checkPairing,
  manage,
  INTEGRATIONS,
  type IntegrationView,
} from '../../native/integrations';
import { CACHE_KEY } from '../../native/article-cache';
import { CommandCopy } from '../../ui/CommandCopy';
import { Disclosure } from '../../ui/Disclosure';
import { AgentPermissions } from './AgentPermissions';

export function AgentAccess() {
  const [entries, setEntries] = useState<IntegrationView[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof checkPairing>>>(null);
  const [checking, setChecking] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const pendingFocus = useRef<HTMLElement | null>(null);
  // Disabling the fieldset during a save can move keyboard focus to the page.
  useLayoutEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body)
      pendingFocus.current?.focus({ preventScroll: true });
    pendingFocus.current = null;
  }, [busy]);
  async function check() {
    setChecking(true);
    setError('');
    try {
      setInvite(await checkPairing());
    } catch {
      setInvite(null);
      setError('Pairing requests unavailable · Check the storage helper');
    } finally {
      setChecking(false);
    }
  }
  const revision = useRef(0);
  const load = async () => {
    const current = ++revision.current;
    try {
      const entries = await manage({ kind: 'list' });
      if (current === revision.current) setEntries(entries);
    } catch (e) {
      if (current === revision.current) setError(String(e));
    }
  };
  useEffect(() => {
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (
        (area === 'local' && INTEGRATIONS in changes) ||
        (area === 'session' && CACHE_KEY in changes)
      )
        void load();
    };
    chrome.storage.onChanged.addListener(changed);
    void load();
    return () => {
      revision.current++;
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);
  async function send(command: Parameters<typeof manage>[0]) {
    if (command.kind === 'change' && document.activeElement instanceof HTMLElement)
      pendingFocus.current = document.activeElement;
    setBusy(true);
    setError('');
    try {
      const updated = await manage(command);
      revision.current++;
      setEntries(updated);
      if (command.kind === 'pair') {
        setCode('');
        setInvite(null);
        setAdding(false);
      }
    } catch (e) {
      setError(String(e));
      if (command.kind === 'pair' && command.requested) setInvite(null);
      void load();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack agent-access" aria-label="Agent access">
      <details
        ref={disclosure}
        onToggle={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.currentTarget.open) void check();
          else {
            setInvite(null);
            setAdding(false);
            setCode('');
          }
        }}
      >
        <summary className="preference-row">
          <ControlLabel symbol="agentAccess" />
          <span className="agent-summary small muted">
            {entries.length
              ? entries
                  .filter((e) => e.enabled)
                  .map((e) => e.name)
                  .join(', ') || 'Paused'
              : 'No agents'}
          </span>
        </summary>
        <div className="stack">
          {entries.map((entry) => {
            const ref = { id: entry.id, revision: entry.revision };
            const grants = pairedGrants.parse(entry);
            const flags = Object.values(grants);
            const toggle = (key: keyof typeof grants | 'enabled') =>
              void send({
                ...ref,
                kind: 'change',
                enabled: entry.enabled,
                ...grants,
                [key]: !entry[key],
              });
            return (
              <fieldset
                className="stack settings-fields"
                key={entry.id}
                aria-label={entry.name}
                disabled={busy}
              >
                <div className="row between">
                  <div className="pairing-name">
                    <strong>{entry.name}</strong>
                    <span className="small muted">
                      {entry.enabled
                        ? `${flags.filter(Boolean).length} of ${flags.length} enabled · This profile`
                        : 'Paused'}
                    </span>
                  </div>
                  <button type="button" className="btn" onClick={() => toggle('enabled')}>
                    {entry.enabled ? 'Pause' : 'Resume'}
                  </button>
                </div>
                <Disclosure label="Permissions">
                  <AgentPermissions
                    entry={entry}
                    toggle={toggle}
                    apply={(keys) => {
                      const next = { ...grants };
                      for (const key of pairedGrants.keyof().options)
                        next[key] = keys.includes(key);
                      void send({ ...ref, kind: 'change', enabled: entry.enabled, ...next });
                    }}
                  />
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => void send({ ...ref, kind: 'remove' })}
                  >
                    Revoke pairing
                  </button>
                </Disclosure>
                {entry.last ? (
                  <span className="small muted">
                    {entry.last.operation} · {new Date(entry.last.time).toLocaleString()}
                  </span>
                ) : (
                  entry.enabled &&
                  !entry.articles && (
                    <span className="small muted">Right-click an article to share it.</span>
                  )
                )}
                {entry.shares.map((share) => (
                  <div className="stack" key={share.shareId}>
                    <div className="small" style={{ overflowWrap: 'anywhere' }}>
                      {share.title || 'Shared article'} · Expires{' '}
                      {new Date(share.expiresAt).toLocaleTimeString()}
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void send({ ...ref, kind: 'unshare', shareId: share.shareId })}
                    >
                      Stop sharing
                    </button>
                  </div>
                ))}
              </fieldset>
            );
          })}
          {entries.length > 0 && !adding && !invite ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setAdding(true);
                void check();
              }}
            >
              Add agent
            </button>
          ) : (
            <div className="stack">
              {checking ? (
                <span role="status">Checking…</span>
              ) : invite ? (
                <div className="pairing-review">
                  <dl>
                    <dt>Agent</dt>
                    <dd>{invite.code.split('.')[1]}</dd>
                    <dt>Match code</dt>
                    <dd>{invite.confirmation}</dd>
                    <dt>Articles</dt>
                    <dd>Explicit shares · 30 minutes</dd>
                    <dt>Blocked</dt>
                    <dd>Open tabs, annotations, explanations, settings, Library and model runs</dd>
                    <dt>Applies to</dt>
                    <dd>All programs using this key</dd>
                  </dl>
                  <div className="row">
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busy}
                      onClick={() =>
                        void send({ kind: 'pair', code: invite.code, requested: true })
                      }
                    >
                      Pair for sharing
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => {
                        setInvite(null);
                        setAdding(false);
                        if (!entries.length && disclosure.current) {
                          disclosure.current.open = false;
                          disclosure.current.querySelector('summary')?.focus();
                        }
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="row between">
                    {!error && <span>No pending request</span>}
                    <button type="button" className="btn" onClick={() => void check()}>
                      Check again
                    </button>
                  </div>
                  <details>
                    <summary>Pair manually</summary>
                    <div className="stack">
                      <CommandCopy
                        command="~/.saul/bin/saul pair codex"
                        label="Copy pairing command"
                      />
                      <label className="stack" htmlFor="agent-pairing-code">
                        Public pairing code
                        <input
                          id="agent-pairing-code"
                          className="input"
                          type="text"
                          value={code}
                          maxLength={200}
                          autoComplete="off"
                          onChange={(event) => setCode(event.target.value)}
                        />
                      </label>
                      <ul>
                        <li>Explicit shares only · 30 minutes</li>
                        <li>All programs using this key</li>
                      </ul>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy || !code.trim()}
                        onClick={() => void send({ kind: 'pair', code })}
                      >
                        Pair for sharing
                      </button>
                    </div>
                  </details>
                </>
              )}
              {adding && !invite && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setAdding(false);
                    setCode('');
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>
      </details>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
