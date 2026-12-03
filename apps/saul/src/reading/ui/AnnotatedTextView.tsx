import { useId, useState } from 'react';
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
              const el = e.currentTarget;
              setTerm((current) =>
                current?.pinned ? current : { el, id: seg.id, term: seg.term, note: seg.note },
              );
            }}
            onMouseLeave={() => setTerm((current) => (current?.pinned ? current : null))}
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
            onKeyDown={(e) => {
              if (e.key === 'Escape' && term) {
                e.stopPropagation();
                setTerm(null);
              }
            }}
            className={`reading-term ${seg.complete ? '' : 'pulse'}`}
          >
            {seg.term || '…'}
          </button>
        ),
      )}
      {isStreaming && <span aria-hidden="true" className="reading-caret pulse" />}
      {term && (
        <TooltipPopover id={tooltipId} anchorEl={term.el} term={term.term} note={term.note} />
      )}
    </div>
  );
}
