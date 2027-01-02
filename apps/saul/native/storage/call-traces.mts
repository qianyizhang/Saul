import {
  traceEvent,
  type TraceEvent,
  type TraceOperations,
} from '../../shared/protocol/call-traces.mts';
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
      sql: 'UPDATE saul_call_event SET run_id=? WHERE owner=? AND trace_id=?',
      bind: [run, owner, event.traceId],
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
  event: Omit<TraceEvent, 'traceId' | 'at' | 'runId'>,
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

export function readTraces(
  db: SqlDatabase,
  owner: string,
  query: TraceOperations['DB_TOOL_CALL_TRACES']['payload'],
) {
  if (!available(db)) return { events: [], more: false };
  const limit = query.limit ?? 50;
  const filters = [
    'e.owner=?',
    'e.recorded>=?',
    `NOT EXISTS(SELECT 1 FROM history_record r WHERE r.collection='calls' AND r.id=e.run_id AND r.masked_at IS NOT NULL)`,
    `NOT EXISTS(SELECT 1 FROM history_entry i WHERE i.collection='calls' AND i.record_id=e.run_id AND i.masked_at IS NOT NULL)`,
  ];
  const bind: SqlValue[] = [owner, Date.now() - week];
  if (query.traceId) {
    filters.push('e.trace_id=?');
    bind.push(query.traceId);
  }
  if (query.runId) {
    filters.push('e.run_id=?');
    bind.push(query.runId);
  }
  if (query.after !== undefined) {
    filters.push('e.sequence>?');
    bind.push(query.after);
  }
  if (query.before !== undefined) {
    filters.push('e.sequence<?');
    bind.push(query.before);
  }
  const forward = query.after !== undefined;
  const rows = db.selectObjects(
    `SELECT e.sequence,e.data FROM saul_call_event e WHERE ${filters.join(' AND ')}
    ORDER BY e.sequence ${forward ? 'ASC' : 'DESC'} LIMIT ?`,
    [...bind, limit + 1],
  );
  const events = rows.slice(0, limit).map((row) => ({
    ...traceEvent.parse(JSON.parse(String(row.data))),
    sequence: Number(row.sequence),
  }));
  return { events: forward ? events : events.reverse(), more: rows.length > limit };
}
