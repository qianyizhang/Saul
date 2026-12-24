import { pairedGrants } from '../../../shared/protocol/paired-tools.mts';
import { useEffect, useRef, useState } from 'react';
import {
  checkPairing,
  manage,
  INTEGRATIONS,
  type IntegrationView,
} from '../../native/integrations';
import { CACHE_KEY } from '../../native/article-cache';
import { CommandCopy } from '../../ui/CommandCopy';

export function AgentAccess() {
  const [entries, setEntries] = useState<IntegrationView[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof checkPairing>>>(null);
  const [checking, setChecking] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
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
        <summary>
          <span>Agent access</span>
          <span className="agent-summary">
            {' '}
            ·{' '}
            {entries.length
              ? entries
                  .filter((e) => e.enabled)
                  .map((e) => e.name)
                  .join(', ') || 'Paused'
              : 'Connect…'}
          </span>
        </summary>
        <div className="stack">
          {entries.map((entry) => {
            const ref = { id: entry.id, revision: entry.revision };
            const grants = {
              enabled: entry.enabled,
              ...pairedGrants.parse(entry),
            };
            const toggle = (key: keyof typeof grants) =>
              void send({ ...ref, kind: 'change', ...grants, [key]: !grants[key] });
            return (
              <fieldset
                className="stack settings-fields"
                key={entry.id}
                aria-label={entry.name}
                disabled={busy}
              >
                <label className="toggle">
                  <strong>{entry.name}</strong>
                  <input
                    type="checkbox"
                    checked={entry.enabled}
                    onChange={() => toggle('enabled')}
                  />
                </label>
                <details>
                  <summary>Permissions</summary>
                  <div className="stack">
                    {(
                      [
                        ['articles', 'Read open articles'],
                        ['annotations', 'Read annotations in this Chrome profile'],
                        ['explanations', 'Read explanations on this Mac'],
                        ['library', 'Read Library on this Mac (Saul and EZ)'],
                        ...(entry.library
                          ? [
                              [
                                'organizeLibrary',
                                'Organize Library (bookmark, delete, restore)',
                              ] as const,
                            ]
                          : []),
                        ['settings', 'Read settings and prompts'],
                        ...(entry.settings
                          ? [
                              ['editSettings', 'Edit Saul settings'] as const,
                              ['editSharedActions', 'Edit shared Actions (Saul and EZ)'] as const,
                            ]
                          : []),
                        ['runActions', 'Run Actions'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="toggle">
                        {label}
                        <input
                          type="checkbox"
                          aria-describedby={
                            key === 'runActions' ? 'billing-' + entry.id : undefined
                          }
                          checked={entry[key]}
                          disabled={!entry.enabled}
                          onChange={() => toggle(key)}
                        />
                      </label>
                    ))}
                    <span className="small" id={'billing-' + entry.id}>
                      Model charges may apply · Results saved in Calls
                    </span>
                    <span className="small">Changing permissions expires current captures.</span>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void send({ ...ref, kind: 'remove' })}
                    >
                      Revoke pairing
                    </button>
                  </div>
                </details>
                <p className="small">
                  {!entry.enabled
                    ? 'Paused'
                    : entry.last
                      ? entry.last.operation + ' · ' + new Date(entry.last.time).toLocaleString()
                      : entry.articles
                        ? 'Open articles allowed'
                        : 'Right-click an article to share it.'}
                </p>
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
