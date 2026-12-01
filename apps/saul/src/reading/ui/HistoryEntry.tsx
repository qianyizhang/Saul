import { Bookmark, ExternalLink, Trash2, ChevronDown } from 'lucide-react';
import type { HistoryItem, RunResult } from '../../../shared/protocol/history-types.ts';
import { safeSource } from './history-format';
import { runLabel } from './run-status';
import { PastAttemptContent } from './PastAttemptContent';
import { GeneratedImageView } from './GeneratedImageView';
import { AnnotatedTextView } from './AnnotatedTextView';
import { TagStreamParser } from '../../../shared/model/tag-stream-parser.ts';
import { AttemptTabs } from './AttemptTabs';

export function HistoryEntry({
  item,
  expanded,
  minimum,
  busy,
  runs,
  onExpand,
  onBookmark,
  onDelete,
  onOpenSource,
}: {
  item: HistoryItem;
  expanded: boolean;
  minimum: boolean;
  busy: boolean;
  runs: RunResult[];
  onExpand: () => void;
  onBookmark: () => void;
  onDelete: () => void;
  onOpenSource: () => void;
}) {
  const running = ['queued', 'running', 'saving'].includes(item.latest.status);
  const deleteLabel = running ? 'Stop and delete' : 'Delete highlight';
  const answer = item.completed ?? item.latest;
  const previousAnswer = answer.id !== item.latest.id;
  const earlierRuns = runs.filter((run) => run.id !== answer.id);
  return (
    <article className="history-entry">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <button className="history-title grow" aria-expanded={expanded} onClick={onExpand}>
          <span className="history-preview">{item.selectedText}</span>
          {item.unread && <span className="badge">New</span>}{' '}
          <ChevronDown size={14} className="disclosure-icon" />
        </button>
        <button
          className="btn icon"
          disabled={busy}
          aria-label={item.bookmarked ? 'Remove bookmark' : 'Bookmark'}
          aria-pressed={item.bookmarked}
          onClick={onBookmark}
        >
          <Bookmark size={16} fill={item.bookmarked ? 'currentColor' : 'none'} />
        </button>
        {!minimum && (
          <button
            className="btn icon danger"
            title={deleteLabel}
            aria-label={deleteLabel}
            disabled={busy}
            onClick={onDelete}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
      <div className="row between small muted" style={{ marginTop: 8 }}>
        {safeSource(item.pageUrl) ? (
          <button
            className="source-link"
            onClick={onOpenSource}
            title="View source and explanation"
          >
            {item.pageTitle || item.pageUrl}{' '}
            <ExternalLink size={12} style={{ display: 'inline' }} />
          </button>
        ) : (
          <span>{item.pageTitle || item.pageUrl}</span>
        )}
        <time className="standard-only">{new Date(item.createdAt).toLocaleDateString()}</time>
      </div>
      {expanded && (
        <div className="history-reader">
          {(item.latest.status !== 'completed' || previousAnswer) && (
            <p className="small muted" role="status">
              {runLabel(item.latest.status)}
              {previousAnswer ? ' · Previous answer' : ''}
            </p>
          )}
          {item.latest.error && (
            <p className="notice error" role="alert">
              {item.latest.error}
            </p>
          )}
          <AttemptTabs key={answer.id} run={answer}>
            {answer.inspection?.followUpQuestion && (
              <p style={{ whiteSpace: 'pre-wrap', fontWeight: 600 }}>
                {answer.inspection.followUpQuestion}
              </p>
            )}
            {item.hasImage && (
              <GeneratedImageView selectionId={item.selectionId} runId={answer.id} workspace />
            )}
            <AnnotatedTextView segments={new TagStreamParser().feed(item.responseRaw)} />
          </AttemptTabs>
          {(minimum || earlierRuns.length > 0) && (
            <details className="history-more">
              <summary>More</summary>
              {earlierRuns.map((run) => (
                <details key={run.id}>
                  <summary>
                    {runLabel(run.status)} · {new Date(run.createdAt).toLocaleString()}
                  </summary>
                  <PastAttemptContent run={run} selectionId={item.selectionId} workspace />
                </details>
              ))}
              {minimum && (
                <button
                  className="btn danger"
                  aria-label={deleteLabel}
                  disabled={busy}
                  onClick={onDelete}
                >
                  <Trash2 size={16} /> {running ? 'Stop and delete' : 'Delete'}
                </button>
              )}
            </details>
          )}
        </div>
      )}
    </article>
  );
}
