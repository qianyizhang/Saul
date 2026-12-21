import { afterEach, it, expect, vi } from 'vitest';
import {
  CACHE_KEY,
  saveArticle,
  readArticle,
  listShares,
  sweep,
} from '../src/native/article-cache';
import { currentDocument } from '../src/native/article-source';

const alpha = { id: crypto.randomUUID(), revision: crypto.randomUUID() };
const beta = { id: crypto.randomUUID(), revision: crypto.randomUUID() };
function storage(quota = 10 * 1024 * 1024) {
  vi.useFakeTimers();
  const data: Record<string, unknown> = { other: 'reserved' };
  const session = {
    QUOTA_BYTES: quota,
    setAccessLevel: vi.fn(async () => {}),
    get: vi.fn(async () => structuredClone(data)),
    getBytesInUse: vi.fn(async (key: string | null): Promise<number> => (key === null ? 1000 : 0)),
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
  expect(data).toEqual({ other: 'reserved' });
});
it('evicts only the oldest of nine captures, retaining recently read items and unrelated keys', async () => {
  const { data } = storage();
  for (let i = 0; i < 8; i++) {
    await saveArticle(alpha, article(String(i), 'article'), true);
    vi.advanceTimersByTime(1);
  }
  const [oldest, second] = await listShares(alpha);
  await readArticle(alpha, { shareId: oldest!.shareId });
  vi.advanceTimersByTime(1);
  await saveArticle(beta, article('recent', 'text'), true);
  await expect(readArticle(alpha, { shareId: second!.shareId })).rejects.toThrow(/expired/);
  expect(await listShares(alpha)).toHaveLength(7);
  await sweep({ owner: alpha.id });
  expect(await listShares(beta)).toHaveLength(1);
  expect(data.other).toBe('reserved');
});
it.each([1, 10])('keeps the smaller of the session quota and 2 MiB under %i MiB', async (mib) => {
  const quota = mib * 1024 * 1024;
  const { data, session } = storage(quota);
  for (let i = 0; i < 7; i++)
    await saveArticle(alpha, article(String(i), '界'.repeat(110000)), true);
  expect(new TextEncoder().encode(JSON.stringify(data)).length).toBeLessThanOrEqual(
    Math.min(quota, 2 * 1024 * 1024),
  );
  const kept = await listShares(alpha);
  expect(kept.length).toBe(mib === 1 ? 3 : 6);
  session.getBytesInUse.mockImplementation(async (key) => (key === null ? quota - 12 : 0));
  await expect(saveArticle(alpha, article('fails', 'short'), true)).rejects.toThrow(/storage/);
  expect(await listShares(alpha)).toEqual(kept);
  session.set.mockRejectedValueOnce(new Error('write denied'));
  session.getBytesInUse.mockResolvedValue(0);
  await expect(saveArticle(alpha, article('new', 'short'), true)).rejects.toThrow(/write denied/);
  expect(await listShares(alpha)).toEqual(kept);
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
