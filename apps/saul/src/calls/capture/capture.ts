import { captureErrors } from '../../../shared/model/capture-errors.ts';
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
// Chrome can discard exceptions thrown in the isolated world. Return expected
// failures as data and report them only after rechecking the source document.
type PageExtraction = DigestCapture | { failure: 'navigated' | 'dialog' | 'short' | 'oversize' };

export function requirePageCapture(
  result: PageExtraction | null | undefined,
  purpose: 'call' | 'article',
): DigestCapture {
  const alternative =
    purpose === 'call'
      ? 'For a PDF, open a direct .pdf link or the HTML version and start a new run.'
      : 'Open the full HTML article and try again.';
  if (!result) throw new Error(`${captureErrors.empty} ${alternative}`);
  if (!('failure' in result)) return result;
  switch (result.failure) {
    case 'navigated':
      throw new Error(captureErrors.navigation);
    case 'dialog':
      throw new Error(captureErrors.dialog);
    case 'oversize':
      throw new Error(captureErrors.oversize);
    case 'short':
      throw new Error(`${captureErrors.short} ${alternative}`);
  }
}

// Runs in the isolated page world. It must be self-contained for executeScript.
export function extractPage(expectedUrl: string, fullPage = false): PageExtraction {
  if (location.href !== expectedUrl) return { failure: 'navigated' };
  // Chrome's top-level PDF wrapper exposes an embed, not the document text.
  // Do not follow PDFs embedded alongside an ordinary article.
  if (
    document.contentType === 'application/pdf' ||
    (document.querySelector('embed[type="application/pdf"], object[type="application/pdf"]') &&
      (document.body?.innerText.trim().length || 0) < 100)
  )
    return { pdf: { url: expectedUrl, title: document.title } };
  // Prefer omission when a container hides part of its contents. A partially
  // visible text node can contain both a teaser and the entire hidden article.
  const excluded =
    'input,textarea,select,script,style,template,noscript,iframe,dialog,details:not([open]),[hidden],[inert],[aria-hidden="true"],[role="textbox"],saul-root,saul-annotation-card,saul-share-notice';
  const visible = (el: Element) =>
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const transparent = (color: string) =>
    /^rgba\(.*?,\s*0(?:\.0+)?\)$/.test(color) || /\/\s*0(?:\.0+)?%?\)$/.test(color);
  const eligible = (el: Element) => {
    if (el.matches(excluded) || (el instanceof HTMLElement && el.isContentEditable)) return false;
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible' || style.contentVisibility === 'hidden') return false;
    if (style.display !== 'contents' && !visible(el)) return false;
    if (!el.clientWidth && ['hidden', 'clip'].includes(style.overflowX)) return false;
    if (style.filter.includes('blur(') || style.clipPath !== 'none' || style.clip !== 'auto')
      return false;
    return !(['hidden', 'clip'].includes(style.overflowY) && el.scrollHeight > el.clientHeight);
  };
  if (Array.from(document.querySelectorAll(':modal,[aria-modal="true"]')).some(visible))
    return { failure: 'dialog' };

  const limit = fullPage ? 2 * 1024 * 1024 : 120000;
  const rendered = (root: HTMLElement) => {
    for (let el: Element | null = root; el; el = el.parentElement) {
      if (!eligible(el)) return { text: '', limited: false };
    }
    let remaining = limit + 1;
    const parts: string[] = [];
    const walk = (parent: Element) => {
      const style = getComputedStyle(parent);
      const readable =
        style.fontSize !== '0px' &&
        !transparent(style.color) &&
        !transparent(style.webkitTextFillColor);
      for (const child of parent.childNodes) {
        if (remaining <= 0) return;
        if (child instanceof Text && readable) {
          const part = child.data.slice(0, remaining);
          parts.push(part);
          remaining -= part.length;
        } else if (child instanceof Element && eligible(child)) {
          const display = getComputedStyle(child).display;
          const block =
            child.tagName === 'BR' || (display !== 'contents' && !display.startsWith('inline'));
          if (block) parts.push('\n');
          walk(child);
          if (block) parts.push('\n');
        }
      }
    };
    walk(root);
    const text = parts
      .join('')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();
    return { text, limited: remaining <= 0 };
  };
  const candidates = fullPage
    ? []
    : document.querySelectorAll<HTMLElement>(
        'article, main, [role="main"], .entry-content, .post-content',
      );
  let root = document.body;
  let best = { text: '', limited: false };
  for (const candidate of candidates) {
    const value = rendered(candidate);
    if (value.text.length > best.text.length) {
      best = value;
      root = candidate;
    }
  }
  let { text, limited } = best.text ? best : rendered(root);
  const comments = fullPage
    ? []
    : Array.from(document.querySelectorAll<HTMLElement>('#comments, .commentlist'));
  for (const el of comments) {
    if (
      root.contains(el) ||
      el.contains(root) ||
      comments.some((other) => other !== el && other.contains(el))
    )
      continue;
    const discussion = rendered(el);
    if (discussion.text) {
      text += '\n\nDiscussion:\n' + discussion.text;
      limited ||= discussion.limited;
    }
  }
  if (fullPage && (limited || text.length > limit)) return { failure: 'oversize' };
  if (text.trim().length < 100) return { failure: 'short' };
  const truncated = limited || text.length > limit;
  return {
    title: document.title,
    text: text.slice(0, limit).replace(/[\ud800-\udbff]$/, ''),
    capturedAt: Date.now(),
    truncated,
    coverage: `Best-effort visible ${root === document.body ? 'page' : 'article'} text and loaded discussion only; no video or audio content, linked pages, images, collapsed or unloaded content.${truncated ? ' Capture limited to at most 120,000 characters.' : ''}`,
  };
}
export async function verifyCaptureTab(item: CaptureTabSource) {
  const tab = await chrome.tabs.get(item.tabId);
  if (tab.pendingUrl || tab.incognito || tab.url !== item.url || !/^https?:\/\//.test(item.url))
    throw new Error(captureErrors.changed);
  if (tab.discarded || tab.status !== 'complete') throw new Error(captureErrors.loading);
  return tab;
}
export async function captureTab(item: CaptureTabSource, fullPage = false): Promise<DigestCapture> {
  await verifyCaptureTab(item);
  const pdf = { pdf: { url: item.url, title: item.title } };
  if (/\.pdf$/i.test(new URL(item.url).pathname)) return pdf;
  let result: PageExtraction | undefined;
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: item.tabId },
      func: extractPage,
      args: [item.url, fullPage],
    });
    result = results[0]?.result;
  } catch {
    // Some Chrome versions deny injection into the PDF wrapper. A bounded
    // download may identify an extensionless PDF; HTML is never used as fallback.
    result = { pdf: { ...pdf.pdf, unverified: true } };
  }
  await verifyCaptureTab(item);
  return requirePageCapture(result, 'call');
}
