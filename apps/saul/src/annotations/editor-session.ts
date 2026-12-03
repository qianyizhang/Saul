import { useCallback, useEffect, useRef, useState } from 'react';
import {
  activeAnnotationAttempt,
  type AnnotationAttemptStatus,
  type AnnotationEditorCapture,
  type AnnotationEditorRecord,
  type AnnotationEditorStatus,
  type AnnotationStatusKey,
} from '../../shared/protocol/annotation-attempts.ts';
import { annotationMessage, annotations } from './client';
import { annotationMutationSession } from './mutation-session';
import { annotationDraftKey, annotationVersionKey } from './routing';
import type { AnnotationChange } from '../../shared/protocol/annotations.ts';
import { createStatusObserver, type StatusObserver } from '../observation/status-observer';

type CommentDraft =
  | { phase: 'loading' | 'saved' | 'editing' | 'saving'; text: string }
  | { phase: 'blocked'; text: string; error: string };

type StoredDraft = { text: string; revision?: number; token?: string };
function storedDraft(value: unknown): StoredDraft | undefined {
  if (!value || typeof value !== 'object' || !('text' in value) || typeof value.text !== 'string')
    return;
  const revision = 'revision' in value ? value.revision : undefined;
  return {
    text: value.text,
    ...('token' in value && typeof value.token === 'string' ? { token: value.token } : {}),
    ...(typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0
      ? { revision }
      : {}),
  };
}
type EditorRead = { status: AnnotationEditorStatus; recovered?: StoredDraft };
export function useAnnotationEditorSession({
  id,
  url,
  deleted = false,
  updated,
}: {
  id: string;
  url: string;
  deleted?: boolean;
  updated: () => void;
}) {
  const [record, setRecord] = useState<AnnotationEditorRecord>(),
    [capture, setCapture] = useState<AnnotationEditorCapture>({ kind: 'none' }),
    [draft, showDraft] = useState<CommentDraft>({ phase: 'loading', text: '' }),
    [reply, showReply] = useState(''),
    [replyPending, setReplyPending] = useState(false),
    [error, setError] = useState(''),
    [readError, setReadError] = useState(''),
    [missing, setMissing] = useState(false),
    [runs, setRuns] = useState<AnnotationAttemptStatus[]>([]),
    [reviewed, showReviewed] = useState<AnnotationEditorRecord>(),
    [reviewing, setReviewing] = useState(false);
  const currentDraft = useRef(draft);
  const replyDraft = useRef({ text: '' });
  const submittingReply = useRef(false);
  const latestDraftToken = useRef<string>(undefined);
  const persistedDraft = useRef<Promise<void>>(Promise.resolve());
  const statusObserver = useRef<StatusObserver<EditorRead> | null>(null);
  const mounted = useRef(false);
  const visibility = deleted ? 'masked' : undefined;
  const [session] = useState(() =>
    annotationMutationSession<AnnotationEditorRecord>({
      id,
      read: async () => {
        const status = await annotationMessage({ action: 'status', url, id, visibility });
        if (status.kind === 'missing') return undefined;
        return (await annotations(url, { action: 'read', id, image: false, visibility })).record;
      },
      write: (change) => annotations(url, { action: 'change', changes: [change] }),
      publish: setRecord,
      invalidate: () => void statusObserver.current?.invalidate(),
    }),
  );
  const draftKey = annotationDraftKey(id);
  const publishDraft = useCallback((next: CommentDraft) => {
    currentDraft.current = next;
    if (mounted.current) showDraft(next);
  }, []);
  useEffect(() => {
    mounted.current = true;
    let known: AnnotationStatusKey | undefined;
    const observer = createStatusObserver<EditorRead>({
      read: async () => {
        const recovered =
          !deleted && currentDraft.current.phase === 'loading'
            ? storedDraft((await chrome.storage.local.get(draftKey))[draftKey])
            : undefined;
        return {
          status: await annotationMessage({ action: 'status', url, id, known, visibility }),
          recovered,
        };
      },
      shouldPoll: ({ status }) =>
        status.kind === 'found' && status.attempts.some(activeAnnotationAttempt),
      onSnapshot: ({ value, error }) => {
        setReadError(error ?? '');
        if (!value || error) return;
        const { status, recovered } = value;
        if (status.kind === 'missing') {
          known = undefined;
          setMissing(true);
          return;
        }
        if (status.key.revision < (session.current()?.revision ?? 0)) return;
        known = status.key;
        setMissing(false);
        if (status.capture) setCapture(status.capture);
        setRuns(status.attempts);
        const saved = status.record;
        if (!saved || !session.accept(saved)) return;
        const phase = currentDraft.current.phase;
        if (phase === 'loading' && recovered) {
          session.setBase(recovered.revision ?? saved.revision);
          latestDraftToken.current = recovered.token;
          publishDraft(
            recovered.revision === saved.revision
              ? { phase: 'editing', text: recovered.text }
              : {
                  phase: 'blocked',
                  text: recovered.text,
                  error:
                    'An unsaved draft was restored. Review the current comment before saving it.',
                },
          );
        } else if (phase === 'loading' || phase === 'saved') {
          session.setBase(saved.revision);
          publishDraft({ phase: 'saved', text: saved.comment });
        }
      },
      intervalMs: 1000,
    });
    statusObserver.current = observer;
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes[annotationVersionKey]) void observer.invalidate();
    };
    chrome.storage.onChanged.addListener(changed);
    void observer.refresh();
    return () => {
      mounted.current = false;
      statusObserver.current = null;
      observer.dispose();
      chrome.storage.onChanged.removeListener(changed);
    };
  }, [deleted, id, url, visibility, draftKey, publishDraft, session]);
  const enqueue = (work: () => Promise<void>) => {
    session.enqueue(work, (cause) => {
      if (mounted.current) setError(String(cause));
    });
  };
  const setReply = (text: string) => {
    replyDraft.current = { text };
    showReply(text);
  };
  const beginEdit = () => {
    const saved = session.current();
    if (!saved || currentDraft.current.phase !== 'saved') return;
    session.setBase(saved.revision);
    publishDraft({ phase: 'editing', text: saved.comment });
  };
  const changeDraft = (text: string) => {
    const before = currentDraft.current;
    if (before.phase !== 'editing' && before.phase !== 'blocked') return;
    publishDraft({ ...before, text });
    const token = crypto.randomUUID();
    latestDraftToken.current = token;
    const persist = annotationMessage({
      action: 'draft',
      mutation: { action: 'write', id, token, text, revision: session.base() },
    });
    void persist.catch(() => undefined);
    persistedDraft.current = persist;
  };
  const clearDraft = (token: string | undefined) =>
    annotationMessage({ action: 'draft', mutation: { action: 'clear', id, token } });
  const closeDraft = () => {
    const saved = session.current();
    if (!saved) return;
    latestDraftToken.current = undefined;
    session.setBase(saved.revision);
    if (mounted.current) showReviewed(undefined);
    publishDraft({ phase: 'saved', text: saved.comment });
  };
  const cancelEdit = () => {
    const before = currentDraft.current;
    if (before.phase !== 'editing' && before.phase !== 'blocked') return;
    const token = latestDraftToken.current;
    publishDraft({ phase: 'saving', text: before.text });
    enqueue(async () => {
      try {
        await persistedDraft.current.catch(() => undefined);
        await clearDraft(token);
        closeDraft();
      } catch (cause) {
        publishDraft(before);
        if (mounted.current) setError(String(cause));
      }
    });
  };
  const save = () => {
    const submitted = currentDraft.current;
    const revision = submitted.phase === 'blocked' ? reviewed?.revision : session.base();
    if ((submitted.phase !== 'editing' && submitted.phase !== 'blocked') || revision === undefined)
      return;
    const token = latestDraftToken.current;
    publishDraft({ phase: 'saving', text: submitted.text });
    enqueue(async () => {
      try {
        await persistedDraft.current.catch(() =>
          token
            ? annotationMessage({
                action: 'draft',
                mutation: { action: 'write', id, token, text: submitted.text, revision },
              })
            : undefined,
        );
        await session.change('edit', submitted.text, revision);
      } catch (cause) {
        if (mounted.current) showReviewed(undefined);
        publishDraft({
          phase: 'blocked',
          text: submitted.text,
          error: cause instanceof Error ? cause.message : String(cause),
        });
        void statusObserver.current?.invalidate();
        return;
      }
      closeDraft();
      try {
        await clearDraft(token);
      } catch (cause) {
        if (mounted.current)
          setError('Comment saved. Could not remove its recovery draft. ' + String(cause));
      }
      if (mounted.current) updated();
    });
  };
  const act = (action: Exclude<AnnotationChange['action'], 'edit' | 'append'>) => {
    if (currentDraft.current.phase !== 'saved') return;
    enqueue(async () => {
      await session.change(action, undefined, action === 'purge' ? record?.revision : undefined);
      if (action === 'purge')
        await annotationMessage({ action: 'draft', mutation: { action: 'purge', id } });
      if (mounted.current) {
        setError('');
        updated();
      }
    });
  };
  const submitReply = () => {
    const submitted = replyDraft.current;
    if (submittingReply.current || !submitted.text.trim()) return;
    submittingReply.current = true;
    setReplyPending(true);
    enqueue(async () => {
      try {
        if (currentDraft.current.phase === 'blocked') return;
        await session.change('append', submitted.text);
        if (mounted.current) {
          if (replyDraft.current === submitted) setReply('');
          setError('');
          updated();
        }
      } finally {
        submittingReply.current = false;
        if (mounted.current) setReplyPending(false);
      }
    });
  };
  const reviewLatest = () => {
    setReviewing(true);
    const submitted = replyDraft.current;
    enqueue(async () => {
      try {
        const { record: saved, confirmed } = await session.review();
        if (!mounted.current) return;
        if (!saved) {
          setMissing(true);
          if (confirmed?.action === 'purge')
            await annotationMessage({ action: 'draft', mutation: { action: 'purge', id } });
          return;
        }
        if (!session.accept(saved)) throw new Error('Annotation changed. Read latest again.');
        if (
          confirmed?.action === 'append' &&
          replyDraft.current === submitted &&
          submitted.text === confirmed.text
        )
          setReply('');
        const draftAtReview = currentDraft.current;
        const token = latestDraftToken.current;
        if (confirmed?.action === 'edit' && draftAtReview.text === confirmed.text) {
          await clearDraft(token);
          if (currentDraft.current === draftAtReview) {
            closeDraft();
            setError('');
            return;
          }
        }
        if (currentDraft.current.phase === 'blocked' || currentDraft.current.phase === 'editing')
          showReviewed(saved);
        else {
          session.setBase(saved.revision);
          publishDraft({ phase: 'saved', text: saved.comment });
        }
        setError('');
      } finally {
        if (mounted.current) setReviewing(false);
      }
    });
  };
  return {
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
    refresh: () => statusObserver.current?.refresh(),
    stop: async (attemptId: string) => {
      try {
        await annotationMessage({ action: 'stop', id: attemptId });
        if (mounted.current) void statusObserver.current?.invalidate();
      } catch (error) {
        if (mounted.current) setError(String(error));
      }
    },
    beginEdit,
    changeDraft,
    cancelEdit,
    save,
    act,
  };
}
