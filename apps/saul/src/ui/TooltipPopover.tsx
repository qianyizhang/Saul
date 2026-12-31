import { createPortal } from 'react-dom';
import { useOverlay } from './useOverlay';
export function TooltipPopover({
  anchorEl,
  term,
  note,
  id,
  onMouseEnter,
  onMouseLeave,
}: {
  anchorEl: HTMLElement | null;
  term: string;
  note: string;
  id?: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}) {
  const { ref } = useOverlay(note ? anchorEl : null, 'top');
  if (!anchorEl || !note) return null;
  const root = anchorEl.getRootNode();
  return createPortal(
    <div
      ref={ref}
      id={id}
      role="tooltip"
      className="saul-tooltip saul-elevated"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <strong>{term}</strong>
      <p>{note}</p>
    </div>,
    root instanceof ShadowRoot ? root : document.body,
  );
}
