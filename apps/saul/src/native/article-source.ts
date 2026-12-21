import { extractPage, verifyCaptureTab } from '../calls/capture/capture';
import { handleTabCallUnlocked } from './tabs';
import type { TabSnapshot } from '../../shared/protocol/protocol.mts';
import { withTabLock } from './tabs';

function validateUrl(value: string) {
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    value.length > 10000
  )
    throw new Error('Choose a regular HTTP(S) article without URL credentials.');
}
export async function currentDocument(tabId: number, url: string) {
  validateUrl(url);
  await verifyCaptureTab({ tabId, url, title: '' });
  const tab = await chrome.tabs.get(tabId);
  const window = await chrome.windows.get(tab.windowId);
  if (window.incognito || window.type !== 'normal') throw new Error('Regular Chrome windows only.');
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    world: 'ISOLATED',
    func: () => location.href,
  });
  if (!frame?.documentId || frame.result !== url || frame.frameId !== 0)
    throw new Error('Document changed. Refresh the tab list.');
  return frame.documentId;
}
export async function articleFromTab(tabId: number, url: string, documentId: string) {
  if ((await currentDocument(tabId, url)) !== documentId)
    throw new Error('Document changed. Refresh the tab list.');
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    world: 'ISOLATED',
    func: extractPage,
    args: [url],
  });
  if (
    !frame?.result ||
    frame.documentId !== documentId ||
    frame.frameId !== 0 ||
    (await currentDocument(tabId, url)) !== documentId
  )
    throw new Error('Article unavailable or changed. Refresh the tab list.');
  if ('pdf' in frame.result) throw new Error('Article capture supports rendered HTML only.');
  return { ...frame.result, title: (frame.result.title ?? '').slice(0, 1000), url };
}
export async function articleInventory(input: unknown): Promise<TabSnapshot> {
  const snapshot = await withTabLock(() => handleTabCallUnlocked('saul_tabs_list', input));
  const tabs = snapshot.tabs.filter((tab) => {
    try {
      validateUrl(tab.url);
      return true;
    } catch {
      return false;
    }
  });
  const queue = tabs.slice();
  async function worker() {
    for (let tab = queue.shift(); tab; tab = queue.shift()) {
      if (tab.discarded) continue;
      try {
        tab.documentId = await currentDocument(tab.id, tab.url);
      } catch {
        /* An unavailable article has no read handle. */
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  return {
    tabs,
    windows: snapshot.windows
      .filter((w) => tabs.some((t) => t.windowId === w.id))
      .map(({ id, focused }) => ({ id, focused })),
    groups: [],
  };
}
