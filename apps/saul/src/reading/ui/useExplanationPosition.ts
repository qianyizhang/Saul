import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { useAnchoredPosition } from '../../ui/useAnchoredPosition';

type Point = { x: number; y: number };
type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
const viewportPadding = 12;
const dockClearance = 76;
const arrowStep = 16;
const arrowMoves: Readonly<Record<string, Point | undefined>> = {
  ArrowLeft: { x: -arrowStep, y: 0 },
  ArrowRight: { x: arrowStep, y: 0 },
  ArrowUp: { x: 0, y: -arrowStep },
  ArrowDown: { x: 0, y: arrowStep },
};

function clampToViewport(card: HTMLElement, { x, y }: Point): Point {
  const viewport = document.compatMode === 'BackCompat' ? document.body : document.documentElement;
  const maxX = viewport.clientWidth - card.offsetWidth - viewportPadding;
  const maxY = viewport.clientHeight - card.offsetHeight - dockClearance;
  return {
    x: Math.max(viewportPadding, Math.min(x, maxX)),
    y: Math.max(viewportPadding, Math.min(y, maxY)),
  };
}

export function useExplanationPosition(range: Range | null) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Point | Corner>();
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const gesture = useRef<{ pointerId: number; start: Point; origin: Point; moved: boolean }>(
    undefined,
  );
  const suppressClick = useRef(false);
  const anchored = useAnchoredPosition(
    position === undefined ? range : null,
    ref,
    'bottom-start',
    dockClearance,
  );
  const freePosition = typeof position === 'object';

  useEffect(() => {
    const card = ref.current;
    if (!freePosition || !card) return;
    const clamp = () => {
      setPosition((current) => {
        if (typeof current !== 'object') return current;
        const next = clampToViewport(card, current);
        return next.x === current.x && next.y === current.y ? current : next;
      });
    };
    const observer = new ResizeObserver(clamp);
    observer.observe(card, { box: 'border-box' });
    window.addEventListener('resize', clamp);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', clamp);
    };
  }, [freePosition]);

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
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      suppressClick.current = true;
      setDragging(true);
      setAnnouncement('');
    }
    setPosition(clampToViewport(card, { x: drag.origin.x + dx, y: drag.origin.y + dy }));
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
    const next = clampToViewport(card, { x: x + step.x, y: y + step.y });
    if (next.x === x && next.y === y) return;
    setPosition(next);
    setAnnouncement(`Explanation moved ${event.key.slice(5).toLowerCase()}`);
  }

  function moveToCorner(corner: Corner) {
    setPosition(corner);
    setAnnouncement(`Explanation moved to ${corner.replace('-', ' ')}`);
  }

  function reset() {
    setPosition(undefined);
    setAnnouncement(range ? 'Explanation returned to the text' : 'Explanation position reset');
  }

  const fixed = { position: 'fixed' as const, zIndex: anchored.zIndex };
  let style: CSSProperties = range
    ? anchored
    : { ...fixed, right: viewportPadding, bottom: dockClearance };
  if (typeof position === 'string') {
    style = {
      ...fixed,
      [position.endsWith('right') ? 'right' : 'left']: viewportPadding,
      ...(position.startsWith('bottom') ? { bottom: dockClearance } : { top: viewportPadding }),
    };
  } else if (position) {
    style = { ...fixed, left: position.x, top: position.y };
  }

  return {
    ref,
    style: { ...style, maxHeight: `calc(100% - ${viewportPadding + dockClearance}px)` },
    moved: position !== undefined,
    dragging,
    announcement,
    moveToCorner,
    reset,
    handle: { onPointerDown, onPointerMove, onLostPointerCapture, onClickCapture, onKeyDown },
  };
}
