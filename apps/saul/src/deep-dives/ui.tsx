import { ControlLabel } from '../ui/ControlLabel';
import { SettingsDialog } from '../ui/SettingsDialog';
import { useConfirmation } from '../ui/ConfirmationProvider';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { request } from '../platform/chrome/messages';
import { Disclosure } from '../ui/Disclosure';
import { CopyButton } from '../ui/CopyButton';
import { OverflowMenu } from '../ui/OverflowMenu';
import { useRefreshOnFocus } from '../ui/useRefreshOnFocus';
import {
  DEEP_DIVE_LABEL,
  DEEP_DIVE_RECORDS,
  DEEP_DIVE_TARGET,
  MAX_INSTRUCTION_LENGTH,
  type DeepDive,
  type DeepDiveRequest,
  type DeepDiveMessage,
  type DeepDiveResults,
} from './model';

const send = <T extends DeepDiveRequest>(message: T): Promise<DeepDiveResults[T['action']]> =>
  request({ target: DEEP_DIVE_TARGET, message } satisfies DeepDiveMessage);

const handoffText = {
  opening: 'Opening ChatGPT…',
  sending: 'Sending the prompt…',
  draft: 'Send manually in ChatGPT.',
  uncertain: 'Send unconfirmed. Check ChatGPT before sending again.',
} as const;

export function DeepDiveHistory() {
  const requestConfirmation = useConfirmation();
  const [items, setItems] = useState<DeepDive[] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useRefreshOnFocus(refresh);
  useEffect(() => {
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && DEEP_DIVE_RECORDS in changes) refresh();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [refresh]);
  useEffect(() => {
    let current = true;
    void send({ action: 'list' }).then(
      ({ items: saved, error: issue }) => {
        if (current) {
          setItems(saved);
          setError(issue);
        }
      },
      (issue) => {
        if (current) setError(issue.message);
      },
    );
    return () => {
      current = false;
    };
  }, [revision]);

  async function handle(operation: () => Promise<unknown>) {
    setError('');
    try {
      await operation();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : String(issue));
    }
  }

  return (
    <section className="stack" aria-label="Saved deep dives">
      <h2 className="sr-only">Saved deep dives</h2>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {!items && !error && (
        <p className="muted" role="status">
          Loading deep dives…
        </p>
      )}
      {items?.length === 0 && (
        <div className="empty">
          <p>No deep dives yet.</p>
          <p className="small muted standard-only">
            Right-click an article and choose {DEEP_DIVE_LABEL}.
          </p>
        </div>
      )}
      {!!items?.length && (
        <ul className="deep-dive-list">
          {items.map(({ id, title, article, prompt, handoff }) => {
            const waiting = handoff.phase === 'opening' || handoff.phase === 'sending';
            return (
              <li className="summary-entry deep-dive-entry" key={id}>
                <h3>{title}</h3>
                <div className="row wrap deep-dive-links">
                  <a href={article} target="_blank" rel="noreferrer">
                    Open article
                  </a>
                  {handoff.phase === 'sent' && (
                    <a href={handoff.url} target="_blank" rel="noreferrer">
                      Open ChatGPT
                    </a>
                  )}
                </div>
                {handoff.phase !== 'sent' && (
                  <p role="status" className="small muted">
                    {handoffText[handoff.phase]}
                  </p>
                )}
                {!waiting && handoff.phase !== 'sent' && (
                  <div className="row wrap">
                    <button
                      className="btn"
                      onClick={() => void handle(() => send({ action: 'open', id }))}
                    >
                      {handoff.phase === 'uncertain' ? 'Check ChatGPT' : 'Open ChatGPT'}
                    </button>
                    {handoff.phase === 'draft' && <CopyButton text={prompt} label="Copy prompt" />}
                  </div>
                )}
                {handoff.phase === 'draft' && (
                  <Disclosure label="Prompt">
                    <textarea
                      className="deep-dive-prompt"
                      readOnly
                      aria-label="Deep dive prompt"
                      rows={4}
                      value={prompt}
                    />
                  </Disclosure>
                )}
                {!waiting && (
                  <OverflowMenu>
                    <button
                      className="btn danger"
                      onClick={() =>
                        requestConfirmation({
                          title: 'Remove saved deep dive?',
                          message: 'This removes the saved entry from Saul.',
                          action: 'Remove',
                          onConfirm: () => void handle(() => send({ action: 'remove', id })),
                        })
                      }
                    >
                      Remove…
                    </button>
                  </OverflowMenu>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DeepDiveSettings({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const changed = saved !== null && draft !== saved;
  useEffect(() => {
    let current = true;
    void send({ action: 'instruction' }).then(
      (value) => {
        if (current) {
          setSaved(value);
          setDraft(value);
        }
      },
      (issue) => {
        if (current) setError(issue.message);
      },
    );
    return () => {
      current = false;
    };
  }, []);
  useLayoutEffect(() => {
    onDirty(changed);
  }, [onDirty, changed]);

  async function save() {
    if (saved === null || saving || !changed) return;
    if (!draft.trim()) {
      setError('Enter an instruction before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await send({
        action: 'save-instruction',
        value: draft,
        expected: saved,
      });
      setSaved(result);
      setDraft(result);
      setOpen(false);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : String(issue));
    } finally {
      setSaving(false);
    }
  }

  const requestConfirmation = useConfirmation();

  function requestClose() {
    if (!changed) {
      setError('');
      setOpen(false);
      return;
    }
    requestConfirmation({
      title: 'Discard unsaved instruction?',
      message: 'This discards your unsaved Deep dives instruction.',
      action: 'Discard',
      onConfirm: () => {
        if (saved !== null) setDraft(saved);
        setError('');
        setOpen(false);
      },
    });
  }

  function requestReload() {
    if (!changed) {
      void reload();
      return;
    }
    requestConfirmation({
      title: 'Reload saved instruction?',
      message: 'This replaces the unsaved deep dive instruction.',
      action: 'Reload instruction',
      onConfirm: () => void reload(),
    });
  }

  async function reload() {
    setSaving(true);
    try {
      const result = await send({ action: 'instruction' });
      setSaved(result);
      setDraft(result);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : String(issue));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel" data-deep-dive-settings>
      <button
        type="button"
        className="preference-row preference-action"
        onClick={() => setOpen(true)}
      >
        <ControlLabel symbol="deepDives" labeled />
        {changed && <span className="collapsed-draft small">Unsaved</span>}
      </button>
      {open && (
        <SettingsDialog
          title="Deep dives"
          busy={saving}
          onClose={requestClose}
          footer={
            <div className="row between">
              <span />
              <div className="row">
                <button type="button" className="btn" disabled={saving} onClick={requestClose}>
                  Cancel
                </button>
                <button
                  type="submit"
                  form="deep-dive-settings-form"
                  className="btn primary"
                  disabled={!changed || saving}
                >
                  {saving ? 'Saving…' : 'Save instruction'}
                </button>
              </div>
            </div>
          }
        >
          <form
            id="deep-dive-settings-form"
            className="stack"
            aria-label="Deep dive settings"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label className="field">
              Deep dive instruction
              <textarea
                name="instruction"
                rows={4}
                required
                value={draft}
                maxLength={MAX_INSTRUCTION_LENGTH}
                disabled={saving || saved === null}
                aria-describedby="deep-dive-instruction-help"
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError('');
                }}
              />
            </label>
            <p id="deep-dive-instruction-help" className="small muted">
              {DEEP_DIVE_LABEL} sends this instruction and the article URL to ChatGPT.
            </p>
            {error && (
              <p className="notice error" role="alert">
                {error}{' '}
                <button className="btn" type="button" disabled={saving} onClick={requestReload}>
                  Reload instruction
                </button>
              </p>
            )}
          </form>
        </SettingsDialog>
      )}
    </div>
  );
}
