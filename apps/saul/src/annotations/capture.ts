import { isRecord } from '../../shared/model/value.mts';
import {
  targetSchema,
  annotationLabelLimit,
  annotationTextLimit,
} from '../../shared/protocol/annotations.ts';
import type { AnnotationTabReply } from './messages';
import { annotationLabels } from './labels';
import { openAnnotationCard, dismissAnnotationCard } from './page-card';
import { annotationMessage } from './client';
import type {
  AnnotationTarget,
  Annotation,
  AnnotationSummary,
} from '../../shared/protocol/annotations.ts';
import tokens from '../../assets/design-tokens.css?inline';
import primitives from '../../assets/primitives.css?inline';
import captureStyles from './annotations.css?inline';

function attachOverlayStyles(root: ShadowRoot) {
  const style = document.createElement('style');
  style.textContent = tokens + primitives + captureStyles;
  root.append(style);
}
export const viewport = () => ({
  width: innerWidth,
  height: innerHeight,
  scrollX,
  scrollY,
  scale: visualViewport?.scale ?? 1,
});
function path(el: Element): string {
  const parts: string[] = [];
  for (let node: Element | null = el; node && parts.length < 15; node = node.parentElement) {
    if (node.id) {
      parts.unshift(`${node.localName}#${CSS.escape(node.id)}`);
      break;
    }
    const siblings = node.parentElement
      ? [...node.parentElement.children].filter((n) => n.localName === node!.localName)
      : [];
    parts.unshift(
      node.localName + (siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(node) + 1})` : ''),
    );
  }
  return parts.join(' > ');
}
function targetFor(
  el: Element,
  kind: AnnotationTarget['kind'],
  rect: DOMRect | { x: number; y: number; width: number; height: number },
  text?: string,
): AnnotationTarget {
  return {
    kind,
    label:
      kind === 'area'
        ? 'Selected browser region'
        : (el.getAttribute('aria-label') || text || el.textContent || el.localName)
            .trim()
            .slice(0, annotationLabelLimit),
    ...(kind !== 'area'
      ? {
          selector: path(el),
          path: el.localName,
          role: el.getAttribute('role') || el.localName,
          nearbyText: (el.parentElement?.textContent ?? '').trim().slice(0, 2000),
        }
      : {}),
    ...(text ? { text: text.slice(0, annotationTextLimit) } : {}),
    frame: 'top document',
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    viewport: viewport(),
  };
}
let capturing = false;
function locate(a: Pick<Annotation, 'url' | 'target'>) {
  const rect = resolveTarget(a);
  if (rect) {
    const el = a.target.selector && document.querySelector(a.target.selector);
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const current = resolveTarget(a);
    if (current && (current.top < 0 || current.bottom > innerHeight))
      window.scrollBy({ top: current.top - innerHeight / 2, behavior: 'instant' });
  }
  return !!rect;
}
function review(
  a: Pick<Annotation, 'id' | 'url' | 'title' | 'target' | 'comment'>,
  editOnOpen = false,
) {
  locate(a);
  openAnnotationCard({
    capture: { id: a.id, url: a.url, title: a.title, target: a.target, comment: a.comment },
    existing: true,
    editOnOpen,
    rect: () => resolveTarget(a),
    locate: () => locate(a),
  });
}
async function captureAnnotation(target: AnnotationTarget) {
  if (capturing) return;
  const capture = {
    id: crypto.randomUUID(),
    url: location.href,
    title: document.title.slice(0, 1000),
    target,
    comment: '',
  };
  if (target.kind !== 'area') {
    openAnnotationCard({
      capture,
      rect: () => resolveTarget(capture),
      locate: () => locate(capture),
      saved: () => showNotice('Comment saved.', capture.id),
    });
    return;
  }
  capturing = true;
  const hosts = [
    ...document.querySelectorAll<HTMLElement>(
      'saul-root,saul-annotation-card,saul-annotation-markers,saul-annotation-notice',
    ),
  ];
  const hidden = hosts.map((h) => h.style.cssText);
  hosts.forEach((h) => h.style.setProperty('display', 'none', 'important'));
  try {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const result = await annotationMessage({ action: 'capture', capture });
    const record = result.records?.[0];
    if (record && location.href === capture.url) review(record, true);
  } catch (e) {
    showNotice((e as Error).message);
  } finally {
    hosts.forEach((h, i) => (h.style.cssText = hidden[i]!));
    capturing = false;
  }
}
export function annotateRange(range: Range) {
  const el =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!el) return;
  const target = targetFor(el, 'text', range.getBoundingClientRect(), range.toString());
  const before = range.cloneRange(),
    after = range.cloneRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  after.selectNodeContents(el);
  after.setStart(range.endContainer, range.endOffset);
  target.quoteContext = {
    before: before.toString().slice(-80),
    after: after.toString().slice(0, 80),
  };
  void captureAnnotation(target);
}
// Annotation notifications live in their own shadow root, outside the reading UI.
let dockClearance: number | undefined;
export function setAnnotationDockClearance(value: number | undefined) {
  dockClearance = value;
  const host = document.querySelector<HTMLElement>('saul-annotation-notice');
  host?.style.setProperty('--saul-dock-clearance', value === undefined ? '' : `${value}px`);
}

function showNotice(text: string, id?: string) {
  document.querySelector('saul-annotation-notice')?.remove();
  const host = document.createElement('saul-annotation-notice');
  if (dockClearance !== undefined)
    host.style.setProperty('--saul-dock-clearance', `${dockClearance}px`);
  const root = host.attachShadow({ mode: 'open' });
  attachOverlayStyles(root);
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.className = 'saul-notice';
  const p = document.createElement('p');
  p.textContent = text;
  box.append(p);
  const actions = document.createElement('div');
  actions.className = 'saul-notice-actions';
  if (id) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'btn primary';
    open.textContent = 'Open annotation';
    open.onclick = () =>
      void annotationMessage({ action: 'open', id }).then(
        () => host.remove(),
        (e) => (p.textContent = String(e)),
      );
    actions.append(open);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn quiet';
  close.textContent = 'Dismiss';
  close.onclick = () => host.remove();
  actions.append(close);
  box.append(actions);
  root.append(box);
  document.documentElement.append(host);
  if (id)
    setTimeout(() => {
      if (!root.activeElement) host.remove();
    }, 5000);
}
function editable(): boolean {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return (
    !!el?.closest('saul-annotation-card,input,textarea,select,[role="textbox"]') ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}
function headingUrl(url: string) {
  const hash = new URL(url).hash;
  if (!hash) return true;
  try {
    const name = decodeURIComponent(hash.slice(1));
    if (!name || /^[!/]/.test(name)) return false;
    const el = document.getElementById(name) ?? document.getElementsByName(name)[0];
    return (
      !!el &&
      (el.matches('h1,h2,h3,h4,h5,h6,[role="heading"]') ||
        !!el.closest('h1,h2,h3,h4,h5,h6,[role="heading"]') ||
        (el.matches('section,article') &&
          !!el.querySelector(
            ':scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > h6',
          )) ||
        (el.matches('a') && !!el.nextElementSibling?.matches('h1,h2,h3,h4,h5,h6')))
    );
  } catch {
    return false;
  }
}
function belongsHere(url: string) {
  return (
    url === location.href ||
    (url.split('#')[0] === location.href.split('#')[0] &&
      headingUrl(url) &&
      headingUrl(location.href))
  );
}
export function resolveTarget(a: Pick<Annotation, 'url' | 'target'>): DOMRect | undefined {
  if (!belongsHere(a.url) || a.target.kind === 'area' || !a.target.selector) return;
  try {
    const matches = document.querySelectorAll(a.target.selector);
    if (matches.length !== 1) return;
    const el = matches[0]!;
    if (a.target.kind === 'text' && a.target.text) {
      const text = el.textContent ?? '',
        exact = a.target.text;
      let start = text.indexOf(exact);
      if (start < 0) return;
      if (text.indexOf(exact, start + 1) >= 0) {
        const context = a.target.quoteContext;
        if (!context) return;
        const full = context.before + exact + context.after;
        const at = text.indexOf(full);
        if (at < 0 || text.indexOf(full, at + 1) >= 0) return;
        start = at + context.before.length;
      }
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null,
        offset = 0;
      const range = document.createRange();
      let begun = false;
      while ((node = walk.nextNode())) {
        const end = offset + (node.textContent?.length ?? 0);
        if (!begun && start < end) {
          range.setStart(node, start - offset);
          begun = true;
        }
        if (begun && start + exact.length <= end) {
          range.setEnd(node, start + exact.length - offset);
          return range.getBoundingClientRect();
        }
        offset = end;
      }
      return;
    }
    if (
      (el.getAttribute('aria-label') || el.textContent || el.localName)
        .trim()
        .slice(0, annotationLabelLimit) !== a.target.label
    )
      return;
    return el.getBoundingClientRect();
  } catch {
    return;
  }
}
let annotationCount = 0;
const countListeners = new Set<() => void>();

function publishAnnotationCount(next: number) {
  if (annotationCount === next) return;
  annotationCount = next;
  for (const listener of countListeners) listener();
}

export function subscribeAnnotationCount(listener: () => void) {
  countListeners.add(listener);
  return () => {
    countListeners.delete(listener);
  };
}

export function getAnnotationCount() {
  return annotationCount;
}

export function openAnnotationIndex() {
  void annotationMessage({ action: 'open' }).catch((e) => showNotice(String(e)));
}

export function installAnnotationCapture() {
  const markers = document.createElement('saul-annotation-markers');
  const markerRoot = markers.attachShadow({ mode: 'open' });
  attachOverlayStyles(markerRoot);
  document.documentElement.append(markers);
  let saved: AnnotationSummary[] = [],
    frame = 0,
    disposed = false;
  const buttons = new Map<string, HTMLButtonElement>();
  const position = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (disposed) return;
      publishAnnotationCount(saved.length);
      const visible = new Set<string>();
      for (const note of saved) {
        if (note.state !== 'open') continue;
        const rect = resolveTarget(note);
        if (
          !rect ||
          rect.bottom < 0 ||
          rect.top > innerHeight ||
          rect.right < 0 ||
          rect.left > innerWidth
        )
          continue;
        visible.add(note.id);
        let button = buttons.get(note.id);
        if (!button) {
          button = document.createElement('button');
          button.type = 'button';
          button.className = 'saul-marker';
          buttons.set(note.id, button);
          markerRoot.append(button);
        }
        button.style.left = Math.max(0, Math.min(innerWidth - 28, rect.right)) + 'px';
        button.style.top = Math.max(0, rect.top) + 'px';
        button.textContent = String(note.number);
        const label = labels.get(note.id)!;
        button.title = label + ' · ' + note.target.label;
        button.setAttribute('aria-label', 'Open annotation ' + label);
        button.onclick = (event) => {
          if (event.isTrusted) review(note);
        };
      }
      for (const [id, button] of buttons)
        if (!visible.has(id)) {
          button.remove();
          buttons.delete(id);
        }
    });
  };
  let labels = new Map<string, string>();
  let version = 0;
  let activeUrl = location.href;
  const refresh = () => {
    const request = ++version;
    if (activeUrl !== location.href) {
      dismissAnnotationCard();
      saved = [];
      position();
      document.querySelector('saul-annotation-notice')?.remove();
      activeUrl = location.href;
    }
    const url = location.href;
    void annotationMessage({ action: 'page-markers' }).then(
      (r) => {
        if (!disposed && request === version && url === location.href) {
          saved = r.records ?? [];
          labels = annotationLabels(saved);
          position();
        }
      },
      () => undefined,
    );
  };
  const observer = new MutationObserver(position);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  addEventListener('scroll', position, { passive: true });
  addEventListener('resize', position);
  addEventListener('popstate', refresh);
  addEventListener('hashchange', refresh);
  refresh();

  let cancel: (() => void) | undefined;
  const start = () => {
    if (editable() || capturing || !/^https?:$/.test(location.protocol)) return;
    cancel?.();
    const previous = document.activeElement;
    const host = document.createElement('saul-annotation-overlay'),
      root = host.attachShadow({ mode: 'open' });
    attachOverlayStyles(root);
    const overlay = document.createElement('div');
    overlay.tabIndex = 0;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Select an annotation target');
    overlay.className = 'saul-overlay';
    const hint = document.createElement('div');
    hint.textContent =
      'Click an element or drag an area. Arrow keys move the target; Enter captures. Escape cancels.';
    hint.className = 'saul-overlay-hint';
    const border = document.createElement('div');
    border.className = 'saul-overlay-box';
    overlay.append(hint, border);
    root.append(overlay);
    document.documentElement.append(host);
    let origin: { x: number; y: number } | undefined,
      selected: Element = document.body,
      rect = selected.getBoundingClientRect(),
      drag = false;
    const draw = (r: typeof rect) =>
      Object.assign(border.style, {
        left: r.x + 'px',
        top: r.y + 'px',
        width: r.width + 'px',
        height: r.height + 'px',
      });
    const pick = (x: number, y: number) => {
      host.style.display = 'none';
      const el = document.elementFromPoint(x, y);
      host.style.display = '';
      return el;
    };
    cancel = () => {
      host.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
      cancel = undefined;
    };
    overlay.onpointerdown = (e) => {
      origin = { x: e.clientX, y: e.clientY };
      selected = pick(e.clientX, e.clientY) ?? document.body;
      rect = selected.getBoundingClientRect();
      overlay.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    };
    overlay.onpointermove = (e) => {
      if (origin) {
        drag = Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 5;
        rect = new DOMRect(
          Math.min(origin.x, e.clientX),
          Math.min(origin.y, e.clientY),
          Math.abs(e.clientX - origin.x),
          Math.abs(e.clientY - origin.y),
        );
      } else {
        selected = pick(e.clientX, e.clientY) ?? document.body;
        rect = selected.getBoundingClientRect();
      }
      draw(rect);
    };
    overlay.onpointerup = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const suppressClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      window.addEventListener('click', suppressClick, true);
      setTimeout(() => window.removeEventListener('click', suppressClick, true), 0);
      const target = targetFor(
        selected,
        drag ? 'area' : 'element',
        drag ? rect : selected.getBoundingClientRect(),
      );
      cancel?.();
      void captureAnnotation(target);
    };
    overlay.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancel?.();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const target = targetFor(selected, 'element', selected.getBoundingClientRect());
        cancel?.();
        void captureAnnotation(target);
        return;
      }
      const next =
        e.key === 'ArrowUp'
          ? selected.parentElement
          : e.key === 'ArrowDown'
            ? selected.firstElementChild
            : e.key === 'ArrowRight'
              ? selected.nextElementSibling
              : e.key === 'ArrowLeft'
                ? selected.previousElementSibling
                : null;
      if (next) {
        e.preventDefault();
        selected = next;
        rect = selected.getBoundingClientRect();
        draw(rect);
      }
    };
    overlay.focus();
    draw(rect);
  };
  const listener = (
    message: unknown,
    _sender: chrome.runtime.MessageSender,
    reply: (
      value: AnnotationTabReply<
        | 'SAUL_ANNOTATION_STATE'
        | 'SAUL_ANNOTATION_URLS'
        | 'SAUL_ANNOTATE'
        | 'SAUL_ANNOTATION_REVIEW'
        | 'SAUL_ANNOTATION_LOCATE'
      >,
    ) => void,
  ) => {
    if (!isRecord(message)) return false;
    if (
      message.type === 'SAUL_ANNOTATION_URLS' &&
      typeof message.url === 'string' &&
      Array.isArray(message.urls) &&
      message.urls.every((url: unknown): url is string => typeof url === 'string')
    )
      reply({
        urls: message.url === location.href ? message.urls.filter(belongsHere) : [],
      } satisfies AnnotationTabReply<'SAUL_ANNOTATION_URLS'>);
    if (message.type === 'SAUL_ANNOTATIONS_CHANGED') refresh();
    if (message.type === 'SAUL_ANNOTATE') {
      start();
      reply({} satisfies AnnotationTabReply<'SAUL_ANNOTATE'>);
    }
    if (message.type === 'SAUL_ANNOTATION_STATE')
      reply(
        JSON.stringify({
          url: location.href,
          viewport: viewport(),
        }) satisfies AnnotationTabReply<'SAUL_ANNOTATION_STATE'>,
      );
    if (message.type === 'SAUL_ANNOTATION_REVIEW' || message.type === 'SAUL_ANNOTATION_LOCATE') {
      const annotation = message.annotation;
      if (!isRecord(annotation) || typeof annotation.url !== 'string') return false;
      const target = targetSchema.safeParse(annotation.target);
      if (!target.success) return false;
      const anchor = { url: annotation.url, target: target.data };
      if (message.type === 'SAUL_ANNOTATION_LOCATE') {
        reply({ available: locate(anchor) } satisfies AnnotationTabReply<'SAUL_ANNOTATION_LOCATE'>);
      } else if (
        typeof annotation.id === 'string' &&
        typeof annotation.title === 'string' &&
        typeof annotation.comment === 'string'
      ) {
        const available = belongsHere(anchor.url) && Boolean(resolveTarget(anchor));
        if (available)
          review({
            ...anchor,
            id: annotation.id,
            title: annotation.title,
            comment: annotation.comment,
          });
        reply({ available } satisfies AnnotationTabReply<'SAUL_ANNOTATION_REVIEW'>);
      }
    }
    return false;
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => {
    disposed = true;
    publishAnnotationCount(0);
    dismissAnnotationCard();
    cancelAnimationFrame(frame);
    observer.disconnect();
    markers.remove();
    removeEventListener('scroll', position);
    removeEventListener('resize', position);
    removeEventListener('popstate', refresh);
    removeEventListener('hashchange', refresh);
    cancel?.();
    chrome.runtime.onMessage.removeListener(listener);
  };
}
