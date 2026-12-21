import type { DbOperations } from '../../shared/protocol/history-types.ts';
import { historyTextLimit } from '../../shared/protocol/history-tools.mts';
import { historyCursor } from './history-cursor.ts';
import { annotationEvidence } from './annotations.mts';
import type { SqlDatabase } from './sql.ts';

type Context = DbOperations['DB_TOOL_READING_CONTEXT'];

// Page the visible IDs first. The two collections have different owners and
// neither authorizes a lookup by canonical URL, tab, share or arbitrary ID.
export function savedReadingContext(
  db: SqlDatabase,
  owner: string,
  { url, include, grantRevision, cursor }: Context['payload'],
): Context['result'] {
  const page = historyCursor([owner, 'reading.saved-context', grantRevision, url, include], cursor);
  const offset = page.read() ?? 0;
  const result: Context['result'] = { url, evidence: 'saved' };
  const queries: string[] = [];
  const bind: string[] = [];
  if (include.includes('annotations')) {
    result.annotations = [];
    queries.push(`SELECT 'annotation' AS kind,a.id AS item_id,json_extract(a.body,'$.createdAt') AS created
      FROM browser_annotation a JOIN history_record r
        ON r.collection='annotations' AND r.owner=a.owner AND r.id=a.id
      WHERE a.owner=? AND a.url=? AND a.deleted_at IS NULL AND r.masked_at IS NULL`);
    bind.push(owner, url);
  }
  if (include.includes('explanations')) {
    result.explanations = [];
    queries.push(`SELECT 'explanation' AS kind,l.id AS item_id,l.created_at AS created
      FROM page p JOIN selection s ON s.page_id=p.id JOIN llm_run l ON l.selection_id=s.id
      JOIN history_record r ON r.collection='library-browser' AND r.owner='' AND r.id=s.id
      JOIN history_entry e ON e.collection=r.collection AND e.owner=r.owner AND e.record_id=r.id AND e.id=l.id
      WHERE p.url=? AND r.masked_at IS NULL AND e.masked_at IS NULL AND l.status='completed'
        AND COALESCE(json_extract(l.input_json,'$.preset.capability'),'write')='write'`);
    bind.push(url);
  }
  const keys = db.selectObjects(
    queries.join(' UNION ALL ') + ' ORDER BY created DESC,kind,item_id LIMIT 11 OFFSET ?',
    [...bind, offset],
  );
  // Leave room for the URL, cursor and native message envelope, including JSON escaping.
  let bytes = 0;
  for (const [index, key] of keys.entries()) {
    if (index === 10 || bytes > 256 * 1024) {
      result.cursor = page.write(offset + index);
      break;
    }
    const id = String(key.item_id);
    if (key.kind === 'annotation') {
      const note = annotationEvidence(db, owner, id);
      bytes += Buffer.byteLength(JSON.stringify(note));
      result.annotations!.push(note);
    } else {
      const row = db.selectObject(
        `SELECT s.id, s.anchor_exact, s.text, s.prefix, s.suffix, s.bookmarked_at,
        json_extract(l.input_json,'$.followUpQuestion') AS question,l.response_raw
        FROM llm_run l JOIN selection s ON s.id=l.selection_id WHERE l.id=?`,
        [id],
      )!;
      const quote = String(row.anchor_exact || row.text);
      const answer = String(row.response_raw ?? '');
      const question = String(row.question ?? '');
      const clip = (text: string) =>
        text.slice(0, historyTextLimit).replace(/[\ud800-\udbff]$/, '');
      const turn = {
        id,
        selectionId: String(row.id),
        createdAt: Number(key.created),
        bookmarked: row.bookmarked_at != null,
        quote: clip(quote),
        prefix: String(row.prefix ?? '').slice(-80),
        suffix: String(row.suffix ?? '').slice(0, 80),
        ...(question && { question: clip(question) }),
        explanation: clip(answer),
        author: 'model' as const,
        truncated: [quote, question, answer].some((t) => t.length > historyTextLimit),
      };
      bytes += Buffer.byteLength(JSON.stringify(turn));
      result.explanations!.push(turn);
    }
  }
  return result;
}
