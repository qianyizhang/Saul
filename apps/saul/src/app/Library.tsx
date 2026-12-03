import { HistoryEntry } from '../reading/ui/HistoryEntry';
import { ActionLabel } from '../ui/ActionLabel';
import { useCallback, useEffect, useRef, useState } from 'react';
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
    action: 'Move all history',
  },
  stop: {
    title: 'Stop and delete this entry?',
    message:
      'Stop the active explanation and move this Library entry to Recently deleted in Saul and EZ.',
    action: 'Stop and delete',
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
  useRefreshOnFocus(useCallback(() => refresh((n) => n + 1), []));
  useEffect(() => {
    const id = ++request.current;
    setBusy(true);
    setError('');
    const timer = setTimeout(
      () => {
        fetchHistory(size, cursor, query, bookmarks && !deleted, deleted ? 'masked' : 'visible')
          .then(({ items, cursor: next }) => {
            if (request.current !== id) return;
            if (!items.length && cursor !== undefined) {
              setCursors((previous) => previous.slice(0, -1));
              return;
            }
            setItems(items);
            setNextCursor(next);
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
  async function expand(item: HistoryItem) {
    const revision = ++expandedRequest.current;
    if (expanded === item.selectionId) {
      setExpanded(null);
      return;
    }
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
    <div className="stack">
      <div className="row between standard-only">
        <div>
          <h2 className="view-title">{deleted ? 'Recently deleted' : 'History'}</h2>
          {!deleted && (
            <p className="muted small">
              Select text on a page, then choose Explain. Find it here alongside EZ history.
            </p>
          )}
        </div>
      </div>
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
      </div>
      {(error || actionError) && (
        <Notice tone="danger">
          {actionError || error}{' '}
          <button className="btn" onClick={() => refresh((n) => n + 1)}>
            Refresh
          </button>
          {retry && (
            <button className="btn" disabled={actionBusy} onClick={() => moveHistory(retry)}>
              Retry this move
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
              : query
                ? 'No matching history.'
                : bookmarks
                  ? 'No bookmarks yet.'
                  : 'No history yet.'}
          </p>
          {!deleted && (
            <p className="muted small standard-only">
              {query
                ? 'Try another word, source title, or phrase.'
                : bookmarks
                  ? 'Use the bookmark button on a saved explanation.'
                  : `Select text on a webpage and click Explain, or press ${explainSelectionShortcuts[1].label}.`}
            </p>
          )}
        </div>
      ) : (
        !error && (
          <div className="stack history-list" aria-busy={busy}>
            {items.map((item) =>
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
                      className="btn"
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
      {(page > 0 || nextCursor) && (
        <div className="row between">
          <button
            className="btn"
            disabled={!page || busy}
            onClick={() => setCursors((previous) => previous.slice(0, -1))}
          >
            Previous
          </button>
          <span className="small muted">Page {page + 1}</span>
          <button
            className="btn"
            disabled={!nextCursor || busy}
            onClick={() => nextCursor && setCursors((previous) => [...previous, nextCursor])}
          >
            Next
          </button>
        </div>
      )}
      {deleted ? (
        <button
          type="button"
          className="btn danger"
          aria-disabled={actionBusy || !!retry}
          onClick={() => {
            if (!retry) void prepareMove();
          }}
        >
          {moveHistoryLabel}…
        </button>
      ) : (
        <div className="row library-tools">
          <button
            className="btn"
            disabled={actionBusy}
            aria-label="Export to Markdown"
            title="Export to Markdown"
            onClick={() => action(async () => downloadMarkdown(await exportKnowledgeMarkdown()))}
          >
            <ControlIcon symbol="download" />
            <ActionLabel short="Export" full="Export to Markdown" />
          </button>
          <p className="small muted standard-only">Export includes all saved Library records.</p>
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
