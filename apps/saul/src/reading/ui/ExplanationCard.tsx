import {
  canStopReading,
  isActiveReading,
  followUpQuestionLimit,
  validFollowUpQuestion,
} from '../../../shared/model/reading.ts';
import { runLabel } from '../../ui/status';
import { PastAttemptContent, PassageImage } from './PastAttemptContent';
import { AttemptReader } from '../../ui/AttemptReader';
import { ControlIcon } from '../../ui/ControlIcon';
import { CopyButton } from '../../ui/CopyButton';
import { Notice } from '../../ui/Notice';
import { useId, useRef, useState } from 'react';
import type { Passage, RunResult } from '../../../shared/protocol/history-types.ts';
import { answerText, parseTerms } from '../../../shared/model/tag-stream-parser.ts';
import { AnnotatedTextView } from './AnnotatedTextView';
import { useExplanationPosition } from './useExplanationPosition';
import type { InputComparison } from '../input-change';
import { changeLabel } from '../../ui/text-change-label';

const cardCorners = [
  ['top-left', 'Top left'],
  ['top-right', 'Top right'],
  ['bottom-left', 'Bottom left'],
  ['bottom-right', 'Bottom right'],
] as const;

interface Props {
  dockClearance?: number;
  reuse?: InputComparison;
  onRunCurrent?: () => void;
  range: Range | null;
  passage: Passage;
  pinned: boolean;
  busy: boolean;
  minimum: boolean;
  onRetry: (instruction?: string) => Promise<boolean>;
  followUpDraft: string;
  onFollowUpDraft: (value: string) => void;
  onClose: () => void;
  onStop: () => void;
  onPin: () => void;
  onBookmark: () => void;
  loadRuns: () => Promise<RunResult[]>;
}
export function ExplanationCard({
  dockClearance,
  range,
  passage,
  pinned,
  busy,
  minimum,
  onRetry,
  followUpDraft,
  onFollowUpDraft,
  onClose,
  onStop,
  onPin,
  onBookmark,
  loadRuns,
  reuse,
  onRunCurrent,
}: Props) {
  const position = useExplanationPosition(range, dockClearance);
  const { ref } = position;
  const moreButton = useRef<HTMLButtonElement>(null);
  const moveButton = useRef<HTMLButtonElement>(null);
  const moveOptionsId = useId();
  const subjectId = useId();
  const [moveOptions, setMoveOptions] = useState(false);
  function closeMoveOptions() {
    setMoveOptions(false);
    moveButton.current?.focus({ preventScroll: true });
  }
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [runs, setRuns] = useState<RunResult[] | null>(null);
  const latest = passage.latest,
    answer = passage.completed || latest;
  const active = isActiveReading(latest.status);
  const earlierRuns = runs?.filter((run) => run.id !== answer.id && run.id !== latest.id);
  const segments = parseTerms(answer.responseRaw);
  const activity = latest.activity || (latest.responseRaw ? 'generating' : 'waiting');
  const activityLabel = {
    connecting: 'Connecting…',
    waiting: 'Waiting for answer…',
    thinking: 'Thinking…',
    generating: 'Generating response…',
  }[activity];
  const statusLabel = latest.status === 'running' ? activityLabel : runLabel(latest.status);
  const regenerate = latest.status === 'completed';
  const retryLabel = regenerate ? 'Regenerate' : 'Retry explanation';
  const iconClass = 'btn icon';
  const readableAnswer = answerText(segments);
  const supportsFollowUp =
    !!passage.completed && answer.capability !== 'draw' && !!readableAnswer.trim();
  const canSend = !active && !busy && validFollowUpQuestion(followUpDraft);
  const copyButton = !active && !answer.hasImage && segments.length > 0 && (
    <CopyButton label="Copy explanation" text={readableAnswer} />
  );
  return (
    <div
      ref={ref}
      role="region"
      aria-label="Saul explanation"
      aria-describedby={subjectId}
      data-minimum={minimum}
      style={position.style}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.repeat
        )
          return;
        const target = event.target instanceof Element ? event.target : null;
        const openDetails = [
          ...(ref.current?.querySelectorAll<HTMLDetailsElement>('details[open]') || []),
        ];
        const details =
          target?.closest<HTMLDetailsElement>('details[open]') ||
          openDetails.filter((item) => !item.closest('[hidden]')).at(-1);
        if (details) {
          event.preventDefault();
          event.stopPropagation();
          details.open = false;
          details.querySelector<HTMLElement>(':scope > summary')?.focus();
        } else if (moveOptions) {
          event.preventDefault();
          event.stopPropagation();
          closeMoveOptions();
        } else if (minimum && more) {
          event.preventDefault();
          event.stopPropagation();
          setMore(false);
          moreButton.current?.focus();
        }
      }}
      className="saul-card saul-elevated"
    >
      <header className="reading-card-header">
        <button
          {...position.handle}
          ref={moveButton}
          type="button"
          className="reading-card-move"
          aria-label="Move explanation. Use arrow keys."
          aria-expanded={moveOptions}
          aria-controls={moveOptionsId}
          data-dragging={position.dragging || undefined}
          title="Drag to move, or click to choose a position"
          onClick={() => setMoveOptions((open) => !open)}
        >
          <span id={subjectId} className="saul-subject truncate" title={passage.snapshot.text}>
            {passage.snapshot.text}
          </span>
        </button>
        <div className="reading-card-header-actions">
          <button
            type="button"
            className={`${iconClass} reading-card-pin`}
            aria-label="Keep explanation open"
            aria-pressed={pinned}
            title="Keep open when clicking elsewhere on the page"
            onClick={onPin}
          >
            <ControlIcon symbol="pin" />
          </button>
          <button className={iconClass} aria-label="Close explanation" onClick={onClose}>
            <ControlIcon symbol="close" />
          </button>
        </div>
      </header>
      <div
        id={moveOptionsId}
        role="group"
        aria-label="Explanation positions"
        className="reading-card-move-options"
        hidden={!moveOptions}
      >
        {cardCorners.map(([corner, label]) => (
          <button
            key={corner}
            type="button"
            className="btn"
            onClick={() => {
              position.moveToCorner(corner);
              closeMoveOptions();
            }}
          >
            {label}
          </button>
        ))}
        {position.moved && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              position.reset();
              closeMoveOptions();
            }}
          >
            {range ? 'Return to text' : 'Reset position'}
          </button>
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {position.announcement}
      </span>
      <div
        className="saul-activity-divider"
        data-activity={latest.status === 'running' ? activity : undefined}
        aria-hidden="true"
      />
      <AttemptReader
        key={answer.id}
        run={answer}
        contentClassName="reading-card-content"
        onTabChange={() => setMore(false)}
        notices={
          <>
            {reuse && (
              <aside className="saul-reuse" aria-label="Saved result reused">
                <strong>{active ? 'Existing request reopened' : 'Saved result reused'}</strong>
                <p>No new model request.</p>
                <p>
                  {reuse.error ||
                    (reuse.text ? changeLabel(reuse.text) : 'Current input not verified.')}
                </p>
                {reuse.fields.length > 0 && <p>Also changed: {reuse.fields.join(', ')}</p>}
                {!active && onRunCurrent && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onRunCurrent}
                    aria-label="Run again with current input"
                    title="Run again with current input"
                  >
                    Run again
                  </button>
                )}
              </aside>
            )}
            {!range && <p className="reading-card-caption">Source location unavailable.</p>}
            {latest.error && <Notice tone="danger">{latest.error}</Notice>}
            {answer.id !== latest.id && <p className="reading-card-caption">Previous answer</p>}
          </>
        }
        answerActions={
          <>
            {answer.id !== latest.id && (
              <details className="disclosure reading-latest-attempt">
                <summary>Latest attempt · {runLabel(latest.status)}</summary>
                <PastAttemptContent
                  run={latest}
                  selectionId={passage.snapshot.id}
                  showError={false}
                />
              </details>
            )}
            <div className="reading-card-actions">
              {copyButton}
              {!active && (!minimum || more || latest.status !== 'completed') && (
                <button
                  type="button"
                  className="btn icon"
                  aria-label={retryLabel}
                  title={retryLabel}
                  disabled={busy}
                  onClick={() => {
                    setRuns(null);
                    void onRetry();
                  }}
                >
                  <ControlIcon symbol={regenerate ? 'regenerate' : 'retry'} />
                </button>
              )}
              {(!minimum || more) && (
                <button
                  type="button"
                  className={iconClass}
                  aria-label={passage.bookmarked ? 'Remove bookmark' : 'Bookmark'}
                  aria-pressed={passage.bookmarked}
                  disabled={busy}
                  onClick={onBookmark}
                >
                  <ControlIcon symbol="bookmark" />
                </button>
              )}
              {minimum && (
                <button
                  ref={moreButton}
                  type="button"
                  className="btn icon reading-more-trigger"
                  aria-expanded={more}
                  aria-label="More"
                  title="More"
                  onClick={() => setMore(!more)}
                >
                  <ControlIcon symbol="more" />
                </button>
              )}
            </div>
            {error && (
              <p role="alert" className="reading-load-error">
                {error}
              </p>
            )}
            {(!minimum || more) && (
              <div className="saul-more">
                {!active && supportsFollowUp && (
                  <div className="row reading-suggestions" aria-label="Follow-up explanations">
                    {['Simpler', 'Give an example', 'Go deeper'].map((label) => (
                      <button
                        className="btn"
                        key={label}
                        aria-label={label}
                        title={label}
                        disabled={busy}
                        onClick={() => {
                          setRuns(null);
                          setMore(false);
                          void onRetry(label);
                        }}
                      >
                        {minimum
                          ? {
                              Simpler: 'Simpler',
                              'Give an example': 'Example',
                              'Go deeper': 'Deeper',
                            }[label]
                          : label}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  className="btn"
                  aria-label="Past attempts"
                  title="Past attempts"
                  aria-expanded={runs !== null}
                  onClick={() => {
                    if (runs) setRuns(null);
                    else
                      void loadRuns()
                        .then(setRuns)
                        .catch((e) => setError(e.message));
                  }}
                >
                  {minimum ? 'Attempts' : 'Past attempts'}
                </button>
                {earlierRuns?.length === 0 && (
                  <p className="reading-card-caption">No earlier attempts.</p>
                )}
                {earlierRuns?.map((run) => (
                  <details key={run.id} className="disclosure reading-previous-attempt">
                    <summary>
                      {runLabel(run.status)} · {new Date(run.createdAt).toLocaleString()}
                    </summary>
                    <PastAttemptContent run={run} selectionId={passage.snapshot.id} />
                  </details>
                ))}
              </div>
            )}
          </>
        }
        answerFooter={
          supportsFollowUp && (
            <form
              className="reading-composer"
              aria-label="Ask a follow-up"
              onSubmit={(event) => {
                event.preventDefault();
                if (!canSend) return;
                void onRetry(followUpDraft).then((sent) => {
                  if (sent) {
                    onFollowUpDraft('');
                    setRuns(null);
                  }
                });
              }}
            >
              <textarea
                className="saul-draft"
                aria-label="Ask a follow-up"
                placeholder="Follow up…"
                rows={2}
                maxLength={followUpQuestionLimit}
                value={followUpDraft}
                onChange={(event) => onFollowUpDraft(event.target.value)}
                disabled={active || busy}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    event.metaKey !== event.ctrlKey &&
                    !event.altKey &&
                    !event.shiftKey &&
                    !event.repeat &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <button
                className={iconClass}
                type="submit"
                aria-label="Send follow-up"
                title="Send follow-up"
                disabled={!canSend}
              >
                <ControlIcon symbol="send" />
              </button>
            </form>
          )
        }
      >
        {answer.inspection?.followUpQuestion && (
          <p className="attempt-question">{answer.inspection.followUpQuestion}</p>
        )}
        {answer.hasImage ? (
          <PassageImage selectionId={passage.snapshot.id} runId={answer.id} />
        ) : segments.length ? (
          <AnnotatedTextView segments={segments} isStreaming={answer.status === 'running'} />
        ) : (
          <p className="reading-card-caption">
            {active ? 'The response will appear here.' : 'No explanation text was returned.'}
          </p>
        )}
      </AttemptReader>
      <footer className={regenerate ? 'sr-only' : 'reading-card-footer'}>
        <span role="status">{statusLabel}</span>
        {canStopReading(latest.status) && (
          <button
            className="btn"
            type="button"
            aria-label="Stop"
            title="Stop"
            disabled={busy}
            onClick={onStop}
          >
            <ControlIcon symbol="stop" />
            <span className="standard-only">Stop</span>
          </button>
        )}
      </footer>
    </div>
  );
}
