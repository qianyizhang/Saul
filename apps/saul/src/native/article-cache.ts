import { z } from 'zod';
import { shareInfo } from '../../shared/protocol/articles.mts';
import type { DigestTextSource } from '../../shared/model/call-batch.ts';

export const CACHE_KEY = 'saul_temporary_articles';
const lifetime = 30 * 60_000;
const budget = 2 * 1024 * 1024;
export const chunkBytes = 32 * 1024;
const entry = shareInfo.extend({
  owner: z.uuid(),
  revision: z.uuid(),
  shared: z.boolean(),
  used: z.number(),
  chunks: z.array(z.object({ text: z.string(), cursor: z.uuid() })),
});
type Entry = z.infer<typeof entry>;
export type Recipient = { id: string; revision: string };
type Article = DigestTextSource & { url: string; title: string };
const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;
function chunks(text: string) {
  const result: Entry['chunks'] = [];
  const scratch = new Uint8Array(8);
  let current = '',
    size = 0;
  for (const character of text) {
    const n = encoder.encodeInto(JSON.stringify(character), scratch).written - 2;
    if (size + n > chunkBytes) {
      result.push({ text: current, cursor: crypto.randomUUID() });
      current = '';
      size = 0;
    }
    current += character;
    size += n;
  }
  result.push({ text: current, cursor: crypto.randomUUID() });
  return result;
}
const expired = () => new Error('Capture expired or unavailable. Request a new read or share.');
let tail: Promise<unknown> = Promise.resolve();
// Single writer in the extension background. Never clear unrelated session keys.
function update<T>(operation: (rows: Entry[], now: number) => (kept: Entry[]) => T) {
  const run = tail.then(async () => {
    const store = chrome.storage.session;
    await store.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    const saved = (await store.get(CACHE_KEY))[CACHE_KEY] ?? [];
    const now = Date.now();
    const rows = entry
      .array()
      .max(8)
      .parse(saved)
      .filter((item) => item.expiresAt > now);
    const result = operation(rows, now);
    if (JSON.stringify(saved) === JSON.stringify(rows)) return result(rows);
    rows.sort((a, b) => a.used - b.used);
    const [total, ours] = await Promise.all([
      store.getBytesInUse(null),
      store.getBytesInUse(CACHE_KEY),
    ]);
    const capacity = Math.min(budget, store.QUOTA_BYTES - total + ours);
    const last = rows.at(-1);
    if (
      last &&
      Array.isArray(saved) &&
      !saved.some((item) => item.shareId === last.shareId) &&
      bytes({ [CACHE_KEY]: [last] }) > capacity
    )
      throw new Error('Insufficient temporary storage. No capture saved.');
    while (rows.length > 0 && (rows.length > 8 || bytes({ [CACHE_KEY]: rows }) > capacity))
      rows.shift();
    if (!rows.length) await store.remove(CACHE_KEY);
    else await store.set({ [CACHE_KEY]: rows });
    return result(rows);
  });
  tail = run.catch(() => undefined);
  return run;
}
function info(row: Entry) {
  return shareInfo.parse(row);
}
function page(row: Entry, index: number) {
  const { shareId, ...metadata } = info(row);
  void shareId;
  const cursor = row.chunks[index + 1]?.cursor;
  return { ...metadata, text: row.chunks[index]!.text, ...(cursor && { cursor }) };
}
export function saveArticle(user: Recipient, article: Article, shared: boolean) {
  return update((rows, now) => {
    const row = entry.parse({
      ...article,
      owner: user.id,
      revision: user.revision,
      shared,
      used: now,
      shareId: crypto.randomUUID(),
      expiresAt: article.capturedAt + lifetime,
      chunks: chunks(article.text),
    });
    if (row.expiresAt <= now) throw expired();
    rows.push(row);
    return (kept: Entry[]) => {
      if (!kept.includes(row)) throw new Error('Insufficient temporary storage. No capture saved.');
      return { shareId: row.shareId, first: page(row, 0) };
    };
  });
}
export function readArticle(user: Recipient, ref: { shareId?: string; cursor?: string }) {
  return update((rows, now) => {
    const row = rows.find(
      (item) =>
        item.owner === user.id &&
        item.revision === user.revision &&
        (ref.shareId
          ? item.shared && item.shareId === ref.shareId
          : item.chunks.some((chunk) => chunk.cursor === ref.cursor)),
    );
    if (row) row.used = now;
    return (kept: Entry[]) => {
      if (!row || !kept.includes(row) || row.expiresAt <= Date.now()) throw expired();
      return page(
        row,
        ref.cursor ? row.chunks.findIndex((chunk) => chunk.cursor === ref.cursor) : 0,
      );
    };
  });
}
export function listShares(user: Recipient) {
  return update(
    () => (rows: Entry[]) =>
      rows
        .filter((row) => row.shared && row.owner === user.id && row.revision === user.revision)
        .map(info),
  );
}
export function sweep(remove?: { owner: string; shareId?: string }) {
  return update((rows) => {
    if (remove)
      for (let i = rows.length - 1; i >= 0; i--) {
        const item = rows[i]!;
        if (item.owner === remove.owner && (!remove.shareId || item.shareId === remove.shareId))
          rows.splice(i, 1);
      }
    return () => undefined;
  });
}
