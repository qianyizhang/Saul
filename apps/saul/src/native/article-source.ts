import { extractPage, requirePageCapture, verifyCaptureTab } from '../calls/capture/capture';
import { handleTabCallUnlocked, withTabLock } from './tabs';
import type { TabSnapshot } from '../../shared/protocol/protocol.mts';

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
  const tab = await verifyCaptureTab({ tabId, url, title: '' });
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
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    world: 'ISOLATED',
    func: extractPage,
    args: [url],
  });
  if (
    frame?.documentId !== documentId ||
    frame.frameId !== 0 ||
    (await currentDocument(tabId, url)) !== documentId
  )
    throw new Error('Article unavailable or changed. Refresh the tab list.');
  const article = requirePageCapture(frame.result, 'article');
  if ('pdf' in article) throw new Error('Article capture supports rendered HTML only.');
  return { ...article, title: (article.title ?? '').slice(0, 1000), url };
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
  return {
    tabs,
    windows: snapshot.windows
      .filter((w) => tabs.some((t) => t.windowId === w.id))
      .map(({ id, focused }) => ({ id, focused })),
    groups: [],
  };
}
