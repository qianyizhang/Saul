import { z } from 'zod';
import { shareInfo } from '../../shared/protocol/articles.mts';
import type { DigestTextSource } from '../../shared/model/call-batch.ts';

export const CACHE_KEY = 'saul_temporary_articles';
const lifetime = 30 * 60_000;
const maxEntries = 8;
export const chunkBytes = 32 * 1024;
const entry = shareInfo.extend({
  owner: z.uuid(),
  revision: z.uuid(),
  shared: z.boolean(),
  chunks: z.array(z.object({ text: z.string(), cursor: z.uuid() })),
});
type Entry = z.infer<typeof entry>;
export type Recipient = { id: string; revision: string };
type Article = DigestTextSource & { url: string; title: string };
const encoder = new TextEncoder();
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
async function entries() {
  const store = chrome.storage.session;
  await store.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const saved = (await store.get(CACHE_KEY))[CACHE_KEY] ?? [];
  return entry.array().max(maxEntries).parse(saved);
}
const live = (item: Entry) => item.expiresAt > Date.now();

// Serialize writes only. Reads never refresh an expiry or change eviction order.
let tail: Promise<void> = Promise.resolve();
function update(change: (items: Entry[]) => Entry[]) {
  const run = tail.then(async () => {
    const saved = await entries();
    const next = change(saved.filter(live));
    if (next.length === saved.length && next.every((item, i) => item === saved[i])) return;
    if (next.length) await chrome.storage.session.set({ [CACHE_KEY]: next.slice(-maxEntries) });
    else if (saved.length) await chrome.storage.session.remove(CACHE_KEY);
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
export async function saveArticle(user: Recipient, article: Article, shared: boolean) {
  const row = entry.parse({
    ...article,
    owner: user.id,
    revision: user.revision,
    shared,
    shareId: crypto.randomUUID(),
    expiresAt: article.capturedAt + lifetime,
    chunks: chunks(article.text),
  });
  await update((rows) => {
    if (!live(row)) throw expired();
    return [...rows, row];
  });
  return { shareId: row.shareId, first: page(row, 0) };
}
async function captures(user: Recipient) {
  return (await entries()).filter(
    (row) => live(row) && row.owner === user.id && row.revision === user.revision,
  );
}
export async function capturedArticle(user: Recipient, captureId: string, shareOnly = false) {
  const row = (await captures(user)).find(
    (r) => r.shareId === captureId && (!shareOnly || r.shared),
  );
  if (!row) throw expired();
  const { title, url, capturedAt, expiresAt, truncated, coverage } = row;
  return {
    source: { title, url, capturedAt, expiresAt, truncated, coverage },
    shared: row.shared,
    text: row.chunks.map((c) => c.text).join(''),
  };
}
export async function readArticle(user: Recipient, ref: { shareId?: string; cursor?: string }) {
  for (const row of await captures(user)) {
    if (ref.shareId && row.shared && row.shareId === ref.shareId) return page(row, 0);
    const index = row.chunks.findIndex((chunk) => chunk.cursor === ref.cursor);
    if (index >= 0) return page(row, index);
  }
  throw expired();
}
export async function listShares(user: Recipient) {
  return (await captures(user)).filter((row) => row.shared).map(info);
}
export function sweep(remove?: { owner: string; shareId?: string }) {
  return update((rows) =>
    remove
      ? rows.filter(
          (row) => row.owner !== remove.owner || (remove.shareId && row.shareId !== remove.shareId),
        )
      : rows,
  );
}
