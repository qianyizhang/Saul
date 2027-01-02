import {
  traceEvent,
  type TraceEvent,
  type TraceOperations,
} from '../../shared/protocol/history-traces.mts';
import type { SqlDatabase, SqlValue } from './sql.ts';

const week = 7 * 86400_000;
const capacity = 4096;

// Saul-only extension of History v5. An older database is readable before its first trace write.
function prepare(db: SqlDatabase) {
  if (available(db)) return;
  db.exec(`
    CREATE TABLE saul_call_event (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      owner TEXT NOT NULL, trace_id TEXT NOT NULL, run_id TEXT,
      recorded INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data))
    );
    CREATE INDEX saul_call_profile ON saul_call_event(owner,sequence);
    CREATE INDEX saul_call_run ON saul_call_event(run_id);
    CREATE INDEX saul_call_trace ON saul_call_event(owner,trace_id);
    CREATE TRIGGER saul_call_purge AFTER DELETE ON digest_batch BEGIN
      DELETE FROM saul_call_event WHERE run_id=old.id OR trace_id=old.id;
    END;
  `);
}
function available(db: SqlDatabase) {
  return db.selectValue(
    "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='saul_call_event'",
  );
}
export function appendTrace(db: SqlDatabase, owner: string, input: TraceEvent) {
  const event = traceEvent.parse(input);
  prepare(db);
  const now = Date.now();
  const run =
    event.runId ??
    db.selectValue(
      'SELECT run_id FROM saul_call_event WHERE owner=? AND trace_id=? AND run_id IS NOT NULL LIMIT 1',
      [owner, event.traceId],
    ) ??
    event.traceId;
  if (
    db.selectValue(
      "SELECT 1 FROM history_tombstone WHERE collection='calls' AND id=? AND owner=''",
      [run],
    )
  )
    return;
  if (event.runId && event.runId !== event.traceId)
    db.exec({
      sql: 'UPDATE saul_call_event SET run_id=? WHERE owner=? AND trace_id=? AND run_id IS NOT ?',
      bind: [run, owner, event.traceId, run],
    });
  db.exec({
    sql: 'INSERT INTO saul_call_event(owner,trace_id,run_id,recorded,data) VALUES(?,?,?,?,?)',
    bind: [owner, event.traceId, run, now, JSON.stringify(event)],
  });
  db.exec({
    sql: 'DELETE FROM saul_call_event WHERE recorded<? OR (owner=? AND sequence <= (SELECT sequence FROM saul_call_event WHERE owner=? ORDER BY sequence DESC LIMIT 1 OFFSET ?))',
    bind: [now - week, owner, owner, capacity],
  });
}

// Semantic transitions commit with their corresponding History write. Diagnostics
// cannot turn an otherwise successful save into a failure.
export function recordTransition(
  db: SqlDatabase,
  owner: string,
  id: string,
  event: Omit<TraceEvent, 'traceId' | 'at' | 'runId'> & { traceId?: string },
) {
  if (!traceEvent.shape.traceId.safeParse(id).success) return;
  try {
    db.transaction(() =>
      appendTrace(db, owner, { traceId: id, runId: id, at: Date.now(), ...event }),
    );
  } catch {
    console.warn('[Saul] Could not record Call transition.');
  }
}

type Query = TraceOperations['DB_TOOL_TRACES']['payload'];
type Overview = TraceOperations['DB_TOOL_TRACE_OVERVIEW']['payload'];

// Visibility is applied before filtering, aggregation and pagination.
function visible(db: SqlDatabase, owner: string, q: Query | Overview) {
  const scope = q.scope ?? 'calls';
  const cutoff = Date.now() - week;
  const bind: SqlValue[] = [];
  let source: string;
  if (scope === 'calls') {
    if (!available(db)) return;
    source = `SELECT e.sequence,e.trace_id,e.run_id,e.data FROM saul_call_event e
      LEFT JOIN digest_batch b ON b.id=e.run_id
      WHERE e.owner=? AND e.recorded>=? AND (b.id IS NULL OR (b.owner=? AND EXISTS(
        SELECT 1 FROM history_record r JOIN history_entry i
          ON (i.collection,i.owner,i.record_id)=(r.collection,r.owner,r.id)
        WHERE r.collection='calls' AND r.id=b.id AND r.owner=''
          AND r.masked_at IS NULL AND i.masked_at IS NULL
          AND (json_extract(e.data,'$.page') IS NULL OR i.id=CAST(json_extract(e.data,'$.page') AS TEXT))
      )))`;
    bind.push(owner, cutoff, owner);
  } else {
    if (!db.selectValue("SELECT 1 FROM sqlite_schema WHERE name='history_attempt_event'")) return;
    const collection = {
      reading: 'library-browser',
      annotations: 'annotations',
      ez: 'library-native',
    }[scope];
    const id = scope === 'ez' ? "'ez:'||e.attempt_id" : 'e.attempt_id';
    source = `SELECT e.sequence,${id} AS trace_id,${id} AS run_id,
      json_patch(json_object('traceId',${id},'runId',${id},'attemptId',${id},'at',e.recorded,
        'kind','attempt.'||CASE WHEN e.status IN ('pending','running') THEN 'started' ELSE e.status END),
        json_object('durationMs',CASE WHEN typeof(duration_ms)='integer' AND duration_ms BETWEEN 0 AND 9007199254740991 THEN duration_ms END,
         'inputTokens',CASE WHEN typeof(input_tokens)='integer' AND input_tokens BETWEEN 0 AND 9007199254740991 THEN input_tokens END,
         'outputTokens',CASE WHEN typeof(output_tokens)='integer' AND output_tokens BETWEEN 0 AND 9007199254740991 THEN output_tokens END)) AS data
      FROM history_attempt_event e
      JOIN history_record r ON (r.collection,r.owner,r.id)=(e.collection,e.owner,e.record_id)
      JOIN history_entry i ON (i.collection,i.owner,i.record_id,i.id)=(e.collection,e.owner,e.record_id,e.attempt_id)
      WHERE r.masked_at IS NULL AND i.masked_at IS NULL AND e.collection=? AND e.owner=? AND e.recorded>=?
      AND e.attempt_id GLOB '????????-????-????-????-????????????'
      AND length(replace(e.attempt_id,'-',''))=32 AND e.attempt_id NOT GLOB '*[^0-9a-fA-F-]*'`;
    bind.push(collection, scope === 'annotations' ? owner : '', cutoff);
    if (scope === 'annotations') {
      source +=
        ' AND e.record_id=? AND EXISTS(SELECT 1 FROM browser_annotation a WHERE a.owner=e.owner AND a.id=e.record_id AND a.deleted_at IS NULL)';
      bind.push(q.annotationId!);
    }
    if (scope === 'ez')
      source +=
        " AND EXISTS(SELECT 1 FROM ez_entry x WHERE x.id=e.record_id AND json_extract(x.data,'$.status')!='pending')";
  }
  if (q.runId) {
    source = 'SELECT * FROM (' + source + ') WHERE run_id=?';
    bind.push(q.runId);
  }
  return { source, bind };
}

export function readTraces(
  db: SqlDatabase,
  owner: string,
  query: Query,
): TraceOperations['DB_TOOL_TRACES']['result'] {
  const view = visible(db, owner, query);
  if (!view) return { events: [], more: false };
  const { source, bind } = view;
  const limit = query.limit ?? 10;
  const filters = ['1'];
  if (query.traceId) {
    filters.push('trace_id=?');
    bind.push(query.traceId);
  }
  const forward = query.after !== undefined;
  const cursor = query.after ?? query.before;
  if (cursor !== undefined) {
    filters.push(forward ? 'sequence>?' : 'sequence<?');
    bind.push(cursor);
  }
  const rows = db.selectObjects(
    `SELECT sequence,data FROM (${source}) WHERE ${filters.join(' AND ')}
    ORDER BY sequence ${forward ? 'ASC' : 'DESC'} LIMIT ?`,
    [...bind, limit + 1],
  );
  const events = [];
  let bytes = 0;
  for (const row of rows.slice(0, limit)) {
    const event = {
      ...traceEvent.parse(JSON.parse(String(row.data))),
      sequence: Number(row.sequence),
    };
    bytes += Buffer.byteLength(JSON.stringify(event)) + 1;
    if (bytes > 8000) break;
    events.push(event);
  }
  const more = rows.length > events.length;
  const next = events.at(-1)?.sequence;
  return {
    events: forward ? events : events.reverse(),
    more,
    ...(more && (forward ? { nextAfter: next } : { nextBefore: next })),
  };
}

export function readTraceOverview(db: SqlDatabase, owner: string, query: Overview) {
  const view = visible(db, owner, query);
  if (!view) return { traces: [], more: false };
  const { source, bind } = view;
  const limit = query.limit ?? 5;
  if (query.before !== undefined) bind.push(query.before);
  const rows = db.selectObjects(
    `WITH events AS (${source}), fields AS (
      SELECT sequence,trace_id,json_extract(data,'$.runId') AS run,
        json_extract(data,'$.at') AS at,json_extract(data,'$.kind') AS kind,
        json_extract(data,'$.attemptId') AS attempt,json_extract(data,'$.durationMs') AS duration FROM events
    ), ranked AS (SELECT *,first_value(kind) OVER (PARTITION BY trace_id ORDER BY sequence DESC) AS latest,
      first_value(kind) OVER (PARTITION BY trace_id ORDER BY duration DESC,sequence DESC) AS slowest FROM fields)
    SELECT trace_id,max(run) AS run,max(sequence) AS seq,max(at) AS at,max(at)-min(at) AS elapsed,
      count(*) AS events,count(DISTINCT attempt) AS attempts,sum(kind='model.requested') AS requests,
      sum(kind LIKE '%.failed' OR kind LIKE '%.interrupted' OR kind='input.blocked') AS failures,
      latest,slowest,max(duration) AS duration FROM ranked GROUP BY trace_id
      HAVING 1 ${query.failedOnly ? 'AND failures>0' : ''} ${query.before !== undefined ? 'AND max(sequence)<?' : ''}
      ORDER BY seq DESC LIMIT ?`,
    [...bind, limit + 1],
  );
  const more = rows.length > limit;
  const traces = rows.slice(0, limit).map((r) => ({
    traceId: r.trace_id,
    ...(r.run && { runId: r.run }),
    at: r.at,
    last: r.latest,
    elapsedMs: r.elapsed,
    events: r.events,
    attempts: r.attempts,
    requests: r.requests,
    failures: r.failures,
    ...(r.duration != null && { slowest: r.slowest, durationMs: r.duration }),
  }));
  return { traces, more, ...(more && { nextBefore: rows[limit - 1]!.seq }) };
}

export function readCallResult(
  db: SqlDatabase,
  owner: string,
  { runId, page = 0, offset = 0 }: TraceOperations['DB_TOOL_CALL']['payload'],
) {
  const row = db.selectObject(
    `SELECT json_extract(i.data,'$.status') AS status,
    coalesce(json_extract(i.data,'$.finalText'),json_extract(i.data,'$.summary')) AS output
    FROM digest_batch b JOIN digest_item i ON i.batch_id=b.id
    JOIN history_record r ON r.collection='calls' AND r.id=b.id AND r.owner=''
    JOIN history_entry h ON h.collection='calls' AND h.record_id=b.id AND h.owner='' AND h.id=CAST(i.position AS TEXT)
    WHERE b.id=? AND b.owner=? AND i.position=? AND r.masked_at IS NULL AND h.masked_at IS NULL`,
    [runId, owner, page],
  );
  if (!row) throw Error('Call result unavailable.');
  const text = row.status === 'completed' ? String(row.output ?? '') : '';
  if (offset > text.length) throw Error('Invalid Call offset.');
  let end = offset + 4000;
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) end--;
  return {
    runId,
    page,
    status: row.status,
    ...(row.status === 'completed' && { output: text.slice(offset, end) }),
    ...(end < text.length && { nextOffset: end }),
  };
}
