import { ControlLabel } from '../../ui/ControlLabel';
import { isActiveReading } from '../../../shared/model/reading.ts';
import type { HistoryItem, RunResult } from '../../../shared/protocol/history-types.ts';
import { answerText, parseTerms } from '../../../shared/model/tag-stream-parser.ts';
import { AttemptReader } from '../../ui/AttemptReader';
import { ControlIcon } from '../../ui/ControlIcon';
import { CopyButton } from '../../ui/CopyButton';
import { Disclosure } from '../../ui/Disclosure';
import { safeSource } from '../../ui/format';
import { Notice } from '../../ui/Notice';
import { runLabel } from '../../ui/status';
import { AnnotatedTextView } from './AnnotatedTextView';
import { PassageImage, PastAttemptContent } from './PastAttemptContent';

export function HistoryEntry({
  item,
  expanded,
  focused,
  busy,
  runs,
  onExpand,
  onBookmark,
  onDelete,
  onOpenSource,
}: {
  item: HistoryItem;
  expanded: boolean;
  focused: boolean;
  busy: boolean;
  runs: RunResult[];
  onExpand: () => void;
  onBookmark: () => void;
  onDelete: (active: boolean) => void;
  onOpenSource: () => void;
}) {
  const running = isActiveReading(item.latest.status);
  const activeInEZ = running && item.selectionId.startsWith('ez:');
  const answer = item.completed ?? item.latest;
  const previousAnswer = answer.id !== item.latest.id;
  const earlierRuns = runs.filter((run) => run.id !== answer.id);
  const segments = parseTerms(item.responseRaw);
  const readable = answerText(segments);
  return (
    <article className="history-entry" data-selection={item.selectionId}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        {focused ? (
          <h2 className="history-title grow">
            <span className="history-preview">{item.selectedText}</span>
          </h2>
        ) : (
          <button className="history-title grow" aria-expanded={expanded} onClick={onExpand}>
            <span className="history-preview">{item.selectedText}</span>
            {item.unread && <span className="badge">New</span>}{' '}
            <span className="disclosure-icon">
              <ControlIcon symbol="chevronDown" />
            </span>
          </button>
        )}
        <button
          className="btn icon"
          disabled={busy}
          aria-label={item.bookmarked ? 'Remove bookmark' : 'Bookmark'}
          aria-pressed={item.bookmarked}
          onClick={onBookmark}
        >
          <ControlIcon symbol="bookmark" />
        </button>
      </div>
      <div className="row between small muted" style={{ marginTop: 8 }}>
        {safeSource(item.pageUrl) ? (
          <button
            className="source-link"
            onClick={onOpenSource}
            title="View source and explanation"
          >
            {item.pageTitle || item.pageUrl} <ControlIcon symbol="externalLink" />
          </button>
        ) : (
          <span>{item.pageTitle || item.pageUrl}</span>
        )}
        <time className="standard-only">{new Date(item.createdAt).toLocaleDateString()}</time>
      </div>
      {expanded && (
        <div className="history-reader">
          <AttemptReader
            key={answer.id}
            run={answer}
            notices={
              <>
                {(item.latest.status !== 'completed' || previousAnswer) && (
                  <p className="small muted" role="status">
                    {runLabel(item.latest.status)}
                    {previousAnswer ? ' · Previous answer' : ''}
                  </p>
                )}
                {item.latest.error && <Notice tone="danger">{item.latest.error}</Notice>}
              </>
            }
            moreActions={
              <Disclosure
                summaryLabel="More"
                label={<ControlLabel symbol="more" />}
                className="history-more"
              >
                {earlierRuns.map((run) => (
                  <Disclosure
                    key={run.id}
                    label={`${runLabel(run.status)} · ${new Date(run.createdAt).toLocaleString()}`}
                  >
                    <PastAttemptContent run={run} selectionId={item.selectionId} workspace />
                  </Disclosure>
                ))}
                {activeInEZ ? (
                  <p>Stop the running request in EZ before deleting this entry.</p>
                ) : (
                  <button className="btn danger" disabled={busy} onClick={() => onDelete(running)}>
                    {running ? 'Stop & delete' : 'Delete entry'}
                  </button>
                )}
              </Disclosure>
            }
            answerActions={
              !item.hasImage && readable && (!running || previousAnswer) ? (
                <CopyButton text={readable} />
              ) : undefined
            }
          >
            {answer.inspection?.followUpQuestion && (
              <p style={{ whiteSpace: 'pre-wrap', fontWeight: 600 }}>
                {answer.inspection.followUpQuestion}
              </p>
            )}
            {item.hasImage && (
              <PassageImage selectionId={item.selectionId} runId={answer.id} workspace />
            )}
            <AnnotatedTextView segments={segments} />
          </AttemptReader>
        </div>
      )}
    </article>
  );
}
