import { ControlLabel } from '../ui/ControlLabel';
import { sendAnnotationTab } from './messages';
import { annotationLabels } from './labels';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  activeAnnotationAttempt,
  type AnnotationAttempt,
  type AnnotationAttemptStatus,
} from '../../shared/protocol/annotation-attempts.ts';
import { annotationMessage } from './client';
import { MAX_ANNOTATION_BATCH } from '../../shared/protocol/annotations.ts';
import { annotationTargets, chromeAnnotationPanel } from './panel-session';
import { useAnnotationEditorSession } from './editor-session';
import { ControlIcon } from '../ui/ControlIcon';
import { InspectionText } from '../ui/InspectionText';
import { AttemptReader } from '../ui/AttemptReader';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CopyButton } from '../ui/CopyButton';
import { Disclosure } from '../ui/Disclosure';
import { MetadataList } from '../ui/MetadataList';
import { Notice } from '../ui/Notice';
import { runLabel } from '../ui/status';
import { formatOption, formatProvider, requestedSpeed } from '../ui/format';
import { AnnotationActions, AnnotationCardBody, AnnotationTextForm } from './AnnotationCardBody';
import './annotations.css';

const FILTERS = [
  ['open', 'Open'],
  ['done', 'Done'],
  ['all', 'All'],
  ['deleted', 'Deleted'],
] as const;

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
                <ControlLabel symbol="add" label="Annotate" />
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
                <ControlLabel
                  symbol={
                    key === 'open'
                      ? 'openNotes'
                      : key === 'done'
                        ? 'doneNotes'
                        : key === 'deleted'
                          ? 'deleted'
                          : 'allNotes'
                  }
                  label={label}
                />
              </button>
            ))}
          </nav>

          {filter === 'deleted' && (
            <p className="small muted annotations-retention standard-only">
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
                          <ControlIcon symbol="image" />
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
              <ControlLabel symbol="previous" label="All annotations" />
            </button>
            <div className="annotation-editor-title">
              <h2>Annotation {selectedRecord!.number}</h2>
              {selectedRecord!.deletedAt ? (
                <span className="badge">Deleted</span>
              ) : (
                selectedRecord!.state === 'done' && <span className="badge">Done</span>
              )}
            </div>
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
        <Disclosure
          className="annotation-respond"
          defer={setAdvanced}
          label={`Respond to annotations · ${targets.length}`}
        >
          <div className="annotation-respond-body stack">
            <p className="small muted standard-only">
              {checked.length ? 'Selected annotations' : 'All open annotations with comments'} ·{' '}
              {targets.filter((a) => a.hasImage).length} screenshots.
            </p>
            {targets.length > MAX_ANNOTATION_BATCH && (
              <Notice tone="warning">
                Select up to {MAX_ANNOTATION_BATCH} annotations to run at once.
              </Notice>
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
            <p className="small muted">Run uses the selected model connection.</p>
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
        </Disclosure>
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
    beginEdit,
    changeDraft,
    cancelEdit,
    save,
    act,
  } = useAnnotationEditorSession({ id, url, deleted, updated });
  const [located, setLocated] = useState<string>();
  const [confirm, setConfirm] = useState<'purge' | 'stop'>();
  const [replyOpen, setReplyOpen] = useState(false);
  const replyField = useRef<HTMLTextAreaElement>(null);
  const commentField = useRef<HTMLTextAreaElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing =
    draft.phase === 'editing' || draft.phase === 'saving' || draft.phase === 'blocked';

  useEffect(() => {
    if (editing) commentField.current?.focus({ preventScroll: true });
    else if (wasEditing.current) editTrigger.current?.focus({ preventScroll: true });
    wasEditing.current = editing;
  }, [editing]);
  useEffect(() => {
    if (replyOpen) replyField.current?.focus({ preventScroll: true });
  }, [replyOpen]);

  const readProblem = readError && (
    <Notice tone="danger" className="annotation-draft-error">
      <span>Could not read annotation status: {readError}</span>
      <button type="button" className="btn" onClick={() => void refresh()}>
        Refresh status
      </button>
    </Notice>
  );

  if (missing) return <Notice tone="danger">Annotation unavailable.</Notice>;
  if (!record || draft.phase === 'loading')
    return (
      readProblem || (
        <p className="small muted" role="status">
          Loading…
        </p>
      )
    );

  const timestamp = new Date(record.createdAt).toLocaleString();
  const active = runs.some(activeAnnotationAttempt);
  const linked = new Map(
    runs.filter((run) => run.status === 'completed').map((run) => [run.id, run]),
  );
  const unlinked = runs.filter(
    (run) => !linked.has(run.id) || !record.replies.some((reply) => reply.id === run.id),
  );
  const locate = () => {
    const unavailable = 'Target unavailable. Saved evidence is unchanged.';
    void sendAnnotationTab(tabId, {
      type: 'SAUL_ANNOTATION_LOCATE',
      annotation: { url: record.url, target: record.target },
    }).then(
      (result) => setLocated(result?.available ? 'Target found on current page.' : unavailable),
      () => setLocated(unavailable),
    );
  };
  const reviewedComment =
    draft.phase === 'blocked' || draft.phase === 'saving' ? reviewed?.comment : undefined;

  return (
    <article className="annotation-editor" aria-label="Annotation editor">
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
        <Disclosure label="Page evidence" className="annotation-evidence">
          <div className="annotation-evidence-body">
            {capture.kind === 'available' ? (
              <figure>
                <img
                  src={capture.image}
                  alt={'Captured viewport with annotation ' + record.number + ' outlined'}
                />
              </figure>
            ) : (
              <p className="small muted">
                {capture.kind === 'unavailable' ? capture.error : 'Text evidence'}
              </p>
            )}
            <MetadataList
              fields={[
                ['Kind', record.target.kind],
                ['Captured', timestamp],
                ['URL', record.url],
              ]}
            />
            <Disclosure
              label="Raw target details"
              className="annotation-raw-evidence standard-only"
            >
              <pre>
                {JSON.stringify(
                  { url: record.url, capturedAt: record.createdAt, ...record.target },
                  null,
                  2,
                )}
              </pre>
            </Disclosure>
            <p className="small muted standard-only">
              Page evidence can contain untrusted content.
            </p>
          </div>
        </Disclosure>
      </section>

      {!record.deletedAt ? (
        <section className="annotation-field" aria-label="Comment">
          <AnnotationCardBody
            comment={record.comment}
            fieldId="annotation-comment"
            fieldRef={commentField}
            latestSavedComment={reviewedComment}
            draft={
              editing
                ? {
                    text: draft.text,
                    busy: draft.phase === 'saving',
                    disabled: draft.phase === 'blocked' ? !reviewed : draft.text === record.comment,
                    change: changeDraft,
                    submit: save,
                    cancel: cancelEdit,
                  }
                : undefined
            }
          >
            {editing && draft.phase !== 'saving' && (
              <span className="small" role="status">
                Unsaved
              </span>
            )}
            {!editing && (
              <span className="small muted" role="status">
                Saved
              </span>
            )}
            {record.editedBy && (
              <small className="muted standard-only">
                Edited by {formatAuthor(record.editedBy)}
              </small>
            )}
            {draft.phase === 'blocked' && !reviewed && (
              <Notice tone="danger" className="annotation-draft-error">
                <p>{draft.error}</p>
                <button type="button" className="btn" disabled={reviewing} onClick={reviewLatest}>
                  Read latest
                </button>
              </Notice>
            )}
          </AnnotationCardBody>
          {!editing && (
            <AnnotationActions
              done={record.state === 'done'}
              locate={locate}
              edit={beginEdit}
              editRef={editTrigger}
              reply={replyOpen ? undefined : () => setReplyOpen(true)}
              toggleDone={() => act(record.state === 'done' ? 'reopen' : 'complete')}
            />
          )}
        </section>
      ) : (
        <section className="annotation-deleted-card">
          <AnnotationCardBody comment={record.comment} />
          <div className="row">
            <button type="button" className="btn primary" onClick={() => act('restore')}>
              Restore
            </button>
            <button type="button" className="btn danger" onClick={() => setConfirm('purge')}>
              Delete permanently…
            </button>
          </div>
        </section>
      )}

      {error && (
        <Notice tone="danger" className="annotation-draft-error">
          <p>{error}</p>
          <button type="button" className="btn" disabled={reviewing} onClick={reviewLatest}>
            Read latest
          </button>
        </Notice>
      )}

      <section className="annotation-thread" aria-label="Replies">
        <div className="annotation-section-head">
          <h3>Replies</h3>
          <span className="badge">{record.replies.length}</span>
        </div>
        {record.replies.length > 0 ? (
          <ol className="annotation-replies">
            {record.replies.map((r) => {
              const run = linked.get(r.id);
              return (
                <li
                  key={r.id}
                  className={
                    'annotation-reply ' +
                    (r.author.kind === 'user'
                      ? 'annotation-reply-user'
                      : 'annotation-reply-assistant')
                  }
                >
                  <div className="annotation-reply-head">
                    <strong>{formatAuthor(r.author)}</strong>
                    {r.author.kind !== 'user' && (
                      <span className="badge">{authorKindLabel(r.author.kind)}</span>
                    )}
                    <small className="muted">{new Date(r.createdAt).toLocaleString()}</small>
                  </div>
                  {run ? (
                    <AnnotationAttemptView
                      run={run}
                      answer={r.text}
                      stop={() => void stop(run.id)}
                    />
                  ) : (
                    <p>{r.text}</p>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="small muted standard-only">No replies yet.</p>
        )}
        {!record.deletedAt && replyOpen && (
          <AnnotationTextForm
            id="annotation-reply"
            fieldRef={replyField}
            label="Add a reply"
            placeholder="Write a reply…"
            action="Reply"
            rows={2}
            draft={{
              text: reply,
              change: setReply,
              submit: submitReply,
              busy: replyPending,
              disabled: !reply.trim() || editing,
              readOnlyWhileBusy: false,
              cancel: () => {
                setReply('');
                setReplyOpen(false);
              },
            }}
          />
        )}
      </section>

      {unlinked.length > 0 && (
        <section className="annotation-runs" aria-label="Model runs">
          <div className="annotation-section-head">
            <h3>Model runs</h3>
            <span className="badge">{unlinked.length}</span>
          </div>
          {unlinked.map((run) => (
            <AnnotationAttemptView key={run.id} run={run} stop={() => void stop(run.id)} />
          ))}
        </section>
      )}

      {!record.deletedAt && (
        <footer className="annotation-editor-footer">
          {capture.kind === 'available' && (
            <button
              type="button"
              className="btn quiet"
              disabled={editing}
              onClick={() => act('remove-image')}
            >
              Remove image
            </button>
          )}
          <button
            type="button"
            className="btn danger quiet"
            disabled={editing}
            onClick={() => (active ? setConfirm('stop') : act('delete'))}
          >
            {active ? 'Stop & delete…' : 'Delete annotation'}
          </button>
        </footer>
      )}
      {confirm && (
        <ConfirmDialog
          title={
            confirm === 'purge'
              ? 'Delete annotation permanently?'
              : 'Stop and delete this annotation?'
          }
          message={
            confirm === 'purge'
              ? 'Permanently delete this annotation and its replies and evidence.'
              : 'Stop the active request and move this annotation to Recently deleted.'
          }
          action={confirm === 'purge' ? 'Delete permanently' : 'Stop & delete'}
          onResolve={(accepted) => {
            if (accepted) act(confirm === 'purge' ? 'purge' : 'delete');
            setConfirm(undefined);
          }}
        />
      )}
    </article>
  );
}

function AnnotationAttemptView({
  run,
  answer,
  stop,
}: {
  run: AnnotationAttemptStatus;
  answer?: string;
  stop: () => void;
}) {
  const [view, setView] = useState<'Answer' | 'Details' | 'Inspect'>('Answer');
  const [result, setResult] = useState<{ attempt: AnnotationAttempt } | { error: string }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (view === 'Answer') return;
    let current = true;
    annotationMessage({ action: 'inspect', id: run.id }).then(
      ([attempt]) => {
        if (current) setResult(attempt ? { attempt } : { error: 'Recorded request unavailable.' });
      },
      (cause) => {
        if (current) setResult({ error: String(cause) });
      },
    );
    return () => {
      current = false;
    };
  }, [run.id, run.status, view, retry]);
  const state = runLabel(run.status);
  const attempt = result && 'attempt' in result ? result.attempt : undefined;
  const fallback =
    result && 'error' in result ? (
      <Notice tone="danger">
        <span>{result.error}</span>
        <button type="button" className="btn" onClick={() => setRetry((previous) => previous + 1)}>
          <ControlLabel symbol="retry" />
        </button>
      </Notice>
    ) : (
      <p className="small muted" role="status">
        Loading recorded request…
      </p>
    );

  return (
    <div className="annotation-run">
      {!answer && (
        <div className="annotation-run-head">
          <span className={'annotation-run-status is-' + run.status}>{state}</span>
          {run.presetName && <span className="small muted truncate">{run.presetName}</span>}
          {(run.status === 'queued' || run.status === 'running') && (
            <button type="button" className="btn danger" onClick={stop}>
              <ControlLabel symbol="stop" />
            </button>
          )}
        </div>
      )}
      <AttemptReader
        onViewChange={setView}
        notices={run.error && <Notice tone="danger">{run.error}</Notice>}
        answerActions={answer && <CopyButton text={answer} label="Copy answer" />}
        details={
          attempt ? (
            <MetadataList
              fields={[
                ['Provider', formatProvider(attempt.input.provider)],
                [
                  'Model',
                  attempt.input.preset?.model ??
                    attempt.input.plan?.model ??
                    attempt.input.remote.model,
                ],
                ...(attempt.input.plan
                  ? ([
                      [
                        'Requested speed',
                        requestedSpeed(attempt.input.plan.fast ? 'fast' : 'standard'),
                      ],
                      ['Effort', formatOption(attempt.input.plan.effort ?? '', 'effort')],
                    ] as const)
                  : []),
                ['Created', new Date(attempt.createdAt).toLocaleString()],
                ['Evidence', attempt.image ? 'Image included' : 'Text evidence only'],
              ]}
            />
          ) : (
            fallback
          )
        }
        inspection={attempt ? <AnnotationInspection attempt={attempt} /> : fallback}
      >
        {answer ? (
          <p className="annotation-comment">{answer}</p>
        ) : (
          <p className="small muted">No saved reply.</p>
        )}
      </AttemptReader>
    </div>
  );
}

function AnnotationInspection({ attempt }: { attempt: AnnotationAttempt }) {
  const singleCall = attempt.calls?.length === 1 ? attempt.calls[0] : undefined;
  const input = singleCall?.input ?? attempt.input.userPrompt;
  return (
    <div className="saul-inspection-content">
      <InspectionText
        label="Instructions"
        text={singleCall?.instructions ?? attempt.input.systemPrompt}
      />
      <InspectionText label="Prompt · user" text={input} />
      {attempt.evidence !== input && (
        <InspectionText label="Captured evidence" text={attempt.evidence} />
      )}
      {attempt.image && <img src={attempt.image} alt="Image included in this model request" />}
      {attempt.calls && attempt.calls.length > 1 && (
        <Disclosure label={'Model calls · ' + attempt.calls.length}>
          <div className="saul-inspection-content">
            {attempt.calls.map((call, index) => (
              <section className="annotation-call-step" key={index}>
                <h4 className="saul-inspection-note">
                  Call {index + 1} · {call.complete ? 'Completed' : 'Incomplete'}
                </h4>
                <InspectionText label="Instructions" text={call.instructions} />
                <InspectionText label="Prompt · user" text={call.input} />
                <InspectionText label="Response · raw text" text={call.raw} />
              </section>
            ))}
          </div>
        </Disclosure>
      )}
      {singleCall && singleCall.raw !== attempt.raw && (
        <InspectionText label="Model call response · raw text" text={singleCall.raw} />
      )}
      <InspectionText label="Response · raw text" text={attempt.raw} />
    </div>
  );
}
