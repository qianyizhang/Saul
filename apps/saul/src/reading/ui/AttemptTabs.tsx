import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { RunResult } from '../../../shared/protocol/history-types.ts';
import { AttemptInspection } from '../../ui/InputOutputInspector';
import { RunMetadata } from '../../ui/RunDetails';

const tabs = ['Answer', 'Details', 'Inspect'] as const;

export function AttemptTabs({
  run,
  children,
  contentClassName,
  notices,
  actions,
  answerFooter,
}: {
  run: RunResult;
  children: ReactNode;
  contentClassName?: string;
  notices?: ReactNode;
  actions?: ReactNode;
  answerFooter?: ReactNode;
}) {
  const id = useId();
  const [selected, select] = useState(0);
  const [focused, focus] = useState<number>();
  const [inspected, setInspected] = useState(false);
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
    <RunMetadata run={run} />,
    inspected && <AttemptInspection run={run} />,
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
              if (tab === 'Inspect') setInspected(true);
              if (selected !== index) content.current?.scrollTo({ top: 0 });
              select(index);
            }}
          >
            {tab}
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
            {panels[index]}
          </div>
        ))}
        {actions}
      </div>
      {selected === 0 && answerFooter}
    </>
  );
}
