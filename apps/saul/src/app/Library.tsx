import { ControlLabel } from '../ui/ControlLabel';
import { HistoryEntry } from '../reading/ui/HistoryEntry';
import { Fragment, useLayoutEffect, useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ControlIcon } from '../ui/ControlIcon';
import { Notice } from '../ui/Notice';
import { explainSelectionShortcuts } from '../platform/page-shortcuts';
import { useRefreshOnFocus } from '../ui/useRefreshOnFocus';
import {
  fetchHistory,
  deleteHistorySelection,
  restoreHistorySelection,
  purgeHistorySelection,
  fetchLibraryMaskSnapshot,
  maskLibraryHistory,
  LIBRARY_MASK_HELPER_UPDATE,
  exportKnowledgeMarkdown,
  setHistoryBookmark,
  sendDbMessage,
} from '../storage/history-client';
import { openHistorySource } from '../reading/client';
import type { HistoryItem, RunResult } from '../../shared/protocol/history-types.ts';
import { downloadMarkdown } from '../ui/format';

type LibraryMove = { operationId: string; expectedSnapshot: string };
type HistoryConfirmation =
  | { kind: 'move'; move: LibraryMove }
  | { kind: 'stop'; item: HistoryItem }
  | { kind: 'purge'; item: HistoryItem };

const moveHistoryLabel = 'Move all history to Recently deleted';
const historyConfirmations = {
  move: {
    title: 'Move all history to Recently deleted?',
    message:
      'Move all visible Library records in Saul and EZ on this Mac. You can restore the moved records for 365 days.',
    action: 'Move all',
  },
  stop: {
    title: 'Stop and delete this entry?',
    message:
      'Stop the active explanation and move this Library entry to Recently deleted in Saul and EZ.',
    action: 'Stop & delete',
  },
  purge: {
    title: 'Delete this entry permanently?',
    message: 'Permanently delete this selected Library entry from Saul and EZ.',
    action: 'Delete permanently',
  },
} as const;

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Library({
  compact = false,
  refreshKey = 0,
  deleted = false,
}: {
  compact?: boolean;
  refreshKey?: number;
  deleted?: boolean;
}) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [hasEntries, setHasEntries] = useState(false);
  const [query, setQuery] = useState('');
  const [bookmarks, setBookmarks] = useState(false);
  const [cursors, setCursors] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string>();
  const cursor = cursors.at(-1);
  const page = cursors.length;
  const [expanded, setExpanded] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunResult[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const [confirmation, setConfirmation] = useState<HistoryConfirmation>();
  const [retry, setRetry] = useState<LibraryMove>();
  const actionInProgress = useRef(false);
  const [revision, refresh] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const request = useRef(0);
  const expandedRequest = useRef(0);
  const size = compact ? 10 : 30;
  const returnTo = useRef<{ id: string; scroll: number } | null>(null);
  useRefreshOnFocus(useCallback(() => refresh((n) => n + 1), []));
  useEffect(() => {
    const id = ++request.current;
    const expandedIdAtRefresh = returnTo.current?.id;
    setBusy(true);
    setError('');
    const timer = setTimeout(
      () => {
        fetchHistory(size, cursor, query, bookmarks && !deleted, deleted ? 'masked' : 'visible')
          .then(async ({ items, cursor: next }) => {
            if (request.current !== id) return;
            if (!items.length && cursor !== undefined) {
              setCursors((previous) => previous.slice(0, -1));
              return;
            }
            const filtered = Boolean(query) || bookmarks;
            const anyEntries =
              !deleted &&
              (items.length > 0 ||
                (filtered &&
                  (await fetchHistory(1, undefined, '', false, 'visible')).items.length > 0));
            if (request.current !== id) return;
            if (
              expandedIdAtRefresh &&
              !items.some((row) => row.selectionId === expandedIdAtRefresh)
            ) {
              setExpanded((current) => (current === expandedIdAtRefresh ? null : current));
            }
            setItems(items);
            setNextCursor(next);
            setHasEntries(anyEntries);
          })
          .catch((err) => {
            if (request.current === id) setError(errorMessage(err));
          })
          .finally(() => {
            if (request.current === id) setBusy(false);
          });
      },
      query ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [query, bookmarks, deleted, cursor, revision, size, refreshKey]);
  const focused =
    compact && !deleted && expanded && items.some((item) => item.selectionId === expanded)
      ? expanded
      : null;
  const backButton = useRef<HTMLButtonElement>(null);
  const library = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (focused) {
      backButton.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else if (returnTo.current) {
      const { id, scroll } = returnTo.current;
      returnTo.current = null;
      const target =
        library.current?.querySelector<HTMLElement>(
          `[data-selection="${CSS.escape(id)}"] .history-title`,
        ) ?? library.current?.querySelector<HTMLElement>('.search');
      target?.focus({ preventScroll: true });
      window.scrollTo(0, scroll);
    }
  }, [focused]);
  function collapse() {
    expandedRequest.current++;
    setExpanded(null);
    setRuns([]);
  }
  async function expand(item: HistoryItem) {
    const revision = ++expandedRequest.current;
    if (expanded === item.selectionId) {
      setExpanded(null);
      return;
    }
    if (compact) returnTo.current = { id: item.selectionId, scroll: window.scrollY };
    setExpanded(item.selectionId);
    setRuns([]);
    try {
      if (item.completed)
        await sendDbMessage({
          type: 'DB_VIEW',
          payload: { selectionId: item.selectionId, runId: item.completed.id },
        });
      const runs = await sendDbMessage({
        type: 'DB_RUNS',
        payload: { selectionId: item.selectionId },
      });
      if (revision !== expandedRequest.current) return;
      setRuns(runs);
      refresh((n) => n + 1);
      setItems((rows) =>
        rows.map((row) =>
          row.selectionId === item.selectionId && row.completed?.id === item.completed?.id
            ? { ...row, unread: false }
            : row,
        ),
      );
    } catch (e) {
      if (revision === expandedRequest.current) setError(errorMessage(e));
    }
  }
  async function action(fn: () => Promise<unknown>, onFailure?: (message: string) => void) {
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setActionBusy(true);
    setStatus('');
    setActionError('');
    try {
      await fn();
      refresh((n) => n + 1);
    } catch (error) {
      const message = errorMessage(error);
      setActionError(message);
      onFailure?.(message);
    } finally {
      actionInProgress.current = false;
      setActionBusy(false);
    }
  }

  async function prepareMove() {
    await action(async () => {
      const expectedSnapshot = await fetchLibraryMaskSnapshot();
      setConfirmation({
        kind: 'move',
        move: { operationId: crypto.randomUUID(), expectedSnapshot },
      });
    });
  }

  function moveHistory(move: LibraryMove) {
    void action(
      async () => {
        await maskLibraryHistory(move.operationId, move.expectedSnapshot);
        setRetry(undefined);
        setCursors([]);
        setStatus('Library history moved to Recently deleted.');
      },
      (message) => {
        const rejected =
          message === LIBRARY_MASK_HELPER_UPDATE ||
          message.startsWith('History changed.') ||
          message.includes('Stop the running request in ') ||
          /(?:unsupported|unknown|unrecognized).*(?:operation|command|request)/i.test(message);
        setRetry(rejected ? undefined : move);
        refresh((n) => n + 1);
      },
    );
  }

  function resolveConfirmation(confirmed: boolean) {
    const intent = confirmation;
    setConfirmation(undefined);
    if (!confirmed || !intent) return;
    switch (intent.kind) {
      case 'move':
        moveHistory(intent.move);
        break;
      case 'stop':
        void action(() => deleteHistorySelection(intent.item, { stop: true }));
        break;
      case 'purge':
        void action(() => purgeHistorySelection(intent.item));
        break;
    }
  }
  return (
    <div ref={library} className={focused ? 'stack focused-passage' : 'stack'}>
      {focused ? (
        <div className="row between passage-nav">
          <button
            type="button"
            className="btn quiet"
            ref={backButton}
            onClick={collapse}
            aria-label="Back to Passages"
          >
            <ControlIcon symbol="previous" />
            Passages
          </button>
          <a
            className="btn icon"
            aria-label="Open full workspace"
            title="Open full workspace"
            href={chrome.runtime.getURL('/library.html#history')}
            target="_blank"
            rel="noreferrer"
          >
            <ControlIcon symbol="openWorkspace" />
          </a>
        </div>
      ) : (
        <>
          <h2 className="view-title library-title standard-only">
            {deleted ? 'Recently deleted' : 'History'}
          </h2>
          <div className="row library-search">
            <input
              className="search grow"
              aria-label={deleted ? 'Search recently deleted' : 'Search history'}
              placeholder={deleted ? 'Search recently deleted' : 'Search history'}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursors([]);
              }}
            />
            {!deleted && (
              <button
                className="btn icon"
                aria-label="Bookmarks"
                title="Bookmarks"
                aria-pressed={bookmarks}
                onClick={() => {
                  setBookmarks(!bookmarks);
                  setCursors([]);
                }}
              >
                <ControlIcon symbol="bookmark" />
              </button>
            )}
            {!deleted && hasEntries && !error && (
              <button
                type="button"
                className="btn library-export"
                disabled={actionBusy || busy}
                aria-label="Export Library to Markdown"
                title="Export Library to Markdown"
                onClick={() =>
                  action(async () => downloadMarkdown(await exportKnowledgeMarkdown()))
                }
              >
                <ControlLabel symbol="download" label="Export Library" />
              </button>
            )}
          </div>
        </>
      )}
      {(error || actionError) && (
        <Notice tone="danger">
          {actionError || error}{' '}
          <button className="btn" onClick={() => refresh((n) => n + 1)}>
            <ControlLabel symbol="refresh" />
          </button>
          {retry && (
            <button className="btn" disabled={actionBusy} onClick={() => moveHistory(retry)}>
              Retry move
            </button>
          )}
        </Notice>
      )}
      {status && <Notice>{status}</Notice>}
      {busy && !items.length ? (
        <p role="status" className="muted">
          Loading history…
        </p>
      ) : !error && !items.length ? (
        <div className="empty">
          <p>
            {deleted
              ? query
                ? 'No matching deleted records.'
                : 'No recently deleted records.'
              : !hasEntries
                ? 'No history yet.'
                : query
                  ? 'No matching history.'
                  : 'No bookmarks yet.'}
          </p>
          {!deleted && (
            <p className="muted small">
              {!hasEntries ? (
                <>
                  Select text on a page, then choose Explain or press{' '}
                  {explainSelectionShortcuts.map(({ label }, index) => (
                    <Fragment key={label}>
                      {index > 0 && ' or '}
                      <kbd>{label}</kbd>
                    </Fragment>
                  ))}
                  .
                </>
              ) : query ? (
                'Try another word, source title, or phrase.'
              ) : (
                'Use the bookmark button on a saved explanation.'
              )}
            </p>
          )}
        </div>
      ) : (
        (!error || focused) && (
          <div className="stack history-list" aria-busy={busy}>
            {(focused ? items.filter((item) => item.selectionId === focused) : items).map((item) =>
              deleted ? (
                <article className="history-entry" key={item.selectionId}>
                  <p className="history-preview">{item.selectedText}</p>
                  <p className="small muted">{item.pageTitle || item.pageUrl}</p>
                  {item.maskedAt !== undefined && (
                    <p className="small muted">
                      Deleted {new Date(item.maskedAt).toLocaleDateString()}
                    </p>
                  )}
                  <div className="row wrap">
                    <button
                      className="btn primary"
                      disabled={actionBusy || busy}
                      onClick={() => void action(() => restoreHistorySelection(item))}
                    >
                      Restore
                    </button>
                    <button
                      className="btn danger"
                      disabled={actionBusy || busy}
                      onClick={() => setConfirmation({ kind: 'purge', item })}
                    >
                      Delete permanently…
                    </button>
                  </div>
                </article>
              ) : (
                <HistoryEntry
                  key={item.selectionId}
                  item={item}
                  focused={!!focused}
                  expanded={expanded === item.selectionId}
                  busy={actionBusy || busy}
                  runs={runs}
                  onExpand={() => void expand(item)}
                  onBookmark={() => void action(() => setHistoryBookmark(item))}
                  onDelete={(active) => {
                    if (active) setConfirmation({ kind: 'stop', item });
                    else void action(() => deleteHistorySelection(item));
                  }}
                  onOpenSource={() => void action(() => openHistorySource(item.selectionId))}
                />
              ),
            )}
          </div>
        )
      )}
      {!focused && (page > 0 || nextCursor) && (
        <div className="row between">
          <button
            className="btn"
            disabled={!page || busy}
            onClick={() => setCursors((previous) => previous.slice(0, -1))}
          >
            <ControlLabel symbol="previous" />
          </button>
          <span className="small muted">Page {page + 1}</span>
          <button
            className="btn"
            disabled={!nextCursor || busy}
            onClick={() => nextCursor && setCursors((previous) => [...previous, nextCursor])}
          >
            <ControlLabel symbol="next" />
          </button>
        </div>
      )}
      {deleted && (
        <div className="row">
          <button
            type="button"
            className="btn quiet library-management"
            aria-disabled={actionBusy || !!retry}
            aria-label={`${moveHistoryLabel}…`}
            title={moveHistoryLabel}
            onClick={() => {
              if (!retry) void prepareMove();
            }}
          >
            Move all…
          </button>
        </div>
      )}
      {confirmation && (
        <ConfirmDialog
          {...historyConfirmations[confirmation.kind]}
          onResolve={resolveConfirmation}
        />
      )}
    </div>
  );
}
