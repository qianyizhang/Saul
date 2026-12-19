import {
  autoUpdate,
  computePosition,
  flip,
  inline,
  offset,
  shift,
  type Placement,
  type ReferenceElement,
} from '@floating-ui/dom';

export type Point = { x: number; y: number };
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
type Target = Range | HTMLElement | (() => DOMRect | undefined) | Point | Corner;

// Each content script and board runs in its own document. Reserve just the
// permanent controls, so temporarily expanding a list doesn't move the reader.
const reservations = new Set<HTMLElement>();
const placements = new Set<() => void>();
function refresh() {
  for (const update of placements) update();
}

export function reserveBottom(element: HTMLElement | null) {
  if (!element) return;
  reservations.add(element);
  const observer = new ResizeObserver(refresh);
  observer.observe(element, { box: 'border-box' });
  refresh();
  return () => {
    observer.disconnect();
    reservations.delete(element);
    refresh();
  };
}

function bounds(element: HTMLElement, compact: boolean) {
  const root = document.compatMode === 'BackCompat' ? document.body : document.documentElement;
  const style = getComputedStyle(element);
  const gap = Number.parseFloat(style.getPropertyValue('--design-space-sm'));
  const margin = compact ? gap : Number.parseFloat(style.getPropertyValue('--design-space-md'));
  const width = root.clientWidth,
    height = root.clientHeight;
  let bottom = margin;
  for (const control of reservations) {
    if (control.isConnected && control.getClientRects().length)
      bottom = Math.max(bottom, Math.ceil(height - control.getBoundingClientRect().top + gap));
  }
  return { margin, gap, bottom, width, height };
}

function clamp(element: HTMLElement, point: Point, area: ReturnType<typeof bounds>) {
  const { margin, width, height, bottom } = area;
  return {
    x: Math.max(margin, Math.min(point.x, width - element.offsetWidth - margin)),
    y: Math.max(margin, Math.min(point.y, height - element.offsetHeight - bottom)),
  };
}

// Drag gestures already have an animation loop. No second observer or state.
export function placeDragPreview(ghost: HTMLElement, pointer: Point, grab?: Point) {
  const area = bounds(ghost, true);
  const offset = area.gap * 2;
  const point = clamp(
    ghost,
    {
      x: pointer.x - (grab?.x ?? -offset),
      y: pointer.y - (grab?.y ?? -offset),
    },
    area,
  );
  ghost.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
}

/** One placement per mounted overlay. A manual move suspends anchor tracking. */
export function placeOverlay(
  element: HTMLElement,
  target: Target,
  options: {
    preferred?: Placement;
    compact?: boolean;
    onMissing?: (missing: boolean) => void;
  } = {},
) {
  const style = element.style;
  style.position = 'fixed';
  let generation = 0;
  let stopTracking: (() => void) | undefined;
  let manual: Point | Corner | undefined;
  const range = target instanceof Range;
  const anchor = range
    ? {
        getBoundingClientRect: () => target.getBoundingClientRect(),
        getClientRects: () => target.getClientRects(),
        contextElement:
          target.commonAncestorContainer instanceof Element
            ? target.commonAncestorContainer
            : (target.commonAncestorContainer.parentElement ?? undefined),
      }
    : target instanceof HTMLElement
      ? target
      : undefined;

  function apply({ x, y }: Point) {
    style.right = style.bottom = 'auto';
    style.left = `${x}px`;
    style.top = `${y}px`;
  }

  function update() {
    const ticket = ++generation;
    const area = bounds(element, !!options.compact);
    const { margin, gap, bottom, height, width } = area;
    style.maxHeight = `${Math.max(0, height - margin - bottom)}px`;
    const current = manual ?? target;
    if (typeof current === 'string') {
      // CSS follows the edge immediately when the move menu closes or text reflows.
      const right = current.endsWith('right');
      const below = current.startsWith('bottom');
      style.left = right ? 'auto' : `${margin}px`;
      style.right = right ? `${margin}px` : 'auto';
      style.top = below ? 'auto' : `${margin}px`;
      style.bottom = below ? `${bottom}px` : 'auto';
      return;
    }
    if (
      typeof current === 'object' &&
      !(current instanceof Range) &&
      !(current instanceof HTMLElement)
    ) {
      apply(clamp(element, current, area));
      return;
    }
    let reference: ReferenceElement | undefined = anchor;
    if (typeof current === 'function') {
      const rect = current();
      options.onMissing?.(!rect);
      if (!rect) {
        apply(clamp(element, { x: width, y: 0 }, area));
        return;
      }
      reference = { getBoundingClientRect: () => rect };
    }
    if (!reference) return;
    const padding = { top: margin, right: margin, bottom, left: margin };
    void computePosition(reference, element, {
      strategy: 'fixed',
      placement: options.preferred ?? 'bottom-start',
      middleware: [
        range && inline(),
        offset(gap),
        flip({ padding }),
        shift({ padding, crossAxis: true }),
      ],
    }).then((point) => {
      if (generation === ticket) apply(point);
    });
  }

  function trackFixed() {
    const observer = new ResizeObserver(update);
    observer.observe(element, { box: 'border-box' });
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }

  placements.add(update);
  if (anchor) {
    // Keep keyboard menus focusable while Floating UI resolves the first position.
    stopTracking = autoUpdate(anchor, element, update, { animationFrame: range });
  } else {
    const stop = trackFixed();
    if (typeof target === 'function') {
      // An annotation can lose or recover its DOM target as a page changes.
      const observer = new MutationObserver(update);
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      window.addEventListener('scroll', update, true);
      stopTracking = () => {
        stop();
        observer.disconnect();
        window.removeEventListener('scroll', update, true);
      };
    } else stopTracking = stop;
    update();
  }
  return {
    moveTo(next: Point | Corner, from?: Point) {
      if (from && typeof next !== 'string') {
        const fitted = clamp(element, next, bounds(element, !!options.compact));
        if (fitted.x === from.x && fitted.y === from.y) return false;
        next = fitted;
      }
      if (!manual && anchor) {
        stopTracking?.();
        stopTracking = trackFixed();
      }
      manual = next;
      update();
      return true;
    },
    dispose() {
      generation++;
      placements.delete(update);
      stopTracking?.();
    },
  };
}

export function placeNotification(element: HTMLElement | null) {
  if (element) return placeOverlay(element, 'bottom-right').dispose;
}
