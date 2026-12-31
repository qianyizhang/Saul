import { useEffect, useId, useRef, useState } from 'react';
import type { TagSegment } from '../../../shared/model/reading.ts';
import { TooltipPopover } from '../../ui/TooltipPopover';
export function AnnotatedTextView({
  segments,
  isStreaming,
}: {
  segments: TagSegment[];
  isStreaming?: boolean;
}) {
  const [term, setTerm] = useState<{
    el: HTMLElement;
    id: string;
    term: string;
    note: string;
    pinned?: boolean;
  } | null>(null);
  const tooltipId = useId();
  const pendingClose = useRef<number | undefined>(undefined);
  function keepOpen() {
    window.clearTimeout(pendingClose.current);
  }
  function leave() {
    keepOpen();
    if (!term || term.pinned || term.el.matches(':focus')) return;
    // Leave time to cross the gap between the term and its portalled note.
    pendingClose.current = window.setTimeout(() => {
      setTerm((current) => (current === term ? null : current));
    }, 250);
  }
  useEffect(() => {
    if (!term) return;
    const anchor = term.el;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.repeat || event.defaultPrevented)
        return;
      if (!anchor.getClientRects().length) return;
      event.preventDefault();
      event.stopPropagation();
      setTerm(null);
    }
    // Hover leaves keyboard focus outside the term, sometimes on the host page.
    document.addEventListener('keydown', escape, true);
    return () => {
      keepOpen();
      document.removeEventListener('keydown', escape, true);
    };
  }, [term]);
  return (
    <div className="saul-reading">
      {segments.map((seg) =>
        seg.type === 'text' ? (
          <span key={seg.id}>{seg.text}</span>
        ) : (
          <button
            type="button"
            key={seg.id}
            aria-describedby={term?.id === seg.id ? tooltipId : undefined}
            onMouseEnter={(e) => {
              keepOpen();
              const el = e.currentTarget;
              setTerm((current) =>
                current?.pinned ? current : { el, id: seg.id, term: seg.term, note: seg.note },
              );
            }}
            onMouseLeave={leave}
            onFocus={(e) =>
              setTerm({ el: e.currentTarget, id: seg.id, term: seg.term, note: seg.note })
            }
            onBlur={() => setTerm((current) => (current?.pinned ? current : null))}
            onClick={(e) => {
              const el = e.currentTarget;
              setTerm((current) =>
                current?.id === seg.id && current.pinned
                  ? null
                  : {
                      el,
                      id: seg.id,
                      term: seg.term,
                      note: seg.note,
                      pinned: true,
                    },
              );
            }}
            className={`reading-term ${seg.complete ? '' : 'pulse'}`}
          >
            {seg.term || '…'}
          </button>
        ),
      )}
      {isStreaming && <span aria-hidden="true" className="reading-caret pulse" />}
      {term && (
        <TooltipPopover
          id={tooltipId}
          anchorEl={term.el}
          term={term.term}
          note={term.note}
          onMouseEnter={keepOpen}
          onMouseLeave={leave}
        />
      )}
    </div>
  );
}
