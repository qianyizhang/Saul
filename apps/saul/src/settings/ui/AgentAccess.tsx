import { pairedGrants } from '../../../shared/protocol/paired-tools.mts';
import { useEffect, useRef, useState } from 'react';
import { manage, INTEGRATIONS, type IntegrationView } from '../../native/integrations';
import { CACHE_KEY } from '../../native/article-cache';
import { CommandCopy } from '../../ui/CommandCopy';

export function AgentAccess() {
  const [entries, setEntries] = useState<IntegrationView[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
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
        setAdding(false);
      }
    } catch (e) {
      setError(String(e));
      void load();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack" aria-label="Agent access">
      <details>
        <summary>
          <strong>Agent access</strong> ·{' '}
          {entries.length
            ? entries
                .filter((e) => e.enabled)
                .map((e) => e.name)
                .join(', ') || 'Paused'
            : 'Connect…'}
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
                  <summary>Customize</summary>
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
                        ['settings', 'Read settings'],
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
                          checked={entry[key]}
                          disabled={!entry.enabled}
                          onChange={() => toggle(key)}
                        />
                      </label>
                    ))}
                    <p className="small muted">
                      Read Library covers both apps. Read settings includes saved prompts. Run
                      Actions sends articles to a model and saves results in Calls. Charges may
                      apply. Changes expire existing captures.
                    </p>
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
                  {entry.last
                    ? entry.last.operation + ' · ' + new Date(entry.last.time).toLocaleString()
                    : entry.articles
                      ? 'Open articles allowed'
                      : 'Share an article from its right-click menu.'}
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
          {entries.length > 0 && !adding ? (
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              Add agent
            </button>
          ) : (
            <div className="stack">
              <p className="small">
                Paste the public code from your agent. Only articles you explicitly share are
                available, for 30 minutes. Programs using the same key share access.
              </p>
              <label className="stack">
                Public pairing code
                <input
                  className="input"
                  type="text"
                  value={code}
                  maxLength={200}
                  autoComplete="off"
                  onChange={(event) => setCode(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn"
                disabled={busy || !code.trim()}
                onClick={() => void send({ kind: 'pair', code })}
              >
                Pair for sharing
              </button>
              <details>
                <summary>Get a code manually</summary>
                <CommandCopy command="~/.saul/bin/saul pair codex" label="Copy pairing command" />
              </details>
              {adding && (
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
