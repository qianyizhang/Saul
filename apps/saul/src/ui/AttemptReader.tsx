import { ControlLabel } from './ControlLabel';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { RunResult } from '../../shared/protocol/history-types.ts';
import { AttemptInspection } from './InputOutputInspector';
import { RunMetadata } from './RunDetails';

const tabs = ['Answer', 'Details', 'Inspect'] as const;

export function AttemptReader({
  run,
  children,
  contentClassName,
  notices,
  details,
  inspection,
  answerActions,
  answerFooter,
  onTabChange,
}: {
  run?: RunResult;
  children: ReactNode;
  contentClassName?: string;
  notices?: ReactNode;
  details?: ReactNode;
  inspection?: ReactNode;
  answerActions?: ReactNode;
  answerFooter?: ReactNode;
  onTabChange?: (tab: (typeof tabs)[number]) => void;
}) {
  const id = useId();
  const [selected, select] = useState(0);
  const [focused, focus] = useState<number>();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const content = useRef<HTMLDivElement>(null);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + tabs.length - 1) % tabs.length;
        break;
      case 'ArrowRight':
        next = (index + 1) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    buttons.current[next]?.focus();
  }

  const panels = [
    children,
    details ?? (run && <RunMetadata run={run} />),
    inspection ?? (run && <AttemptInspection run={run} />),
  ];
  return (
    <>
      <div
        className="saul-attempt-tabs"
        role="tablist"
        aria-label="Attempt views"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) focus(undefined);
        }}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab}
            ref={(button) => {
              buttons.current[index] = button;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={selected === index}
            tabIndex={(focused ?? selected) === index ? 0 : -1}
            onFocus={() => focus(index)}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => {
              if (selected !== index) {
                content.current?.scrollTo({ top: 0 });
                onTabChange?.(tab);
              }
              select(index);
            }}
          >
            <ControlLabel
              symbol={tab === 'Answer' ? 'answer' : tab === 'Details' ? 'details' : 'inspect'}
              label={tab}
            />
          </button>
        ))}
      </div>
      <div className={contentClassName} ref={content}>
        {notices}
        {tabs.map((tab, index) => (
          <div
            key={tab}
            id={`${id}-panel-${index}`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${index}`}
            hidden={selected !== index}
            className={`saul-attempt-panel${tab === 'Answer' ? ' answer' : ''}`}
            tabIndex={0}
          >
            {(tab !== 'Inspect' || selected === index) && panels[index]}
            {tab === 'Answer' && selected === index && answerActions}
          </div>
        ))}
      </div>
      {selected === 0 && answerFooter}
    </>
  );
}
