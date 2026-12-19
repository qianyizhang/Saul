import { useLayoutEffect, useRef } from 'react';
import { placeOverlay, type Point, type Corner } from '../../browser/viewport.ts';

// Keep manual placement across source detachment. Passing null returns to the anchor.
export function useOverlay(
  anchor: Range | HTMLElement | null,
  preferred: 'bottom-start' | 'bottom-end' | 'top',
) {
  const ref = useRef<HTMLDivElement>(null);
  const manual = useRef<Point | Corner | null>(null);
  const placement = useRef<ReturnType<typeof placeOverlay>>(undefined);
  function attach() {
    placement.current?.dispose();
    if (ref.current)
      placement.current = placeOverlay(ref.current, manual.current ?? anchor ?? 'bottom-right', {
        preferred,
      });
  }
  useLayoutEffect(() => {
    attach();
    return () => {
      placement.current?.dispose();
      placement.current = undefined;
    };
  }, [anchor, preferred]);
  function moveTo(next: Point | Corner | null, from?: Point) {
    if (next && !placement.current?.moveTo(next, from)) return false;
    manual.current = next;
    if (!next) attach();
    return true;
  }
  return { ref, moveTo };
}
