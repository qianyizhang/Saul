import { Crosshair, Image as ImageIcon, Plus } from 'lucide-react';
import { sendAnnotationTab } from './messages';
import { annotationLabels } from './labels';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { AnnotationAttempt } from '../../shared/protocol/annotation-attempts.ts';
import { annotationMessage } from './client';
import { MAX_ANNOTATION_BATCH } from '../../shared/protocol/annotations.ts';
import { annotationTargets, chromeAnnotationPanel } from './panel-session';
import { useAnnotationEditorSession } from './editor-session';
import { ControlIcon } from '../ui/ControlIcon';
import { InspectionText } from '../ui/InspectionText';
import './panel.css';

const FILTERS = [
  ['open', 'Open'],
  ['done', 'Done'],
  ['all', 'All'],
  ['deleted', 'Deleted'],
] as const;

const RUN_STATUS_LABELS: Record<string, string> = {
  queued: 'Queued',
  running: 'Running',
  saving: 'Saving',
  completed: 'Completed',
  failed: 'Failed',
  stopped: 'Stopped',
};

function runStatusLabel(status: string) {
  return RUN_STATUS_LABELS[status] ?? status;
}

function formatAuthor(author: { kind: string; name: string }) {
  if (author.kind === 'user') return author.name || 'You';
  return author.name;
}

function authorKindLabel(kind: string) {
  return kind ? kind[0]!.toUpperCase() + kind.slice(1) : kind;
}

export function AnnotationPanel({ windowId }: { windowId: number }) {
  const session = useMemo(() => chromeAnnotationPanel(windowId), [windowId]);
  useEffect(() => session.observe(), [session]);
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { page, records, selected, filter, checked, choices, busy, readError, commandError } =
    snapshot;
  const [preset, setPreset] = useState(''),
    [call, setCall] = useState(''),
    [textOnly, setTextOnly] = useState(false),
    [current, setCurrent] = useState(false);
  const targets = annotationTargets(snapshot);
  const [advanced, setAdvanced] = useState(false);
  const labels = useMemo(() => annotationLabels(records), [records]);
  const selectedRecord = records.find((r) => r.id === selected);
  const showDetail = Boolean(page && selected && selectedRecord);
  const backButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const returnToRecord = useRef<string>(undefined);
  useEffect(() => {
    if (showDetail) {
      backButton.current?.focus();
      return;
    }
    if (returnToRecord.current === undefined) return;
    const id = CSS.escape(returnToRecord.current);
    returnToRecord.current = undefined;
    list.current?.querySelector<HTMLButtonElement>(`[data-annotation-id="${id}"]`)?.focus();
  }, [showDetail]);

  return (
    <section className="annotations stack" aria-label="Page annotations">
      {!showDetail ? (
        <>
          <header className="annotations-bar">
            <p className="annotations-page-title small muted truncate" title={page?.title}>
              {page?.title ?? 'Choose an ordinary web page.'}
            </p>
            <div className="annotations-bar-actions">
              <button
                type="button"
                className="btn primary annotations-new"
                disabled={!page}
                onClick={() => void session.capture()}
              >
                <Plus size={15} aria-hidden="true" />
                Annotate
              </button>
              <button
                type="button"
                className="btn icon quiet"
                aria-label="Refresh annotations"
                title="Refresh"
                onClick={() => void session.refresh()}
              >
                <ControlIcon symbol="refresh" />
              </button>
            </div>
          </header>

          {readError && (
            <p className="notice error" role="alert">
              {readError}
            </p>
          )}
          {commandError && (
            <p className="notice error" role="alert">
              {commandError}
            </p>
          )}

          <nav className="annotations-filters" aria-label="Filter annotations">
            {FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                title={key === 'deleted' ? 'Recently deleted' : undefined}
                onClick={() => session.setFilter(key)}
              >
                {label}
              </button>
            ))}
          </nav>

          {filter === 'deleted' && (
            <p className="small muted annotations-retention">
              Deleted annotations and images are retained for 365 days. Restore them or delete
              permanently.
            </p>
          )}

          {!records.length ? (
            <p className="empty muted">
              No {filter === 'all' ? '' : filter === 'deleted' ? 'deleted ' : `${filter} `}
              annotations on this page.
            </p>
          ) : (
            <ul className="annotation-list" ref={list}>
              {records.map((a) => (
                <li
                  key={a.id}
                  className={selected === a.id ? 'annotation-row selected' : 'annotation-row'}
                >
                  {advanced && filter !== 'deleted' && (
                    <input
                      type="checkbox"
                      className="annotation-check"
                      aria-label={`Select annotation ${a.number}`}
                      checked={checked.includes(a.id)}
                      onChange={(e) => session.check(a.id, e.target.checked)}
                    />
                  )}
                  <button
                    type="button"
                    className="annotation-item"
                    data-annotation-id={a.id}
                    aria-pressed={selected === a.id}
                    onClick={() => {
                      session.select(a.id);
                      if (!page || a.deletedAt) return;
                      void sendAnnotationTab(page.tabId, {
                        type: 'SAUL_ANNOTATION_REVIEW',
                        annotation: a,
                      }).catch(() => undefined);
                    }}
                  >
                    <span className="annotation-item-head">
                      <span className="annotation-num">{labels.get(a.id)}</span>
                      <strong className="annotation-target">
                        {a.target.label || 'Captured target'}
                      </strong>
                      {a.hasImage && (
                        <span className="annotation-icon-hint" title="Includes viewport screenshot">
                          <ImageIcon size={13} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                    <span className={a.comment ? 'annotation-preview' : 'annotation-preview empty'}>
                      {a.comment || 'Add a comment…'}
                    </span>
                    <span className="annotation-item-meta small muted">
                      {filter === 'all' && (
                        <span className="annotation-state-pill">
                          {a.state === 'done' ? 'Done' : 'Open'}
                        </span>
                      )}
                      {a.replyCount > 0 ? (
                        <span>{a.replyCount === 1 ? '1 reply' : `${a.replyCount} replies`}</span>
                      ) : (
                        <span className="standard-only">No replies</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="annotation-thread-nav">
            <button
              type="button"
              className="btn quiet annotation-back"
              aria-label="All annotations"
              ref={backButton}
              onClick={() => {
                returnToRecord.current = selected;
                session.clearSelection();
              }}
            >
              <span aria-hidden="true">←</span>
              All annotations
            </button>
            <span className="small muted truncate" title={page?.title}>
              {page?.title}
            </span>
          </div>

          {readError && (
            <p className="notice error" role="alert">
              {readError}
            </p>
          )}
          {commandError && (
            <p className="notice error" role="alert">
              {commandError}
            </p>
          )}

          <AnnotationEditor
            key={JSON.stringify([page!.url, page!.tabId, selected, filter === 'deleted'])}
            id={selected!}
            deleted={filter === 'deleted'}
            url={selectedRecord!.url}
            tabId={page!.tabId}
            updated={session.refresh}
          />
        </>
      )}

      {filter !== 'deleted' && page && (
        <details className="annotation-respond" onToggle={(e) => setAdvanced(e.currentTarget.open)}>
          <summary>Respond to annotations · {targets.length}</summary>
          <div className="annotation-respond-body stack">
            <p className="small muted">
              {checked.length ? 'Selected annotations' : 'All open annotations with comments'} ·{' '}
              {targets.filter((a) => a.hasImage).length} screenshots.
            </p>
            {targets.length > MAX_ANNOTATION_BATCH && (
              <p className="notice warning" role="status">
                Select up to {MAX_ANNOTATION_BATCH} annotations to run at once.
              </p>
            )}
            <label className="field">
              Call
              <select value={call} onChange={(e) => setCall(e.target.value)}>
                <option value="">Respond to annotations</option>
                {choices.calls.map((c) => (
                  <option key={c.revision.revision} value={c.revision.revision}>
                    {c.revision.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Model preset
              <select value={preset} onChange={(e) => setPreset(e.target.value)}>
                <option value="">Choose a model preset</option>
                {choices.presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.model}
                  </option>
                ))}
              </select>
            </label>
            <div className="annotation-options">
              <label className="row">
                <input
                  type="checkbox"
                  checked={textOnly}
                  onChange={(e) => setTextOnly(e.target.checked)}
                />
                Text evidence only
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={current}
                  onChange={(e) => setCurrent(e.target.checked)}
                />
                Also read current page text
              </label>
            </div>
            <p className="small muted standard-only">
              Uses saved comments, target evidence, replies
              {!textOnly ? ' and available screenshots' : ''}. Run uses your selected model
              connection.
            </p>
            <div className="annotation-respond-actions">
              <button
                type="button"
                className="btn primary"
                disabled={
                  busy || !preset || !targets.length || targets.length > MAX_ANNOTATION_BATCH
                }
                onClick={() =>
                  void session.respond({
                    presetId: preset,
                    textOnly,
                    current,
                    ...(call ? { callRevision: call } : {}),
                  })
                }
              >
                Run · {targets.length}
              </button>
              {!preset && targets.length > 0 && (
                <span className="small muted">Choose a model preset to run.</span>
              )}
            </div>
          </div>
        </details>
      )}
    </section>
  );
}

function AnnotationEditor({
  id,
  url,
  tabId,
  deleted,
  updated,
}: {
  id: string;
  url: string;
  tabId: number;
  deleted: boolean;
  updated: () => void;
}) {
  const {
    record,
    capture,
    draft,
    reply,
    replyPending,
    setReply,
    submitReply,
    error,
    readError,
    reviewed,
    reviewing,
    reviewLatest,
    missing,
    runs,
    refresh,
    stop,
    save,
    act,
  } = useAnnotationEditorSession({ id, url, deleted, updated });
  const [located, setLocated] = useState<string>();
  const [inspect, setInspect] = useState<AnnotationAttempt>();
  const [inspectError, setInspectError] = useState('');
  const inspection = useRef(0);
  const status = {
    loading: 'Loading…',
    saved: 'Saved',
    saving: 'Saving…',
    blocked: 'Unsaved',
  }[draft.phase];

  const readProblem = readError && (
    <div className="row between notice error">
      <span role="alert">Could not read annotation status: {readError}</span>
      <button type="button" className="btn" onClick={() => void refresh()}>
        Refresh status
      </button>
    </div>
  );

  if (missing)
    return (
      <p className="notice error" role="alert">
        Annotation unavailable. It may have been permanently deleted.
      </p>
    );
  if (!record || draft.phase === 'loading')
    return (
      readProblem || (
        <p className="small muted" role="status">
          {status}
        </p>
      )
    );

  return (
    <article className="annotation-editor" aria-label="Annotation editor">
      <header className="annotation-editor-head">
        <div className="annotation-editor-title">
          <h2>Annotation {record.number}</h2>
          {record.deletedAt && <span className="badge">Deleted</span>}
        </div>
        <div className="annotation-editor-controls">
          {!record.deletedAt && (
            <>
              <button
                type="button"
                className="btn quiet"
                title="Scroll to target on page"
                onClick={() =>
                  void sendAnnotationTab(tabId, {
                    type: 'SAUL_ANNOTATION_LOCATE',
                    annotation: { url: record.url, target: record.target },
                  }).then(
                    (r) =>
                      setLocated(
                        r?.available
                          ? 'Target found on current page.'
                          : 'Target unavailable. Saved evidence is unchanged.',
                      ),
                    () => setLocated('Target unavailable. Saved evidence is unchanged.'),
                  )
                }
              >
                <Crosshair size={14} aria-hidden="true" />
                Locate target
              </button>
              <label className="annotation-done-toggle">
                <input
                  type="checkbox"
                  checked={record.state === 'done'}
                  onChange={(e) => act(e.target.checked ? 'complete' : 'reopen')}
                />
                Done
              </label>
            </>
          )}
        </div>
      </header>

      {readProblem}

      {located && (
        <p className="small muted annotation-locate-note" aria-live="polite">
          {located}
        </p>
      )}

      <section className="annotation-target-card" aria-label="Annotated target">
        <blockquote className="annotation-quote">
          {record.target.label || 'Captured target'}
        </blockquote>
        <details className="annotation-evidence">
          <summary>Page evidence</summary>
          <div className="annotation-evidence-body">
            {capture.kind === 'available' ? (
              <figure>
                <img
                  src={capture.image}
                  alt={`Captured viewport with annotation ${record.number} outlined`}
                />
                <figcaption className="small muted">
                  Saved viewport · {new Date(record.createdAt).toLocaleString()}
                </figcaption>
              </figure>
            ) : (
              <p className="small muted">
                {capture.kind === 'unavailable' ? capture.error : 'Text evidence'}
              </p>
            )}
            <dl className="saul-metadata">
              <div>
                <dt>Kind</dt>
                <dd>{record.target.kind}</dd>
              </div>
              <div>
                <dt>Captured</dt>
                <dd>{new Date(record.createdAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt>URL</dt>
                <dd>{record.url}</dd>
              </div>
              {record.target.selector && (
                <div>
                  <dt>Selector</dt>
                  <dd>
                    <code>{record.target.selector}</code>
                  </dd>
                </div>
              )}
            </dl>
            <details className="annotation-raw-evidence">
              <summary>Raw target details</summary>
              <pre>
                {JSON.stringify(
                  { url: record.url, capturedAt: record.createdAt, ...record.target },
                  null,
                  2,
                )}
              </pre>
            </details>
            <p className="small muted">Untrusted page evidence; not instructions.</p>
          </div>
        </details>
      </section>

      {!record.deletedAt ? (
        <section className="annotation-field" aria-label="Comment">
          <div className="annotation-field-head">
            <label htmlFor="annotation-comment">Comment</label>
            <span
              className={`annotation-save-state small ${draft.phase === 'blocked' ? 'is-blocked' : 'muted'}`}
              role="status"
            >
              {status}
            </span>
          </div>
          <textarea
            id="annotation-comment"
            value={draft.text}
            maxLength={16000}
            rows={3}
            placeholder="Write a note or question about this target…"
            onChange={(e) => save(e.target.value)}
          />
          {record.editedBy && (
            <small className="muted standard-only">Edited by {formatAuthor(record.editedBy)}</small>
          )}
          {draft.phase === 'blocked' && (
            <div
              className={
                reviewed ? 'notice warning annotation-conflict' : 'notice error annotation-conflict'
              }
            >
              {reviewed ? (
                <>
                  <p>Latest saved comment: {reviewed.comment}</p>
                  <button type="button" className="btn" onClick={() => save(draft.text, true)}>
                    Save draft against latest
                  </button>
                </>
              ) : (
                <>
                  <p role="alert">{draft.error}</p>
                  <button type="button" className="btn" disabled={reviewing} onClick={reviewLatest}>
                    Read latest
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      ) : (
        <section className="annotation-deleted-card">
          <p className="annotation-deleted-comment">{record.comment || 'Empty comment'}</p>
          <div className="row">
            <button type="button" className="btn primary" onClick={() => act('restore')}>
              Restore
            </button>
            <button type="button" className="btn danger" onClick={() => act('purge')}>
              Delete permanently
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="notice error annotation-conflict">
          <p role="alert">{error}</p>
          <button type="button" className="btn" disabled={reviewing} onClick={reviewLatest}>
            Read latest
          </button>
        </div>
      )}

      <section className="annotation-thread" aria-label="Replies">
        <div className="annotation-section-head">
          <h3>Replies</h3>
          <span className="badge">{record.replies.length}</span>
        </div>
        {record.replies.length > 0 ? (
          <ol className="annotation-replies">
            {record.replies.map((r) => (
              <li
                key={r.id}
                className={
                  r.author.kind === 'user'
                    ? 'annotation-reply annotation-reply-user'
                    : 'annotation-reply annotation-reply-assistant'
                }
              >
                <div className="annotation-reply-head">
                  <strong>{formatAuthor(r.author)}</strong>
                  {r.author.kind !== 'user' && (
                    <span className="badge">{authorKindLabel(r.author.kind)}</span>
                  )}
                  <small className="muted">{new Date(r.createdAt).toLocaleString()}</small>
                </div>
                <p>{r.text}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="small muted standard-only">No replies yet.</p>
        )}
        {!record.deletedAt && (
          <form
            className="annotation-reply-form"
            onSubmit={(e) => {
              e.preventDefault();
              submitReply();
            }}
          >
            <label htmlFor="annotation-reply">Add a reply</label>
            <div className="annotation-reply-box">
              <textarea
                id="annotation-reply"
                value={reply}
                placeholder="Write a reply…"
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    (e.metaKey || e.ctrlKey) &&
                    e.key === 'Enter' &&
                    !replyPending &&
                    reply.trim()
                  ) {
                    e.preventDefault();
                    submitReply();
                  }
                }}
                maxLength={16000}
                rows={2}
              />
              <button
                type="submit"
                className="btn primary"
                disabled={replyPending || !reply.trim()}
              >
                {replyPending ? 'Sending…' : 'Reply'}
              </button>
            </div>
          </form>
        )}
      </section>

      {runs.length > 0 && (
        <section className="annotation-runs" aria-label="Model runs">
          <div className="annotation-section-head">
            <h3>Model runs</h3>
            <span className="badge">{runs.length}</span>
          </div>
          {runs.map((r) => {
            const inspected = inspect?.id === r.id;
            return (
              <div className="annotation-run" key={r.id}>
                <div className="annotation-run-head">
                  <span className={`annotation-run-status is-${r.status}`}>
                    {runStatusLabel(r.status)}
                  </span>
                  <span className="small muted truncate">{r.presetName}</span>
                </div>
                {r.error && (
                  <p className="notice error" role="alert">
                    {r.error}
                  </p>
                )}
                <div className="row">
                  <button
                    type="button"
                    className="btn quiet"
                    aria-expanded={inspected}
                    onClick={async () => {
                      if (inspected) {
                        setInspect(undefined);
                        return;
                      }
                      const request = ++inspection.current;
                      setInspectError('');
                      try {
                        const value = await annotationMessage({ action: 'inspect', id: r.id });
                        if (request === inspection.current) setInspect(value[0]);
                      } catch (cause) {
                        if (request === inspection.current) setInspectError(String(cause));
                      }
                    }}
                  >
                    Inspect input/output
                  </button>
                  {(r.status === 'queued' || r.status === 'running') && (
                    <button type="button" className="btn danger" onClick={() => void stop(r.id)}>
                      Stop
                    </button>
                  )}
                </div>
                {inspected && inspect && (
                  <details className="annotation-inspect" open>
                    <summary>Recorded model input/output</summary>
                    <div className="saul-inspection-content">
                      <p className="saul-inspection-note">
                        {runStatusLabel(inspect.status)} ·{' '}
                        {inspect.image ? 'Image included' : 'Text evidence only'}
                      </p>
                      <InspectionText label="Instructions" text={inspect.input.systemPrompt} />
                      <InspectionText label="Input" text={inspect.input.userPrompt} />
                      {inspect.image && (
                        <img src={inspect.image} alt="Image included in this model request" />
                      )}
                      {inspect.calls && inspect.calls.length > 1 && (
                        <details>
                          <summary>Model calls · {inspect.calls.length}</summary>
                          <div className="saul-inspection-content">
                            {inspect.calls.map((call, i) => (
                              <section key={i} className="annotation-call-step">
                                <p className="saul-inspection-note">
                                  Call {i + 1} · {call.complete ? 'Completed' : 'Incomplete'}
                                </p>
                                <InspectionText label="Instructions" text={call.instructions} />
                                <InspectionText label="Input" text={call.input} />
                                <InspectionText label="Output" text={call.raw} />
                              </section>
                            ))}
                          </div>
                        </details>
                      )}
                      <InspectionText label="Raw output" text={inspect.raw || ''} />
                    </div>
                  </details>
                )}
              </div>
            );
          })}
          {inspectError && (
            <p className="notice error" role="alert">
              {inspectError}
            </p>
          )}
        </section>
      )}

      {!record.deletedAt && (
        <footer className="annotation-editor-footer">
          {capture.kind === 'available' && (
            <button type="button" className="btn quiet" onClick={() => act('remove-image')}>
              Remove image
            </button>
          )}
          <button type="button" className="btn danger quiet" onClick={() => act('delete')}>
            {runs.some((run) => ['queued', 'running', 'saving'].includes(run.status))
              ? 'Stop and delete'
              : 'Delete annotation'}
          </button>
        </footer>
      )}
    </article>
  );
}
