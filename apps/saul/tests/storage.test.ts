import { HistoryConfigService } from '../native/storage/service.mts';
import { executeHistory } from './helpers/history-db';
import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { HistoryConnection, historyDirectory, SharedHistory } from '../native/storage/history.mts';
import { StorageConnection, StorageDisconnected } from '../src/native/storage-connection';
import { requestHistory } from '../src/native/storage-client';
import { storagePort } from './helpers/storage-port';
import type { StorageHelperRequest } from '../shared/protocol/storage-protocol.mts';
import { createHistoryRequest } from '../shared/protocol/history-protocol.mts';
import type {
  DbOperations,
  DbRequest,
  RunInput,
  Submission,
} from '../shared/protocol/history-types.ts';
const roots: string[] = [];
const open: SharedHistory[] = [];
async function valueOf(store: SharedHistory, request: unknown) {
  return (await store.run(request)).value ?? undefined;
}
function history() {
  const dir = mkdtempSync(join(tmpdir(), 'shared-history-'));
  roots.push(dir);
  const store = new SharedHistory(dir);
  open.push(store);
  return store;
}
afterEach(() => {
  vi.unstubAllGlobals();
  for (const store of open.splice(0)) store.close();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
it('retains pre-launch events, deduplicates committed writes, scopes reads and follows Call deletion', async () => {
  const store = history();
  const traceId = randomUUID(),
    other = randomUUID(),
    owner = randomUUID();
  const event = { kind: 'panel.failed', at: Date.now(), traceId } as const;
  const command = createHistoryRequest(owner, randomUUID(), {
    type: 'DB_CALL_TRACE',
    payload: event,
  });
  const query = (profile = owner, after = 0) =>
    executeHistory(store, { type: 'DB_TOOL_TRACES', payload: { traceId, after } }, profile);
  expect((await query()).events).toEqual([]);
  await store.run(command);
  await store.run(command);
  expect((await query(other)).events).toEqual([]);
  const first = await query();
  expect(first.events).toHaveLength(1);
  await expect(
    store.run({
      ...command,
      command: { ...command.command, input: { ...event, url: 'https://private.invalid' } },
    }),
  ).rejects.toThrow();
  const write = async (kind: 'launch.requested' | 'launch.failed') =>
    executeHistory(store, { type: 'DB_CALL_TRACE', payload: { ...event, kind } }, owner);
  await write('launch.requested');
  await write('launch.failed');
  expect((await query(owner, first.events[0]!.sequence)).events.map((e) => e.kind)).toEqual([
    'launch.requested',
    'launch.failed',
  ]);
  const runId = randomUUID();
  await executeHistory(
    store,
    {
      type: 'DB_DIGEST_CREATE',
      payload: {
        id: runId,
        createdAt: Date.now(),
        windowId: 1,
        windowTitle: 'window',
        prompt: 'prompt',
        items: [
          {
            index: 0,
            tabId: 1,
            url: 'https://example.test/',
            title: 'test',
            raw: '',
            finalText: 'x'.repeat(3999) + '🐾',
            status: 'completed',
          },
          {
            index: 1,
            tabId: 2,
            url: 'https://example.test/b',
            title: 'b',
            raw: '',
            status: 'completed',
          },
        ],
      },
    },
    owner,
  );
  await executeHistory(
    store,
    { type: 'DB_CALL_TRACE', payload: { ...event, kind: 'run.reused', runId } },
    owner,
  );
  expect((await query()).events).toHaveLength(4);
  const overview = () =>
    executeHistory(
      store,
      { type: 'DB_TOOL_TRACE_OVERVIEW', payload: { runId, failedOnly: true } },
      owner,
    );
  const result = (profile: string) =>
    executeHistory(store, { type: 'DB_TOOL_CALL', payload: { runId } }, profile);
  expect((await overview()).traces).toMatchObject([{ traceId, runId, failures: 2, events: 4 }]);
  expect(await result(owner)).toMatchObject({ status: 'completed', nextOffset: 3999 });
  expect(
    (await executeHistory(store, { type: 'DB_TOOL_CALL', payload: { runId, offset: 3999 } }, owner))
      .output,
  ).toBe('🐾');
  for (const page of [0, 1])
    await executeHistory(
      store,
      {
        type: 'DB_CALL_TRACE',
        payload: { traceId: runId, runId, at: Date.now(), page, kind: 'page.saved' },
      },
      owner,
    );
  store.connection.exec("UPDATE history_entry SET masked_at=1 WHERE collection='calls' AND id='1'");
  const visible = await executeHistory(
    store,
    { type: 'DB_TOOL_TRACES', payload: { runId } },
    owner,
  );
  expect(visible.events.filter((e) => e.kind === 'page.saved').map((e) => e.page)).toEqual([0]);
  await expect(
    executeHistory(store, { type: 'DB_TOOL_CALL', payload: { runId, page: 1 } }, owner),
  ).rejects.toThrow(/unavailable/);
  await expect(result(other)).rejects.toThrow(/unavailable/);
  await executeHistory(store, { type: 'DB_DIGEST_DELETE', payload: { id: runId } }, owner);
  expect((await query()).events).toEqual([]);
  expect((await overview()).traces).toEqual([]);
  await expect(result(owner)).rejects.toThrow(/unavailable/);
  store.connection.exec({ sql: 'DELETE FROM digest_batch WHERE id=?', bind: [runId] });
  await write('launch.failed');
  expect(
    store.connection.selectValue('SELECT count(*) FROM saul_call_event WHERE run_id=?', [runId]),
  ).toBe(0);
});
it('bounds serialized trace pages and walks both directions without losing events', async () => {
  const store = history(),
    traceId = randomUUID();
  for (let i = 0; i < 43; i++)
    await executeHistory(store, {
      type: 'DB_CALL_TRACE',
      payload: {
        traceId,
        runId: traceId,
        attemptId: randomUUID(),
        spanId: randomUUID(),
        parentSpanId: randomUUID(),
        kind: 'model.completed',
        at: Date.now(),
        durationMs: i,
      },
    });
  for (const direction of ['before', 'after'] as const) {
    let cursor = direction === 'before' ? Number.MAX_SAFE_INTEGER : 0;
    const ids: number[] = [];
    for (;;) {
      const page = await executeHistory(store, {
        type: 'DB_TOOL_TRACES',
        payload: { traceId, limit: 100, [direction]: cursor },
      });
      expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(8192);
      ids.push(...page.events.map((e) => e.sequence));
      if (!page.more) break;
      const next = direction === 'before' ? page.nextBefore : page.nextAfter;
      expect(next).toBeDefined();
      expect(next).not.toBe(cursor);
      cursor = next!;
    }
    expect(ids.length).toBe(43);
    expect(new Set(ids).size).toBe(43);
  }
});
it('reads saved Reading and Annotation transitions through their current parent and entry visibility', async () => {
  const store = history(),
    owner = randomUUID(),
    note = randomUUID(),
    attempt = randomUUID(),
    run = randomUUID();
  const db = store.connection;
  db.exec(`INSERT INTO page(id,url,first_seen_at,last_seen_at) VALUES('p','private',1,2);
    INSERT INTO selection(id,page_id,text,created_at) VALUES('s','p','private',1);`);
  db.exec({
    sql: "INSERT INTO llm_run(id,selection_id,widget_id,provider,model,prompt_version,prompt_raw,context_json,status,created_at) VALUES(?,'s','w','p','m','1','private','{}','queued',1)",
    bind: [run],
  });
  db.exec(
    "UPDATE llm_run SET status='running'; UPDATE llm_run SET response_raw='private'; UPDATE llm_run SET status='completed',latency_ms=304,input_tokens=30",
  );
  db.exec({
    sql: "INSERT INTO browser_annotation(owner,id,url,body) VALUES(?,?,'private','{}')",
    bind: [owner, note],
  });
  db.exec({
    sql: 'INSERT INTO browser_annotation_attempt(owner,id,annotation_id,body) VALUES(?,?,?,?)',
    bind: [owner, attempt, note, JSON.stringify({ status: 'queued' })],
  });
  db.exec(
    "UPDATE browser_annotation_attempt SET body=json_set(body,'$.status','failed','$.error','private')",
  );
  const annotations = (profile: string) =>
    executeHistory(
      store,
      {
        type: 'DB_TOOL_TRACE_OVERVIEW',
        payload: { scope: 'annotations', annotationId: note, failedOnly: true },
      },
      profile,
    );
  const reading = () =>
    executeHistory(
      store,
      { type: 'DB_TOOL_TRACES', payload: { scope: 'reading', runId: run } },
      owner,
    );
  expect((await reading()).events).toMatchObject([
    { kind: 'attempt.queued' },
    { kind: 'attempt.started' },
    { kind: 'attempt.completed', durationMs: 304, inputTokens: 30 },
  ]);
  expect((await annotations(owner)).traces).toMatchObject([
    { traceId: attempt, failures: 1, events: 2 },
  ]);
  expect((await annotations(randomUUID())).traces).toEqual([]);
  expect(JSON.stringify([await reading(), await annotations(owner)])).not.toContain('private');
  db.exec(
    "UPDATE history_entry SET masked_at=1 WHERE collection='library-browser'; UPDATE history_record SET masked_at=1 WHERE collection='annotations'",
  );
  expect((await reading()).events).toEqual([]);
  expect((await annotations(owner)).traces).toEqual([]);
  db.exec('DELETE FROM llm_run; DELETE FROM browser_annotation_attempt');
  expect(db.selectValue('SELECT count(*) FROM history_attempt_event')).toBe(0);
});
it('paginates trace events across reopen, enforces expiry on read and prunes on write', async () => {
  const store = history();
  const traceId = randomUUID();
  const write = () =>
    executeHistory(store, {
      type: 'DB_CALL_TRACE',
      payload: { traceId, kind: 'launch.requested', at: Date.now() },
    });
  await write();
  await write();
  await write();
  const reopened = new SharedHistory(store.directory);
  open.push(reopened);
  const read = (before?: number) =>
    executeHistory(reopened, {
      type: 'DB_TOOL_TRACES',
      payload: { limit: 2, ...(before && { before }) },
    });
  const latest = await read();
  expect(latest.more).toBe(true);
  expect(latest.events).toHaveLength(2);
  const older = await read(latest.events[0]!.sequence);
  expect(older.events).toHaveLength(1);
  expect(older.more).toBe(false);
  store.connection.exec('UPDATE saul_call_event SET recorded=0');
  expect((await read()).events).toEqual([]);
  await write();
  expect(store.connection.selectValue('SELECT count(*) FROM saul_call_event')).toBe(1);
});
function submission(id = 'selection'): Submission {
  return {
    submissionId: id,
    snapshot: {
      id,
      text: '你好 gradient',
      page: { url: 'https://example.test/page', title: 'Source' },
      anchor: { exact: '你好 gradient', prefix: '', suffix: '' },
      viewport: { x: 0, y: 0, width: 0, height: 0, scrollX: 0, scrollY: 0 },
      capturedAt: 1,
    },
    input: {
      provider: 'openai-compatible',
      remote: { baseUrl: 'https://example.test/v1', model: 'model', temperature: 0.3 },
      local: { temperature: 0.3, topK: 3 },
      systemPrompt: 'Frozen instructions',
      userPrompt: 'Frozen query',
      context: {
        selection: '你好 gradient',
        pageTitle: 'Source',
        pageUrl: 'https://example.test/page',
      },
    } satisfies RunInput,
    regenerate: false,
  };
}
async function complete(store: SharedHistory, frozen?: { query: string; response: string }) {
  const payload = submission();
  if (frozen) payload.input.userPrompt = frozen.query;
  const result = await executeHistory(store, { type: 'DB_SUBMIT', payload });
  const id = result.run!.id;
  await executeHistory(store, { type: 'DB_CLAIM', payload: { runId: id } });
  await executeHistory(store, { type: 'DB_SAVING', payload: { runId: id } });
  await executeHistory(store, {
    type: 'DB_FINISH',
    payload: {
      runId: id,
      raw: frozen?.response ?? 'A <term note="Slope">gradient</term>.',
      status: 'completed',
      latencyMs: 5,
    },
  });
  return id;
}

const historyContract = JSON.parse(
  readFileSync(new URL('../../../contracts/fixtures/history.json', import.meta.url), 'utf8'),
) as {
  version: number;
  query: string;
  response: string;
  cases: {
    name: string;
    kind: 'repeat-save' | 'delete' | 'active-delete' | 'newer-schema';
    entries?: number;
    schemaVersion?: number;
  }[];
};
it.each(historyContract.cases)('shared History contract: $name', async (fixture) => {
  expect(historyContract.version).toBe(1);
  const store = history();
  if (fixture.kind === 'newer-schema') {
    store.connection.exec(`PRAGMA user_version=${fixture.schemaVersion}`);
    expect(() => new SharedHistory(store.directory)).toThrow('Unsupported shared history version');
    return;
  }
  if (fixture.kind === 'active-delete') {
    const id = randomUUID();
    store.connection.exec({
      sql: 'INSERT INTO ez_entry(id,created_at,data) VALUES (?,?,?)',
      bind: [
        id,
        1,
        JSON.stringify({
          schemaVersion: 1,
          id,
          query: historyContract.query,
          response: '',
          model: 'fixture',
          status: 'pending',
        }),
      ],
    });
    await expect(
      executeHistory(store, { type: 'DB_DELETE_SELECTION', payload: { selectionId: 'ez:' + id } }),
    ).rejects.toThrow('Stop the running request in EZ');
    expect(Number(store.connection.selectValue('SELECT count(*) FROM ez_entry'))).toBe(
      fixture.entries,
    );
    return;
  }
  const runId = await complete(store, historyContract);
  if (fixture.kind === 'repeat-save') {
    await executeHistory(store, {
      type: 'DB_FINISH',
      payload: { runId, status: 'completed', raw: historyContract.response, latencyMs: 5 },
    });
  } else if (fixture.kind === 'delete') {
    await executeHistory(store, {
      type: 'DB_DELETE_SELECTION',
      payload: { selectionId: 'selection' },
    });
    // Late completion cannot recreate a deleted browser attempt.
    await executeHistory(store, {
      type: 'DB_FINISH',
      payload: { runId, status: 'completed', raw: historyContract.response, latencyMs: 5 },
    });
  } else throw new Error('Unknown History contract case');
  const reopened = new SharedHistory(store.directory);
  open.push(reopened);
  const { items: rows } = await executeHistory(reopened, { type: 'DB_HISTORY_PAGE', payload: {} });
  expect(rows).toHaveLength(fixture.entries!);
  if (rows.length) {
    expect(rows[0]!.responseRaw).toBe(historyContract.response);
    expect(rows[0]!.latest.inspection!.userPrompt).toBe(historyContract.query);
  }
});
it('shares browser history across connections with exact frozen prompts, full-text search and durable deletion', async () => {
  const first = history();
  const run = await complete(first);
  const second = new SharedHistory(first.directory);
  open.push(second);
  const { items: rows } = await executeHistory(second, {
    type: 'DB_HISTORY_PAGE',
    payload: { searchQuery: 'Slope' },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]!.latest.id).toBe(run);
  expect(rows[0]!.latest.inspection!.systemPrompt).toBe('Frozen instructions');
  await executeHistory(second, {
    type: 'DB_DELETE_SELECTION',
    payload: { selectionId: 'selection' },
  });
  expect(await executeHistory(first, { type: 'DB_HISTORY_PAGE', payload: {} })).toEqual({
    items: [],
  });
});
it('returns one history snapshot when another connection deletes a listed passage', async () => {
  const reading = history();
  reading.connection.exec('PRAGMA journal_mode=WAL');
  await complete(reading);
  const writing = new SharedHistory(reading.directory);
  open.push(writing);
  const select = reading.connection.selectObjects.bind(reading.connection);
  let deleted = false;
  const interleave = vi
    .spyOn(reading.connection, 'selectObjects')
    .mockImplementation((sql, bind) => {
      const rows = select(sql, bind);
      if (!deleted && rows[0]?.app === 'saul') {
        writing.connection.exec("DELETE FROM selection WHERE id='selection'");
        deleted = true;
      }
      return rows;
    });
  const request = { type: 'DB_HISTORY_PAGE', payload: {} } as const;
  try {
    expect((await executeHistory(reading, request)).items.map((row) => row.selectionId)).toEqual([
      'selection',
    ]);
    expect(deleted).toBe(true);
    expect(await executeHistory(reading, request)).toEqual({ items: [] });
  } finally {
    interleave.mockRestore();
  }
});
it('searches frozen prompts across visible attempts and retains quotes saved in a visible follow-up', async () => {
  const store = history();
  store.connection.exec(
    readFileSync(
      new URL('../../../contracts/fixtures/history-search.sql', import.meta.url),
      'utf8',
    ),
  );
  const owner = randomUUID();
  const search = async (searchQuery: string) =>
    (
      await executeHistory(store, { type: 'DB_HISTORY_PAGE', payload: { searchQuery } }, owner)
    ).items.map((row) => row.selectionId);
  for (const query of [
    'first question only',
    '50%_exact',
    'quoted older answer',
    'Latest response',
    'Original passage',
    'Fixture title',
    'fixture.test/prompt-search',
  ])
    expect(await search(query)).toEqual(['search-selection']);
  expect(await search('50ANY_exact')).toEqual([]);
  store.connection.exec({
    sql: "UPDATE history_entry SET masked_at=? WHERE collection='library-browser' AND id='search-old'",
    bind: [Date.now()],
  });
  expect(await search('first question only')).toEqual([]);
  expect(await search('quoted older answer')).toEqual(['search-selection']);
});
it('projects native entries into the same ordered/searchable library, including images, bookmarks and deletion', async () => {
  const store = history();
  await complete(store);
  const id = randomUUID();
  const entry = {
    schemaVersion: 1,
    id,
    createdAt: '2026-11-04T00:00:00Z',
    mode: 'Ask',
    query: 'Native prompt',
    response: 'Native answer 你好',
    model: 'native-model',
    durationSeconds: 1.1234567,
    effort: 'low',
    status: 'completed',
    instructions: 'Native instructions',
    recipeSnapshot: { id: randomUUID(), name: 'Native action' },
    inputValues: { text: 'native input' },
  };
  store.connection.exec({
    sql: 'INSERT INTO ez_entry(id,created_at,data,image) VALUES (?,?,?,?)',
    bind: [id, 2, JSON.stringify(entry), new Uint8Array([1, 2, 3])],
  });
  const page = (await valueOf(
    store,
    createHistoryRequest(randomUUID(), randomUUID(), {
      type: 'DB_HISTORY_PAGE',
      payload: { limit: 10 },
    }),
  )) as { items: { selectedText: string; latest: { latencyMs?: number } }[] };
  expect(page.items.map((row) => row.selectedText)).toEqual(['native input', '你好 gradient']);
  expect(page.items[0]?.latest.latencyMs).toBeCloseTo(1123.4567);
  const paired = (payload: DbOperations['DB_TOOL_LIBRARY_LIST']['payload']) =>
    executeHistory(store, { type: 'DB_TOOL_LIBRARY_LIST', payload });
  const head = await paired({ limit: 1 });
  expect(head.items).toMatchObject([
    { id: 'ez:' + id, source: 'ez', deleted: false, bookmarked: false },
  ]);
  expect(JSON.stringify(head)).not.toMatch(/Native instructions|AQID/);
  expect((await paired({ cursor: head.cursor })).items).toMatchObject([{ source: 'saul' }]);
  await expect(paired({ deleted: true, cursor: head.cursor })).rejects.toThrow(/cursor/);
  expect(
    await executeHistory(store, { type: 'DB_IMAGE', payload: { selectionId: 'ez:' + id } }),
  ).toEqual({ data: 'AQID', mediaType: 'image/png' });
  await executeHistory(store, {
    type: 'DB_SET_BOOKMARK',
    payload: { selectionId: 'ez:' + id, bookmarked: true },
  });
  expect(
    await executeHistory(store, {
      type: 'DB_HISTORY_PAGE',
      payload: { bookmarksOnly: true, searchQuery: '你好' },
    }).then((page) => page.items),
  ).toHaveLength(1);
  await executeHistory(store, {
    type: 'DB_DELETE_SELECTION',
    payload: { selectionId: 'ez:' + id },
  });
  expect(store.connection.selectValue('SELECT count(*) FROM ez_entry')).toBe(1);
  const removed = await paired({ id: 'ez:' + id, deleted: true });
  expect(removed.items).toMatchObject([{ source: 'ez', deleted: true, bookmarked: true }]);
  expect(
    await executeHistory(store, {
      type: 'DB_HISTORY_PAGE',
      payload: { searchQuery: 'Native prompt' },
    }),
  ).toEqual({ items: [] });
  await executeHistory(store, {
    type: 'DB_RESTORE_SELECTION',
    payload: { selectionId: 'ez:' + id, expectedRevision: removed.items[0]!.revision },
  });
  expect((await paired({ id: 'ez:' + id })).items).toMatchObject([
    { source: 'ez', deleted: false, bookmarked: true },
  ]);
});
it('labels partial EZ answers in the shared Markdown export', async () => {
  const store = history();
  const entry = { query: 'Question', response: 'Partial', model: 'fixture', status: 'cancelled' };
  store.connection.exec({
    sql: 'INSERT INTO ez_entry(id,created_at,data) VALUES (?,?,?)',
    bind: [randomUUID(), 1, JSON.stringify(entry)],
  });
  const text = await executeHistory(store, { type: 'DB_EXPORT_MARKDOWN', payload: undefined });
  expect(text).toContain('Incomplete (cancelled) · Model: fixture\nPartial');
});

it('scopes recovery by profile and requires even the owner to settle an active passage before masking', async () => {
  const store = history();
  const owner = randomUUID();
  const other = randomUUID();
  const call = (who: string, message: DbRequest) =>
    valueOf(store, createHistoryRequest(who, randomUUID(), message));
  const queued = (await call(owner, { type: 'DB_SUBMIT', payload: submission() })) as {
    run: { id: string };
  };
  await call(other, { type: 'DB_RECOVER', payload: undefined });
  const state = () =>
    store.connection.selectValue('SELECT status FROM llm_run WHERE id=?', [queued.run.id]);
  expect(state()).toBe('queued');
  for (const who of [owner, other])
    await expect(
      call(who, { type: 'DB_DELETE_SELECTION', payload: { selectionId: 'selection' } }),
    ).rejects.toThrow(/stop|active/i);
  const runId = queued.run.id;
  await call(owner, { type: 'DB_CLAIM', payload: { runId } });
  await call(owner, { type: 'DB_CHECKPOINT', payload: { runId, raw: 'Unique checkpoint' } });
  await call(owner, { type: 'DB_RECOVER', payload: undefined });
  expect(state()).toBe('interrupted');
  const search = () =>
    executeHistory(
      store,
      { type: 'DB_HISTORY_PAGE', payload: { searchQuery: 'checkpoint' } },
      owner,
    ).then((page) => page.items);
  expect(await search()).toHaveLength(1);
  // Older helpers left interrupted text unindexed. Only the owning profile repairs it.
  store.connection.exec('DELETE FROM explanation_fts');
  await call(other, { type: 'DB_RECOVER', payload: undefined });
  expect(await search()).toEqual([]);
  await call(owner, { type: 'DB_RECOVER', payload: undefined });
  expect(await search()).toHaveLength(1);
  await call(owner, { type: 'DB_DELETE_SELECTION', payload: { selectionId: 'selection' } });
  expect(await call(owner, { type: 'DB_HISTORY_PAGE', payload: {} })).toEqual({ items: [] });
  expect(await search()).toEqual([]);
  expect(store.connection.selectValue('SELECT count(*) FROM selection')).toBe(1);
});

it('resolves identical writes after a lost reply and rejects changed input under the same identity', async () => {
  const store = history();
  const owner = randomUUID();
  const payload = submission();
  delete payload.input.local;
  const request = createHistoryRequest(owner, randomUUID(), { type: 'DB_SUBMIT', payload });
  const accepted = (await valueOf(store, request)) as { run: { id: string } };
  expect(await valueOf(store, request)).toEqual(accepted);
  expect(store.connection.selectValue('SELECT count(*) FROM llm_run')).toBe(1);
  const different = createHistoryRequest(owner, request.operationId, {
    type: 'DB_SUBMIT',
    payload: { ...payload, input: { ...payload.input, systemPrompt: 'changed' } },
  });
  await expect(valueOf(store, different)).rejects.toThrow();
  for (const type of ['DB_CLAIM', 'DB_SAVING'] as const) {
    const transition = createHistoryRequest(owner, randomUUID(), {
      type,
      payload: { runId: accepted.run.id },
    });
    expect(await valueOf(store, transition)).toBe(true);
    expect(await valueOf(store, transition)).toBe(true);
    expect(await valueOf(store, { ...transition, operationId: randomUUID() })).toBe(false);
  }
});

it('rejects malformed Reading lifecycle payloads before native history changes', async () => {
  const store = history();
  const owner = randomUUID();
  const run = (type: string, payload: unknown) =>
    valueOf(store, createHistoryRequest(owner, randomUUID(), { type, payload } as DbRequest));
  const payload = submission();
  for (const invalid of [
    { ...payload, regenerate: 'false' },
    { ...payload, snapshot: { ...payload.snapshot, viewport: { width: 1 } } },
    {
      ...payload,
      input: { ...payload.input, context: { ...payload.input.context, selection: 1 } },
    },
    {
      ...payload,
      input: { ...payload.input, remote: { ...payload.input.remote, temperature: 'hot' } },
    },
  ]) {
    await expect(run('DB_SUBMIT', invalid)).rejects.toThrow(/invalid/i);
    expect(store.connection.selectValue('SELECT count(*) FROM page')).toBe(0);
  }
  const { run: queued } = (await run('DB_SUBMIT', payload)) as { run: { id: string } };
  const runId = queued.id;
  const row = () =>
    store.connection.selectObject('SELECT status,response_raw,latency_ms FROM llm_run WHERE id=?', [
      runId,
    ]);
  expect(row()?.status).toBe('queued');
  await expect(run('DB_CLAIM', {})).rejects.toThrow(/invalid/i);
  expect(row()?.status).toBe('queued');
  await expect(run('DB_CLAIM', { runId })).resolves.toBe(true);
  await expect(run('DB_CHECKPOINT', { runId })).rejects.toThrow(/invalid/i);
  await expect(run('DB_CHECKPOINT', { runId, raw: false })).rejects.toThrow(/invalid/i);
  await expect(run('DB_CHECKPOINT', { runId, raw: 'partial' })).resolves.toBeUndefined();
  await expect(run('DB_SAVING', { runId: 9 })).rejects.toThrow(/invalid/i);
  expect(row()).toMatchObject({ status: 'running', response_raw: 'partial', latency_ms: null });
  await expect(run('DB_SAVING', { runId })).resolves.toBe(true);
  const finish = { runId, status: 'completed', latencyMs: 8, raw: 'final' };
  for (const invalid of [
    { ...finish, status: 'not-a-status' },
    { ...finish, status: 'running' },
    { ...finish, latencyMs: 'oops' },
    { ...finish, latencyMs: -1 },
    { ...finish, latencyMs: Infinity },
    { ...finish, latencyMs: undefined },
  ]) {
    await expect(run('DB_FINISH', invalid)).rejects.toThrow(/invalid/i);
    expect(row()).toMatchObject({ status: 'saving', response_raw: 'partial', latency_ms: null });
  }
  await expect(run('DB_FINISH', finish)).resolves.toBe(true);
  expect(row()).toMatchObject({ status: 'completed', response_raw: 'final', latency_ms: 8 });
});

it('rejects malformed lifecycle acknowledgements even when native storage committed', async () => {
  const store = history();
  const owner = randomUUID();
  const makeRequest = (type: string, payload: unknown) => ({
    action: 'history' as const,
    request: createHistoryRequest(owner, randomUUID(), { type, payload } as DbRequest),
  });
  let malformed: unknown;
  let requests = 0;
  vi.stubGlobal('chrome', {
    runtime: {
      connectNative: storagePort<StorageHelperRequest>(async (_host, { request }) => {
        if (request.action !== 'history') throw new Error('Unexpected request');
        requests++;
        await store.run(request.request);
        return { event: { type: 'result', value: malformed } };
      }),
    },
  });
  const transport = new StorageConnection();
  const rejectReply = async (type: string, payload: unknown, value: unknown) => {
    malformed = value;
    const result = transport.request(makeRequest(type, payload));
    await expect(result).rejects.toThrow('The write may have been applied.');
    await expect(result).rejects.not.toBeInstanceOf(StorageDisconnected);
  };
  try {
    const payload = submission();
    await rejectReply('DB_SUBMIT', payload, {
      passageId: payload.snapshot.id,
      run: {
        id: 'run',
        selectionId: payload.snapshot.id,
        pageUrl: payload.snapshot.page.url,
        input: { ...payload.input, context: { ...payload.input.context, pageTitle: 7 } },
      },
    });
    const runId = store.connection.selectValue('SELECT id FROM llm_run');
    expect(runId).toEqual(expect.any(String));
    await rejectReply('DB_CLAIM', { runId }, 'true');
    await rejectReply('DB_CHECKPOINT', { runId, raw: 'partial' }, false);
    await rejectReply('DB_SAVING', { runId }, 1);
    await rejectReply('DB_FINISH', { runId, status: 'completed', latencyMs: 8 }, { saved: true });
    expect(requests).toBe(5);
    expect(store.connection.selectObject('SELECT status,response_raw FROM llm_run')).toMatchObject({
      status: 'completed',
      response_raw: 'partial',
    });
  } finally {
    transport.close();
  }

  // The offscreen client validates the bridge reply independently of native-port callers.
  vi.stubGlobal('chrome', {
    runtime: {
      connect: () => {
        let receive: (event: unknown) => void;
        return {
          onMessage: { addListener: (listener: typeof receive) => (receive = listener) },
          onDisconnect: { addListener: vi.fn() },
          postMessage: () => receive({ type: 'result' }),
          disconnect: vi.fn(),
        };
      },
    },
  });
  await expect(
    requestHistory(makeRequest('DB_CHECKPOINT', { runId: 'run', raw: '' })),
  ).rejects.toThrow('The write may have been applied.');
});

it.each([0, 3, 4, 6])('leaves unsupported nonempty schema %i intact', (version) => {
  const directory = mkdtempSync(join(tmpdir(), 'history-cutover-'));
  roots.push(directory);
  const old = new HistoryConnection(join(directory, 'history.sqlite3'));
  try {
    old.exec(
      `CREATE TABLE retained (id TEXT); INSERT INTO retained VALUES ('original'); PRAGMA user_version=${version}`,
    );
    expect(() => new SharedHistory(directory)).toThrow('Unsupported shared history version');
    expect(old.selectValue('PRAGMA user_version')).toBe(version);
    expect(old.selectValue('SELECT id FROM retained')).toBe('original');
  } finally {
    old.close();
  }
});

it('pages visible History text without touching read state or writing to SQLite', async () => {
  const store = history();
  const response = 'long answer '.repeat(7000);
  const attempt = await complete(store, { query: 'needle', response });
  const before = store.connection.selectValue('SELECT total_changes()');
  const search = await executeHistory(store, {
    type: 'DB_TOOL_HISTORY_SEARCH',
    payload: { query: 'needle' },
  });
  expect(search.items).toEqual([
    { id: 'selection', source: 'saul', createdAt: 1, title: 'Source', excerpt: 'needle' },
  ]);
  const read = (textCursor?: string) =>
    executeHistory(store, {
      type: 'DB_TOOL_HISTORY_READ',
      payload: { id: 'selection', ...(textCursor && { textCursor }) },
    });
  let part = await read();
  expect(part).toMatchObject({ attemptId: attempt, prompt: 'needle' });
  let answer = part.answer;
  while (part.textCursor) {
    part = await read(part.textCursor);
    answer += part.answer;
  }
  expect(answer).toBe(response);
  expect(store.connection.selectValue('SELECT total_changes()')).toBe(before);
  expect(store.connection.selectValue('SELECT viewed_at FROM llm_run')).toBeNull();
  await executeHistory(store, {
    type: 'DB_DELETE_SELECTION',
    payload: { selectionId: 'selection' },
  });
  expect(
    (await executeHistory(store, { type: 'DB_TOOL_HISTORY_SEARCH', payload: { query: 'needle' } }))
      .items,
  ).toEqual([]);
  await expect(read()).rejects.toThrow('unavailable');
});

it('opens an initialized Library read-only and leaves initialization to the apps', async () => {
  const home = mkdtempSync(join(tmpdir(), 'history-tool-home-'));
  roots.push(home);
  vi.stubEnv('HOME', home);
  const service = new HistoryConfigService();
  try {
    const directory = join(home, 'Library/Application Support/Little Clarity');
    expect(historyDirectory()).toBe(directory);
    const request = createHistoryRequest(randomUUID(), randomUUID(), {
      type: 'DB_TOOL_HISTORY_SEARCH',
      payload: { query: 'gradient' },
    });
    const emit = vi.fn();
    const search = () => service.run({ action: 'history', request }, emit);
    const readContext = () =>
      service.run(
        {
          action: 'history',
          request: createHistoryRequest(randomUUID(), randomUUID(), {
            type: 'DB_TOOL_READING_CONTEXT',
            payload: {
              url: submission().snapshot.page.url,
              include: ['explanations'],
              grantRevision: randomUUID(),
            },
          }),
        },
        emit,
      );
    await expect(readContext()).rejects.toThrow('Open History');
    await expect(search()).rejects.toThrow('Open History');
    const store = new SharedHistory(directory);
    open.push(store);
    await complete(store);
    await search();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ value: { items: [expect.objectContaining({ id: 'selection' })] } }),
    );
    await readContext();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        value: expect.objectContaining({
          evidence: 'saved',
          explanations: [expect.objectContaining({ selectionId: 'selection' })],
        }),
      }),
    );
    store.connection.exec('PRAGMA user_version=4');
    await expect(readContext()).rejects.toThrow('schema v5');
    await expect(search()).rejects.toThrow('schema v5');
    expect(store.connection.selectValue('PRAGMA user_version')).toBe(4);
  } finally {
    service.close();
    vi.unstubAllEnvs();
  }
});

it('reads saved evidence by exact URL with profile notes and Mac-wide, visible, completed text turns', async () => {
  const store = history();
  const url = submission().snapshot.page.url;
  const profile = randomUUID(),
    other = randomUUID(),
    grantRevision = randomUUID();
  const scope = { urls: [url], ids: [] };
  const author = { kind: 'user', name: 'You' } as const;
  for (const owner of [profile, other]) {
    const capture = {
      id: 'note',
      url,
      title: 'Private title',
      comment: owner === profile ? 'My note' : 'Their note',
      target: {
        kind: 'text',
        label: 'Excerpt',
        text: 'quoted words',
        quoteContext: { before: 'before', after: 'after' },
        frame: 'top document',
        rect: { x: 1, y: 1, width: 5, height: 8 },
        viewport: { width: 300, height: 300, scrollX: 0, scrollY: 0, scale: 1 },
      },
      image: 'data:image/jpeg;base64,YQ==',
    } as const;
    await executeHistory(
      store,
      {
        type: 'DB_ANNOTATION',
        payload: { scope, author, operation: { action: 'create', capture } },
      },
      owner,
    );
    await executeHistory(
      store,
      {
        type: 'DB_ANNOTATION',
        payload: {
          scope,
          author: { kind: 'agent', name: 'Reviewer' },
          operation: {
            action: 'change',
            changes: [
              {
                id: 'note',
                revision: 1,
                operationId: 'reply',
                action: 'append',
                text: 'Saved reply',
              },
            ],
          },
        },
      },
      owner,
    );
  }
  const initial = await complete(store);
  const followup = submission();
  followup.input.followUpQuestion = 'Why?';
  followup.submissionId = 'followup';
  followup.regenerate = true;
  const next = (await executeHistory(store, { type: 'DB_SUBMIT', payload: followup })).run!;
  await executeHistory(store, { type: 'DB_CLAIM', payload: { runId: next.id } });
  await executeHistory(store, { type: 'DB_SAVING', payload: { runId: next.id } });
  await executeHistory(store, {
    type: 'DB_FINISH',
    payload: { runId: next.id, status: 'completed', raw: 'Because.', latencyMs: 1 },
  });
  await executeHistory(store, {
    type: 'DB_SUBMIT',
    payload: { ...followup, submissionId: 'unfinished' },
  });
  const read = (owner: string, exact = url) =>
    executeHistory(
      store,
      {
        type: 'DB_TOOL_READING_CONTEXT',
        payload: { url: exact, grantRevision, include: ['annotations', 'explanations'] },
      },
      owner,
    );
  const before = store.connection.selectValue('SELECT total_changes()');
  const result = await read(profile);
  expect(result).toMatchObject({
    url,
    evidence: 'saved',
    annotations: [
      {
        id: 'note',
        author,
        comment: 'My note',
        quote: 'quoted words',
        prefix: 'before',
        suffix: 'after',
        hasImage: true,
        replies: [{ text: 'Saved reply', author: { kind: 'agent', name: 'Reviewer' } }],
      },
    ],
  });
  expect(result.explanations).toHaveLength(2);
  expect(result.explanations).toContainEqual(
    expect.objectContaining({
      id: next.id,
      question: 'Why?',
      explanation: 'Because.',
      author: 'model',
    }),
  );
  expect(JSON.stringify(result)).not.toMatch(
    /Frozen|Private title|base64|Their note|unfinished|systemPrompt|operations/,
  );
  const sibling = await read(other);
  expect(sibling.annotations?.[0]?.comment).toBe('Their note');
  expect(sibling.explanations).toEqual(result.explanations);
  for (const path of ['#heading', '?page=1', '/'])
    expect(await read(profile, url + path)).toMatchObject({ annotations: [], explanations: [] });
  expect(store.connection.selectValue('SELECT total_changes()')).toBe(before);
  expect(
    store.connection.selectValue('SELECT count(*) FROM llm_run WHERE viewed_at IS NOT NULL'),
  ).toBe(0);
  expect(store.connection.selectValue("SELECT count(*) FROM llm_run WHERE status='queued'")).toBe(
    1,
  );
  store.connection.exec({
    sql: 'UPDATE history_entry SET masked_at=? WHERE id IN (?,?)',
    bind: [Date.now(), initial, 'reply'],
  });
  expect(await read(profile)).toMatchObject({
    annotations: [{ replies: [] }],
    explanations: [{ id: next.id }],
  });
  await executeHistory(
    store,
    {
      type: 'DB_ANNOTATION',
      payload: {
        scope,
        author,
        operation: {
          action: 'change',
          changes: [{ id: 'note', revision: 2, operationId: 'delete', action: 'delete' }],
        },
      },
    },
    profile,
  );
  expect((await read(profile)).annotations).toEqual([]);
});

it('bounds context pages and rejects cursors from another profile, URL, grant revision or collection', async () => {
  const store = history();
  const url = submission().snapshot.page.url;
  const owner = randomUUID();
  const scope = {
    url,
    grantRevision: randomUUID(),
    include: ['explanations'],
  } satisfies import('../shared/protocol/history-types.ts').DbOperations['DB_TOOL_READING_CONTEXT']['payload'];
  for (let n = 0; n < 12; n++) {
    const payload = submission('s' + n);
    payload.snapshot.anchor.exact = payload.snapshot.text = 'quote ' + n;
    const runId = (await executeHistory(store, { type: 'DB_SUBMIT', payload })).run!.id;
    await executeHistory(store, { type: 'DB_CLAIM', payload: { runId } });
    await executeHistory(store, { type: 'DB_SAVING', payload: { runId } });
    await executeHistory(store, {
      type: 'DB_FINISH',
      payload: { runId, status: 'completed', raw: '漢'.repeat(40000), latencyMs: 1 },
    });
  }
  const read = (payload: typeof scope & { cursor?: string }, profile = owner) =>
    executeHistory(store, { type: 'DB_TOOL_READING_CONTEXT', payload }, profile);
  const first = await read(scope);
  expect(first.cursor).toBeTruthy();
  expect(first).not.toHaveProperty('annotations');
  const more = { ...scope, cursor: first.cursor! };
  await expect(read(more, randomUUID())).rejects.toThrow(/cursor/);
  await expect(read({ ...more, url: url + '#new' })).rejects.toThrow(/cursor/);
  await expect(read({ ...more, grantRevision: randomUUID() })).rejects.toThrow(/cursor/);
  await expect(
    executeHistory(
      store,
      { type: 'DB_TOOL_READING_CONTEXT', payload: { ...more, include: ['annotations'] } },
      owner,
    ),
  ).rejects.toThrow(/cursor/);
  const turns = new Set<string>();
  let page = first;
  for (;;) {
    expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThan(1024 * 1024);
    for (const turn of page.explanations!) {
      expect(turn.truncated).toBe(true);
      expect(turns.has(turn.id)).toBe(false);
      turns.add(turn.id);
    }
    if (!page.cursor) break;
    page = await read({ ...scope, cursor: page.cursor });
  }
  expect(turns.size).toBe(12);
});
