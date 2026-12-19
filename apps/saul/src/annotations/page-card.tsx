import { fitOverlay, overlaySpacing, viewportSize } from '../../browser/viewport.ts';
import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import { annotationMessage } from './client';
import { annotationMutationSession } from './mutation-session';
import {
  annotationPreviewLimit,
  type Annotation,
  type AnnotationCapture,
  type AnnotationChange,
} from '../../shared/protocol/annotations.ts';
import tokens from '../../assets/design-tokens.css?inline';
import primitives from '../../assets/primitives.css?inline';
import styles from './annotations.css?inline';
import { ControlIcon } from '../ui/ControlIcon';
import { Disclosure } from '../ui/Disclosure';
import { Notice } from '../ui/Notice';
import { AnnotationActions, AnnotationCardBody, AnnotationTextForm } from './AnnotationCardBody';

type Card = {
  capture: AnnotationCapture;
  existing?: boolean;
  editOnOpen?: boolean;
  saved?: () => void;
  rect: () => DOMRect | undefined;
  locate: () => void;
};
type Draft = { id: string; mode: 'edit' | 'reply'; text: string; revision?: number };
const drafts = new Map<string, Draft>();
const pendingChanges = new Map<string, AnnotationChange>();
function draftKey(card: Card) {
  const { url, target, id } = card.capture;
  return card.existing
    ? id
    : JSON.stringify([
        url,
        target.kind,
        target.selector,
        target.text,
        target.quoteContext,
        target.label,
      ]);
}
let current: { close: () => void; busy: () => boolean } | undefined;
export function dismissAnnotationCard() {
  current?.close();
}
export function openAnnotationCard(card: Card) {
  if (current?.busy()) return;
  dismissAnnotationCard();
  const draft = drafts.get(draftKey(card));
  if (draft && !card.existing) card.capture.id = draft.id;
  const host = document.createElement('saul-annotation-card');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = tokens + primitives + styles;
  const container = document.createElement('div');
  shadow.append(style, container);
  document.documentElement.append(host);
  const root = createRoot(container);
  let pending = false;
  const previous = document.activeElement;
  let disposed = false;
  const keyboardEvents = ['keydown', 'keypress', 'keyup'] as const;
  const handleKeyboard = (e: KeyboardEvent) => {
    if (e.target !== host || !shadow.activeElement) return;
    // Outside the closed shadow root the target looks like a non-editable host.
    // Stop page shortcuts before document capture while preserving native editing.
    e.stopImmediatePropagation();
    if (e.type === 'keydown' && e.key === 'Escape' && !e.isComposing && !pending) {
      e.preventDefault();
      close();
    }
  };
  const close = () => {
    if (disposed) return;
    disposed = true;
    removeEventListener('popstate', close);
    removeEventListener('hashchange', close);
    for (const type of keyboardEvents) window.removeEventListener(type, handleKeyboard, true);
    root.unmount();
    host.remove();
    current = undefined;
    if (previous instanceof HTMLElement && previous.isConnected)
      previous.focus({ preventScroll: true });
  };
  current = { close, busy: () => pending };
  addEventListener('popstate', close);
  addEventListener('hashchange', close);
  for (const type of keyboardEvents) window.addEventListener(type, handleKeyboard, true);
  root.render(
    <CommentCard
      card={card}
      close={close}
      pending={(value) => {
        pending = value;
      }}
    />,
  );
}

function CommentCard({
  card,
  close,
  pending,
}: {
  card: Card;
  close: () => void;
  pending: (value: boolean) => void;
}) {
  const { capture } = card;
  const [record, setRecord] = useState<Annotation>();
  const key = draftKey(card);
  const restored = drafts.get(key);
  const [mode, setMode] = useState<'read' | 'edit' | 'reply'>(
    restored?.mode ?? (card.existing && !card.editOnOpen ? 'read' : 'edit'),
  );
  const [text, setText] = useState(restored?.text ?? (card.editOnOpen ? capture.comment : ''));
  const [reviewed, showReviewed] = useState<Annotation>();
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState(
    pendingChanges.has(key) ? 'Save could not be confirmed. Read latest before saving again.' : '',
  );
  const [busy, setBusy] = useState(false);
  const [version, refresh] = useState(0);
  const [missing, setMissing] = useState(false);
  const frame = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const locked = useRef(false);
  const invalidDraft =
    (mode === 'reply' || !card.existing ? !text.trim() : text === record?.comment && !reviewed) ||
    (card.existing && (!!error || !record));
  const [session] = useState(() => {
    const session = annotationMutationSession<Annotation>({
      id: capture.id,
      pending: pendingChanges.get(key),
      onPending: (change) => {
        if (change) pendingChanges.set(key, change);
        else pendingChanges.delete(key);
      },
      read: async () =>
        (await annotationMessage({ action: 'card-read', url: capture.url, id: capture.id })).record,
      write: (change) => annotationMessage({ action: 'card-change', url: capture.url, change }),
      publish: setRecord,
      invalidate: () => refresh((value) => value + 1),
    });
    session.setBase(restored?.revision);
    return session;
  });
  useEffect(() => {
    if (!card.existing && !version) return;
    let active = true;
    void annotationMessage({ action: 'card-read', url: capture.url, id: capture.id }).then(
      ({ record }) => {
        if (active && record) session.accept(record);
      },
      (e) => {
        if (active && !session.current()) setError(String(e));
      },
    );
    return () => {
      active = false;
    };
  }, [card, capture, session, version]);
  useEffect(() => {
    const position = () => {
      const el = frame.current;
      if (!el) return;
      const r = card.rect();
      setMissing(!r);
      const { gap } = overlaySpacing(el);
      const { width, height } = viewportSize();
      const below = r ? r.bottom + gap : gap;
      const above = r && below + el.offsetHeight > height - gap && r.top > height - r.bottom;
      const point = fitOverlay(
        el,
        {
          x: r?.left ?? width - el.offsetWidth - gap,
          y: r && above ? r.top - el.offsetHeight - gap : below,
        },
        gap,
      );
      el.style.left = `${point.x}px`;
      el.style.top = `${point.y}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    if (frame.current) observer.observe(frame.current);
    const layout = new MutationObserver(position);
    layout.observe(document.body, { childList: true, subtree: true, characterData: true });
    addEventListener('scroll', position, true);
    addEventListener('resize', position);
    return () => {
      layout.disconnect();
      observer.disconnect();
      removeEventListener('scroll', position, true);
      removeEventListener('resize', position);
    };
  }, [card]);
  useEffect(() => {
    (field.current ?? frame.current)?.focus({ preventScroll: true });
  }, [mode]);
  async function submit(action: AnnotationChange['action']) {
    if (locked.current) return;
    locked.current = true;
    pending(true);
    setBusy(true);
    setError('');
    setReceipt('');
    try {
      if (!card.existing && !record) {
        const result = await annotationMessage({
          action: 'capture',
          capture: { ...capture, comment: text },
        });
        if (!result.records?.length) throw new Error('Could not confirm the saved comment.');
        const saved = result.records[0]!;
        const savedText =
          text.length > annotationPreviewLimit
            ? (await annotationMessage({ action: 'card-read', url: capture.url, id: saved.id }))
                .record?.comment
            : saved.comment;
        if (savedText !== text)
          throw new Error(
            'This annotation was already saved. Open it from the page index to review the saved comment.',
          );
        drafts.delete(key);
        close();
        card.saved?.();
        return;
      }
      if (!record) throw new Error('Read the annotation again.');
      await session.change(action, action === 'edit' || action === 'append' ? text : undefined);
      drafts.delete(key);
      session.setBase(undefined);
      setReceipt(
        action === 'append'
          ? 'Reply added'
          : action === 'complete'
            ? 'Marked done'
            : action === 'reopen'
              ? 'Reopened'
              : 'Comment saved',
      );
      setText('');
      setMode('read');
      showReviewed(undefined);
    } catch (e) {
      showReviewed(undefined);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      locked.current = false;
      pending(false);
      setBusy(false);
    }
  }
  async function reviewLatest() {
    if (locked.current) return;
    locked.current = true;
    pending(true);
    setBusy(true);
    try {
      const { record: saved, confirmed } = await session.review();
      if (!saved) throw new Error('Annotation unavailable.');
      if (!session.accept(saved)) throw new Error('Annotation changed. Read latest again.');
      session.setBase(saved.revision);
      if (confirmed && (mode === 'read' || confirmed.text === text)) {
        session.setBase(undefined);
        drafts.delete(key);
        setText('');
        setMode('read');
        setReceipt('Change saved');
        showReviewed(undefined);
      } else {
        showReviewed(saved);
        const draft = drafts.get(key);
        if (draft) drafts.set(key, { ...draft, revision: saved.revision });
      }
      setError('');
    } catch (cause) {
      setError(String(cause));
    } finally {
      locked.current = false;
      pending(false);
      setBusy(false);
    }
  }
  function changeText(value: string) {
    if (mode === 'read') return;
    setText(value);
    if (session.base() === undefined) session.setBase(record?.revision);
    drafts.set(key, { id: capture.id, text: value, mode, revision: session.base() });
  }
  function cancel() {
    drafts.delete(key);
    session.setBase(undefined);
    showReviewed(undefined);
    if (!pendingChanges.has(key)) setError('');
    if (!record) close();
    else {
      setText('');
      setMode('read');
    }
  }
  const controls = {
    text,
    change: changeText,
    submit: () => void submit(mode === 'reply' ? 'append' : 'edit'),
    busy,
    disabled: invalidDraft,
    cancel,
  };
  return (
    <section
      className="annotation-page-card"
      role="dialog"
      aria-label="Annotation"
      ref={frame}
      tabIndex={-1}
    >
      <header className="card-header">
        <div className="card-title">
          <strong>
            {record
              ? 'Annotation ' + record.number
              : card.existing
                ? 'Annotation'
                : 'New annotation'}
          </strong>
          {record?.state === 'done' && <span className="badge">Done</span>}
        </div>
        <button
          type="button"
          className="btn icon quiet"
          disabled={busy}
          onClick={close}
          aria-label="Close annotation"
          title="Close"
        >
          <ControlIcon symbol="close" />
        </button>
      </header>
      <div className="card-body">
        <blockquote>{capture.target.label}</blockquote>
        {receipt && <Notice>{receipt}</Notice>}
        {missing && <small className="card-note">Target unavailable on this page.</small>}
        {record?.imageError && <small className="card-note">{record.imageError}</small>}
        {mode === 'edit' && (
          <AnnotationCardBody
            comment={record?.comment ?? ''}
            draft={controls}
            action={card.existing ? 'Save' : 'Save comment'}
            latestSavedComment={reviewed?.comment}
            fieldRef={field}
          />
        )}
        {mode === 'reply' && (
          <AnnotationTextForm
            draft={controls}
            label="Reply"
            placeholder="Write a reply…"
            action="Reply"
            fieldRef={field}
          />
        )}
        {mode === 'read' && record && (
          <>
            <AnnotationCardBody comment={record.comment} />
            {!!record.replies.length && (
              <Disclosure label={`Replies · ${record.replies.length}`} className="card-replies">
                <div className="card-reply-list">
                  {record.replies.map((r) => (
                    <div className="card-reply" key={r.id}>
                      <div className="card-reply-head">
                        <strong>{r.author.name}</strong>
                        <small>{new Date(r.createdAt).toLocaleString()}</small>
                      </div>
                      <p>{r.text}</p>
                    </div>
                  ))}
                </div>
              </Disclosure>
            )}
          </>
        )}
        {error && (
          <Notice tone="danger" className="annotation-draft-error">
            <p>{error}</p>
            {card.existing && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void reviewLatest()}
              >
                Read latest
              </button>
            )}
          </Notice>
        )}
      </div>
      {mode === 'read' && record && (
        <footer className="card-read-footer">
          <AnnotationActions
            done={record.state === 'done'}
            busy={busy || !!error}
            locate={missing ? undefined : card.locate}
            edit={() => {
              setReceipt('');
              setText(record.comment);
              session.setBase(record.revision);
              setMode('edit');
            }}
            reply={() => {
              setReceipt('');
              setText('');
              session.setBase(record.revision);
              setMode('reply');
            }}
            toggleDone={() => void submit(record.state === 'open' ? 'complete' : 'reopen')}
          />
        </footer>
      )}
    </section>
  );
}
