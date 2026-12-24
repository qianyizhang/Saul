import { placeOverlay } from './viewport.ts';

/** One hint at a time, scoped to the extension document or reading shadow root. */
export function installControlHints(root: Document | ShadowRoot) {
  const tip = document.createElement('div');
  tip.className = 'control-hint';
  tip.setAttribute('role', 'tooltip');
  tip.popover = 'manual';
  (root instanceof Document ? root.body : root).append(tip);

  let owner: HTMLElement | undefined;
  let timer: number | undefined;
  let placement: ReturnType<typeof placeOverlay> | undefined;
  const observer = new ResizeObserver(() => {
    if (!owner?.getClientRects().length) hide();
  });
  function hide() {
    clearTimeout(timer);
    observer.disconnect();
    placement?.dispose();
    placement = undefined;
    owner = undefined;
    if (tip.matches(':popover-open')) tip.hidePopover();
  }
  function enter(event: Event) {
    if (!(event.target instanceof Element)) return;
    if (tip.contains(event.target)) {
      clearTimeout(timer);
      return;
    }
    const control = event.target.closest<HTMLElement>('button, a, summary, label');
    if (!control) return;
    if (control === owner) {
      if (placement) clearTimeout(timer);
      return;
    }
    if (control.querySelector('.control-label.labeled')) return;
    const icon = control.querySelector<HTMLElement>('[data-control-name], [data-control-icon]');
    if (!icon || !icon.getClientRects().length) return;
    const name = control.getAttribute('aria-label') || icon.dataset.controlName || control.title;
    if (!name || (event.type === 'pointerover' && control.title)) return;
    if (event.type === 'focusin' && !event.target.matches(':focus-visible')) return;
    hide();
    owner = control;
    timer = window.setTimeout(() => {
      if (!control.isConnected || !control.getClientRects().length) return hide();
      tip.textContent = name;
      tip.showPopover();
      placement = placeOverlay(tip, control, { preferred: 'top', compact: true });
      observer.observe(control);
    }, 350);
  }
  function leave(event: Event) {
    if (!owner) return;
    const next = event instanceof MouseEvent ? event.relatedTarget : null;
    if (next instanceof Node && (owner.contains(next) || tip.contains(next))) return;
    clearTimeout(timer);
    if (placement && event.type === 'pointerout') timer = window.setTimeout(hide, 140);
    else hide();
  }
  function escape(event: Event) {
    if (!(event instanceof KeyboardEvent) || event.key !== 'Escape') return;
    if (placement) {
      event.preventDefault();
      event.stopPropagation();
    }
    hide();
  }
  const events = new AbortController();
  const options = { signal: events.signal, capture: true };
  root.addEventListener('pointerover', enter, options);
  root.addEventListener('focusin', enter, options);
  root.addEventListener('pointerout', leave, options);
  root.addEventListener('focusout', hide, options);
  root.addEventListener('keydown', escape, options);
  root.addEventListener('click', hide, options);
  root.addEventListener('scroll', hide, options);
  window.addEventListener('blur', hide, options);
  return () => {
    events.abort();
    hide();
    tip.remove();
  };
}
