import type { Corner, Point } from '../../../browser/viewport.ts';
import { useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { useOverlay } from '../../ui/useOverlay';

const arrowStep = 16;
const dragThreshold = 4;
const arrowMoves: Readonly<Record<string, Point | undefined>> = {
  ArrowLeft: { x: -arrowStep, y: 0 },
  ArrowRight: { x: arrowStep, y: 0 },
  ArrowUp: { x: 0, y: -arrowStep },
  ArrowDown: { x: 0, y: arrowStep },
};

export function useExplanationPosition(range: Range | null) {
  const { ref, moveTo } = useOverlay(range, 'bottom-start');
  const [moved, setMoved] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const gesture = useRef<{ pointerId: number; start: Point; origin: Point; moved: boolean }>(
    undefined,
  );
  const suppressClick = useRef(false);
  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || !ref.current) return;
    const { x, y } = ref.current.getBoundingClientRect();
    suppressClick.current = false;
    gesture.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: { x, y },
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const card = ref.current;
    const drag = gesture.current;
    if (!card || !drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.start.x;
    const dy = event.clientY - drag.start.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < dragThreshold) return;
      drag.moved = true;
      suppressClick.current = true;
      setDragging(true);
      setAnnouncement('');
    }
    moveTo({ x: drag.origin.x + dx, y: drag.origin.y + dy });
    setMoved(true);
  }

  function onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    gesture.current = undefined;
    if (!drag.moved) return;
    setDragging(false);
    setAnnouncement('Explanation moved');
  }

  function onClickCapture(event: MouseEvent<HTMLButtonElement>) {
    if (suppressClick.current && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
    }
    suppressClick.current = false;
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    const step = arrowMoves[event.key];
    const card = ref.current;
    if (!step || !card) return;
    event.preventDefault();
    const { x, y } = card.getBoundingClientRect();
    if (!moveTo({ x: x + step.x, y: y + step.y }, { x, y })) return;
    setMoved(true);
    setAnnouncement(`Explanation moved ${event.key.slice(5).toLowerCase()}`);
  }

  function moveToCorner(corner: Corner) {
    moveTo(corner);
    setMoved(true);
    setAnnouncement(`Explanation moved to ${corner.replace('-', ' ')}`);
  }

  function reset() {
    moveTo(null);
    setMoved(false);
    setAnnouncement(range ? 'Explanation returned to the text' : 'Explanation position reset');
  }

  return {
    ref,
    moved,
    dragging,
    announcement,
    moveToCorner,
    reset,
    handle: { onPointerDown, onPointerMove, onLostPointerCapture, onClickCapture, onKeyDown },
  };
}
