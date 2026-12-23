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
      if (command.kind === 'pair') setCode('');
    } catch (e) {
      setError(String(e));
      void load();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack" aria-label="Agent access">
      <div className="row between">
        <strong>Agent access</strong>
        <span className="badge">{entries.filter((e) => e.enabled).length} enabled</span>
      </div>
      <p className="small muted">
        Pair an integration to share individual articles for 30 minutes. Local tool access can stay
        off. Programs using the same key share its permissions.
      </p>
      {entries.length > 0 && (
        <p className="small muted">
          Annotations and explanations are read by exact URL. Read Library covers saved text across
          both apps. Read settings includes saved prompts, Model Presets and preferences.
          Credentials stay private.
        </p>
      )}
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
              <input type="checkbox" checked={entry.enabled} onChange={() => toggle('enabled')} />
            </label>
            {(
              [
                ['articles', 'Read open articles'],
                ['annotations', 'Read annotations in this Chrome profile'],
                ['explanations', 'Read explanations on this Mac'],
                ['library', 'Read Library on this Mac (Saul and EZ)'],
                ...(entry.library
                  ? [['organizeLibrary', 'Organize Library (bookmark, delete, restore)'] as const]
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
              Run Actions lets this integration send{' '}
              {entry.articles ? 'shared and open articles' : 'articles you share with it'} to a
              shared Action’s model and save results in Calls. Model charges may apply.
            </p>
            <p className="small muted">
              {!entry.enabled
                ? 'Disabled'
                : entry.articles
                  ? 'Can list web tab titles and URLs and read rendered articles.'
                  : 'Right-click a page and choose Share article with ' + entry.name + '.'}{' '}
              Changing access expires existing captures.
            </p>
            <p className="small">
              {entry.last
                ? entry.last.operation + ' · ' + new Date(entry.last.time).toLocaleString()
                : 'No activity yet'}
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
            <details>
              <summary>Manage pairing</summary>
              <div className="stack">
                <p className="small" style={{ overflowWrap: 'anywhere' }}>
                  Public key ending {entry.key.slice(-12)}. Set SAUL_INTEGRATION={entry.name} in
                  this integration’s CLI or MCP environment.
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
          </fieldset>
        );
      })}
      <details>
        <summary>Pair an integration</summary>
        <div className="stack">
          <p className="small">
            Run the command with a unique name for each integration. Paste only the public code from
            your own terminal. Pairing allows access to articles you explicitly share.
          </p>
          <CommandCopy command="~/.saul/bin/saul pair codex" label="Copy pairing command" />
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
