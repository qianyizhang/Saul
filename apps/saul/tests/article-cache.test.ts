import { afterEach, it, expect, vi } from 'vitest';
import {
  CACHE_KEY,
  saveArticle,
  readArticle,
  listShares,
  sweep,
} from '../src/native/article-cache';
import { currentDocument, articleFromTab, articleInventory } from '../src/native/article-source';

const alpha = { id: crypto.randomUUID(), revision: crypto.randomUUID() };
const beta = { id: crypto.randomUUID(), revision: crypto.randomUUID() };
function storage() {
  vi.useFakeTimers();
  const data: Record<string, unknown> = { other: 'reserved' };
  const session = {
    setAccessLevel: vi.fn(async () => {}),
    get: vi.fn(async () => structuredClone(data)),
    set: vi.fn(async (value: Record<string, unknown>) => {
      Object.assign(data, structuredClone(value));
    }),
    remove: vi.fn(async (key: string) => {
      delete data[key];
    }),
  };
  vi.stubGlobal('chrome', { storage: { session } });
  return { data, session };
}
function article(title = 'source', text = '界🎨\n"'.repeat(5000)) {
  return {
    title,
    text,
    url: 'https://fixture.invalid/',
    capturedAt: Date.now(),
    truncated: false,
    coverage: 'fixture',
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('does not extend the 30-minute lease or mix a cursor with another recipient or grant', async () => {
  const { data } = storage();
  const original = article();
  const { first } = await saveArticle(alpha, original, true);
  expect(first.cursor).toBeTruthy();
  const [share] = await listShares(alpha);
  expect(await listShares(beta)).toEqual([]);
  await expect(readArticle(beta, { shareId: share!.shareId })).rejects.toThrow(/expired/);
  await expect(
    readArticle({ ...alpha, revision: crypto.randomUUID() }, { cursor: first.cursor }),
  ).rejects.toThrow(/expired/);
  vi.advanceTimersByTime(1799999);
  const last = await readArticle(alpha, { cursor: first.cursor });
  expect(first.text + last.text).toBe(original.text);
  vi.advanceTimersByTime(1);
  await expect(readArticle(alpha, { cursor: first.cursor })).rejects.toThrow(/expired/);
  await sweep();
  expect(data).toEqual({ other: 'reserved' });
});
it('evicts in insertion order even for simultaneous saves and never rewrites on read', async () => {
  const { data, session } = storage();
  const saves = await Promise.all(
    Array.from({ length: 8 }, (_, i) => saveArticle(alpha, article(String(i), 'article'), true)),
  );
  const oldest = saves[0]!.shareId;
  await readArticle(alpha, { shareId: oldest });
  expect(await listShares(alpha)).toHaveLength(8);
  await sweep();
  expect(session.set).toHaveBeenCalledTimes(8);
  await saveArticle(beta, article('recent', 'text'), true);
  await expect(readArticle(alpha, { shareId: oldest })).rejects.toThrow(/expired/);
  expect((await listShares(alpha)).map((row) => row.title)).toEqual([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
  ]);
  await sweep({ owner: alpha.id });
  expect(await listShares(beta)).toHaveLength(1);
  expect(data.other).toBe('reserved');
});
it('propagates failed session writes without dropping older captures or poisoning later saves', async () => {
  const { session } = storage();
  await saveArticle(alpha, article('original', 'text'), true);
  const kept = await listShares(alpha);
  session.set.mockRejectedValueOnce(new Error('quota exceeded'));
  await expect(saveArticle(alpha, article('new', 'short'), true)).rejects.toThrow(/quota/);
  expect(await listShares(alpha)).toEqual(kept);
  await saveArticle(alpha, article('retry', 'short'), true);
  expect(await listShares(alpha)).toHaveLength(2);
});
it('fails closed before reading storage, and treats lost session state as expiration', async () => {
  const { data, session } = storage();
  session.setAccessLevel.mockRejectedValueOnce(new Error('not restricted'));
  await expect(saveArticle(alpha, article(), true)).rejects.toThrow(/restricted/);
  expect(session.get).not.toHaveBeenCalled();
  const { first } = await saveArticle(alpha, article(), false);
  expect(await listShares(alpha)).toEqual([]);
  delete data[CACHE_KEY];
  await expect(readArticle(alpha, { cursor: first.cursor })).rejects.toThrow(/expired/);
});
it('blocks navigating, private and credential-bearing sources before script injection', async () => {
  const executeScript = vi.fn();
  const url = 'https://example.com/';
  for (const overrides of [
    { pendingUrl: url },
    { incognito: true },
    { discarded: true },
    { url: 'https://user:pass@example.com/' },
  ]) {
    const tab = { url, status: 'complete', ...overrides };
    vi.stubGlobal('chrome', { tabs: { get: async () => tab }, scripting: { executeScript } });
    await expect(currentDocument(1, tab.url)).rejects.toThrow();
  }
  expect(executeScript).not.toHaveBeenCalled();
});

it('rejects a same-URL document replacement during extraction', async () => {
  const url = 'https://fixture.invalid/';
  const executeScript = vi
    .fn()
    .mockResolvedValueOnce([{ frameId: 0, documentId: 'before', result: article() }])
    .mockResolvedValueOnce([{ frameId: 0, documentId: 'after', result: url }]);
  vi.stubGlobal('chrome', {
    tabs: { get: async () => ({ url, status: 'complete', windowId: 1 }) },
    windows: { get: async () => ({ type: 'normal' }) },
    scripting: { executeScript },
  });
  await expect(articleFromTab(2, url, 'before')).rejects.toThrow(/changed/);
});

it('rejects short article captures with HTML guidance after verifying the document', async () => {
  const url = 'https://fixture.invalid/';
  const frame = { frameId: 0, documentId: 'same' };
  const executeScript = vi
    .fn()
    .mockResolvedValueOnce([{ ...frame, result: { failure: 'short' } }])
    .mockResolvedValueOnce([{ ...frame, result: url }]);
  vi.stubGlobal('chrome', {
    tabs: { get: async () => ({ url, status: 'complete', windowId: 1 }) },
    windows: { get: async () => ({ type: 'normal' }) },
    scripting: { executeScript },
  });
  await expect(articleFromTab(2, url, 'same')).rejects.toThrow(/Open the full HTML article/);
  expect(executeScript).toHaveBeenCalledTimes(2);
});

it('lists regular web metadata without touching individual tabs', async () => {
  const browserWindow = { id: 1, type: 'normal', focused: true };
  const get = vi.fn(),
    executeScript = vi.fn();
  vi.stubGlobal('chrome', {
    windows: {
      get: async () => browserWindow,
      getAll: async () => [browserWindow, { id: 2, type: 'normal' }, { id: 3, incognito: true }],
    },
    tabs: {
      get,
      query: async () => [
        { id: 11, windowId: 1, url: 'https://example.org/' },
        { id: 12, windowId: 1, url: 'chrome://extensions' },
        { id: 13, windowId: 2, url: 'https://example.com/' },
        { id: 14, windowId: 3, url: 'https://example.net/' },
      ],
    },
    tabGroups: { query: async () => [] },
    storage: { session: { get: async () => ({}) } },
    scripting: { executeScript },
  });
  expect((await articleInventory({})).tabs.map((t) => t.id)).toEqual([11, 13]);
  expect((await articleInventory({ windowId: 1 })).tabs.map((t) => t.id)).toEqual([11]);
  expect(get).not.toHaveBeenCalled();
  expect(executeScript).not.toHaveBeenCalled();
});
