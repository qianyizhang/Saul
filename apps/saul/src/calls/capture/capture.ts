import { getWindowLabels } from '../../native/window-labels';
import type { DigestBatch, DigestCapture } from '../../../shared/model/call-batch.ts';
import type { CaptureTabSource } from '../messages';

export type CallSources = Pick<DigestBatch, 'windowId' | 'windowTitle' | 'items'>;
export async function readCallSources(tabIds: number[]): Promise<CallSources> {
  const tabs = await Promise.all(tabIds.map((id) => chrome.tabs.get(id)));
  const windowIds = [...new Set(tabs.map((t) => t.windowId))];
  for (const windowId of windowIds) {
    const window = await chrome.windows.get(windowId);
    if (window.incognito || window.type !== 'normal')
      throw new Error('Choose tabs in regular browser windows.');
  }
  if (!tabs.length) throw new Error('Select tabs to summarize.');
  const labels = await getWindowLabels();
  const windows = (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter(
    (w) => !w.incognito,
  );
  const windowName = (id: number) =>
    labels[id] || 'Window ' + (windows.findIndex((w) => w.id === id) + 1);
  return {
    windowId: windowIds[0]!,
    windowTitle:
      windowIds.length === 1 ? windowName(windowIds[0]!) : tabs.length + ' selected tabs',
    items: tabs.map((tab, index) => ({
      index,
      tabId: tab.id!,
      windowId: tab.windowId,
      windowTitle: windowName(tab.windowId),
      title: tab.title || 'Untitled tab',
      url: tab.url || '',
      raw: '',
      status: !tab.incognito && /^https?:\/\//.test(tab.url || '') ? 'queued' : 'skipped',
      ...(!/^https?:\/\//.test(tab.url || '') || tab.incognito
        ? { error: 'Only regular HTTP(S) pages can be summarized.' }
        : {}),
    })),
  };
}
// Runs in the isolated page world. It must be self-contained for executeScript.
export function extractPage(expectedUrl: string): DigestCapture {
  if (location.href !== expectedUrl)
    throw new Error('The tab navigated. Start a new summary for its current page.');
  // Chrome's top-level PDF wrapper exposes an embed, not the document text.
  // Do not follow PDFs embedded alongside an ordinary article.
  if (
    document.contentType === 'application/pdf' ||
    (document.querySelector('embed[type="application/pdf"], object[type="application/pdf"]') &&
      (document.body?.innerText.trim().length || 0) < 100)
  )
    return { pdf: { url: expectedUrl, title: document.title } };
  // Never ask innerText of a hidden root: browsers can return its full textContent.
  const excluded =
    'input,textarea,select,script,style,template,noscript,[contenteditable],[hidden],[inert],[aria-hidden="true"],saul-root,saul-annotation-card,[role="textbox"]';
  // Computed text colors can be transparent regardless of the RGB components.
  const transparent = (color: string) =>
    /^rgba\(.*?,\s*0(?:\.0+)?\)$/.test(color) || /\/\s*0(?:\.0+)?%?\)$/.test(color);
  const eligible = (el: Element) => {
    const style = getComputedStyle(el);
    if (
      el.matches(excluded) ||
      style.visibility !== 'visible' ||
      style.display === 'none' ||
      style.contentVisibility === 'hidden' ||
      Number(style.opacity) === 0 ||
      style.filter.includes('blur(') ||
      style.clipPath !== 'none' ||
      style.clip !== 'auto'
    )
      return false;
    return style.display === 'contents' || el.getClientRects().length > 0;
  };
  const visibleRoot = (el: Element) => {
    for (let e: Element | null = el; e; e = e.parentElement) if (!eligible(e)) return false;
    return true;
  };
  let limited = false;
  const rendered = (el: HTMLElement) => {
    if (!visibleRoot(el)) return '';
    let remaining = 120001;
    const parts: string[] = [];
    const range = document.createRange();
    const bounds = (parent: Element, clip?: DOMRect) => {
      const style = getComputedStyle(parent);
      if (
        ['hidden', 'clip'].includes(style.overflowY) ||
        ['hidden', 'clip'].includes(style.overflowX)
      ) {
        const rect = parent.getBoundingClientRect();
        clip = clip
          ? DOMRect.fromRect({
              x: Math.max(rect.x, clip.x),
              y: Math.max(rect.y, clip.y),
              width: Math.min(rect.right, clip.right) - Math.max(rect.x, clip.x),
              height: Math.min(rect.bottom, clip.bottom) - Math.max(rect.y, clip.y),
            })
          : rect;
      }
      return clip;
    };
    const walk = (parent: Element, inherited: DOMRect | undefined, depth: number) => {
      if (depth > 128) {
        limited = true;
        return;
      }
      const clip = bounds(parent, inherited);
      if (clip && (clip.width <= 0 || clip.height <= 0)) return;
      const style = getComputedStyle(parent);
      for (const child of parent.childNodes) {
        if (remaining <= 0) {
          limited = true;
          break;
        }
        if (child instanceof Element) {
          if (!eligible(child)) continue;
          const block =
            child.tagName === 'BR' ||
            !['contents', 'inline'].includes(getComputedStyle(child).display);
          if (block) parts.push('\n');
          walk(child, clip, depth + 1);
          if (block) parts.push('\n');
        } else if (child instanceof Text) {
          if (
            style.fontSize === '0px' ||
            transparent(style.color) ||
            transparent(style.webkitTextFillColor)
          )
            continue;
          range.selectNodeContents(child);
          const rects = Array.from(range.getClientRects());
          if (
            !rects.length ||
            rects.some(
              (r) =>
                r.right <= 0 ||
                r.height <= 0 ||
                r.left >= document.documentElement.scrollWidth ||
                r.bottom + scrollY <= 0 ||
                (clip &&
                  (r.bottom <= clip.top ||
                    r.top >= clip.bottom ||
                    r.left >= clip.right ||
                    r.right <= clip.left)),
            )
          )
            continue;
          if (child.length > remaining) limited = true;
          const chunk = child.data.slice(0, remaining);
          parts.push(chunk);
          remaining -= chunk.length;
        }
      }
    };
    let outer: DOMRect | undefined;
    for (let e = el.parentElement; e; e = e.parentElement) {
      outer = bounds(e, outer);
      if (outer && (outer.width <= 0 || outer.height <= 0)) return '';
    }
    walk(el, outer, 0);
    return parts
      .join('')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();
  };
  if (Array.from(document.querySelectorAll('dialog[open],[aria-modal="true"]')).some(visibleRoot))
    throw new Error('Dismiss the open dialog before capturing the article.');
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'article, main, [role="main"], .entry-content, .post-content',
    ),
  );
  let root = document.body;
  let text = '';
  for (const candidate of candidates) {
    const value = rendered(candidate);
    if (value.length > text.length) {
      text = value;
      root = candidate;
    }
  }
  if (!text) {
    root = document.body;
    text = rendered(root);
  }
  const comments = Array.from(document.querySelectorAll<HTMLElement>('#comments, .commentlist'));
  for (const el of comments) {
    if (
      root.contains(el) ||
      el.contains(root) ||
      comments.some((other) => other !== el && other.contains(el))
    )
      continue;
    const discussion = rendered(el);
    if (discussion) text += '\n\nDiscussion:\n' + discussion;
  }
  if (text.trim().length < 100)
    throw new Error('Not enough readable text. Load the page and try a new summary.');
  const truncated = limited || text.length > 120000;
  return {
    title: document.title,
    text: text.slice(0, 120000).replace(/[\ud800-\udbff]$/, ''),
    capturedAt: Date.now(),
    truncated,
    coverage: `Visible ${root === document.body ? 'page' : 'article'} text and loaded discussion only; no video or audio content, linked pages, images, collapsed or unloaded content.${truncated ? ' Capture limited to at most 120,000 characters.' : ''}`,
  };
}
export async function verifyCaptureTab(item: CaptureTabSource): Promise<void> {
  const tab = await chrome.tabs.get(item.tabId);
  if (tab.pendingUrl || tab.incognito || tab.url !== item.url || !/^https?:\/\//.test(item.url))
    throw new Error('Source tab changed or is unavailable. Start a new summary.');
  if (tab.discarded || tab.status !== 'complete')
    throw new Error('Tab is unloaded or still loading. Load it, then retry.');
}
export async function captureTab(item: CaptureTabSource): Promise<DigestCapture> {
  await verifyCaptureTab(item);
  const pdf = { pdf: { url: item.url, title: item.title } };
  if (/\.pdf$/i.test(new URL(item.url).pathname)) return pdf;
  let result: DigestCapture | undefined;
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: item.tabId },
      func: extractPage,
      args: [item.url],
    });
    result = results[0]?.result;
  } catch {
    // Some Chrome versions deny injection into the PDF wrapper. A bounded
    // download may identify an extensionless PDF; HTML is never used as fallback.
    result = { pdf: { ...pdf.pdf, unverified: true } };
  }
  await verifyCaptureTab(item);
  if (!result) throw new Error('Page text could not be read.');
  return result;
}
