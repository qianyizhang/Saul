import { ControlIcon } from './ControlIcon';
import { useId, useRef, useState, type ReactNode } from 'react';
import type { RunResult } from '../../shared/protocol/history-types.ts';
import { AttemptInspection } from './InputOutputInspector';
import { RunMetadata } from './RunDetails';

type View = 'Answer' | 'Details' | 'Inspect';

export function AttemptReader({
  run,
  children,
  contentClassName,
  notices,
  details,
  inspection,
  answerActions,
  moreActions,
  answerExtras,
  answerFooter,
  onViewChange,
}: {
  run?: RunResult;
  children: ReactNode;
  contentClassName?: string;
  notices?: ReactNode;
  details?: ReactNode;
  inspection?: ReactNode;
  answerActions?: ReactNode;
  moreActions?: ReactNode;
  answerExtras?: ReactNode;
  answerFooter?: ReactNode;
  onViewChange?: (view: View) => void;
}) {
  const id = useId();
  const [view, setView] = useState<View>('Answer');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const reading = view === 'Answer';
  function switchView(next: View) {
    if (next === view) return;
    onViewChange?.(next);
    setView(next);
    content.current?.scrollTo({ top: 0 });
  }
  function back() {
    switchView('Answer');
    trigger.current?.focus({ preventScroll: true });
    trigger.current?.scrollIntoView({ block: 'nearest' });
  }
  return (
    <>
      <div
        className={contentClassName}
        ref={content}
        onKeyDown={(event) => {
          if (
            !reading &&
            event.key === 'Escape' &&
            !event.defaultPrevented &&
            !event.nativeEvent.isComposing &&
            !event.repeat
          ) {
            event.preventDefault();
            event.stopPropagation();
            back();
          }
        }}
      >
        {notices}
        <div
          role="region"
          aria-label={view}
          id={id}
          className={reading ? 'saul-attempt-panel answer' : 'saul-attempt-panel'}
        >
          <div hidden={!reading}>{children}</div>
          <div className="attempt-tools" role="group" aria-label="Attempt views">
            {reading ? (
              answerActions
            ) : (
              <button type="button" className="btn quiet" onClick={back}>
                <ControlIcon symbol="previous" />
                Answer
              </button>
            )}
            {(['Details', 'Inspect'] as const).map((label) => (
              <button
                key={label}
                type="button"
                className="btn quiet"
                aria-pressed={view === label}
                aria-controls={id + '-inspection'}
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  switchView(label);
                  event.currentTarget.scrollIntoView({ block: 'nearest' });
                }}
              >
                <ControlIcon symbol={label === 'Details' ? 'details' : 'inspect'} />
                {label}
              </button>
            ))}
            {reading && moreActions}
          </div>
          <div id={id + '-inspection'} hidden={reading}>
            {view === 'Details' && (details ?? (run && <RunMetadata run={run} />))}
            {view === 'Inspect' && (inspection ?? (run && <AttemptInspection run={run} />))}
          </div>
          {reading && answerExtras}
        </div>
      </div>
      {reading && answerFooter}
    </>
  );
}
