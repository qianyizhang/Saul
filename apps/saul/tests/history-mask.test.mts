import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { SharedHistory } from '../native/storage/history.mts';
import {
  createHistoryRequest,
  LIBRARY_MASK_CONFLICT,
} from '../shared/protocol/history-protocol.mts';
import type { DbRequest } from '../shared/protocol/history-types.ts';

const day = 24 * 60 * 60 * 1000;

it('masks the confirmed Library atomically and replays only its original acknowledgement', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saul-library-mask-'));
  const history = new SharedHistory(directory);
  const { connection } = history;
  const owner = randomUUID();
  const browserId = 'search-selection';
  const nativeId = randomUUID();
  const priorId = randomUUID();
  const activeId = randomUUID();
  const concurrentId = randomUUID();
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  const fixture = readFileSync(
    new URL('../../../contracts/fixtures/history-search.sql', import.meta.url),
    'utf8',
  );
  const send = (message: DbRequest) =>
    history.run(createHistoryRequest(owner, randomUUID(), message));
  const native = (id: string, status = 'completed') =>
    connection.exec({
      sql: 'INSERT INTO ez_entry(id,created_at,data) VALUES(?,?,?)',
      bind: [
        id,
        now,
        JSON.stringify({ query: 'Synthetic lookup', response: 'Answer', model: 'fixture', status }),
      ],
    });
  const maskAt = (id: string) =>
    connection.selectValue('SELECT masked_at FROM history_record WHERE id=?', [id]);
  const snapshot = async () =>
    String((await send({ type: 'DB_LIBRARY_MASK_SNAPSHOT', payload: undefined })).value);
  const move = (expectedSnapshot: string, operationId = randomUUID()) =>
    send({ type: 'DB_MASK_LIBRARY', payload: { expectedSnapshot, operationId } });
  const markPrior = (id: string, entry = false) =>
    connection.exec({
      sql: `UPDATE ${entry ? 'history_entry' : 'history_record'} SET masked_at=? WHERE id=?`,
      bind: [now - day, id],
    });
  try {
    connection.exec(fixture);
    expect(await snapshot()).toBe(
      'ecc2f4f313d3c5bd62a72e56bb67f9af6fc0b81dd65cd1c4bf48d822776ee1d0',
    );
    native(nativeId);
    native(priorId);
    markPrior(priorId);
    markPrior('search-old', true);
    connection.exec("INSERT INTO digest_batch(id,created_at,data) VALUES ('call',1,'{}');");
    connection.exec({
      sql: "INSERT INTO browser_annotation(owner,id,url,body) VALUES (?, 'note', 'https://fixture.test/', '{}')",
      bind: [owner],
    });

    native(activeId, 'pending');
    const pendingNative = await snapshot();
    const failedOperation = randomUUID();
    await expect(move(pendingNative, failedOperation)).rejects.toThrow('request in EZ');
    expect(maskAt(browserId)).toBeNull();
    expect(maskAt(nativeId)).toBeNull();
    connection.exec({
      sql: "UPDATE ez_entry SET data=json_set(data,'$.status','cancelled') WHERE id=?",
      bind: [activeId],
    });
    await expect(move(pendingNative, failedOperation)).rejects.toThrow(LIBRARY_MASK_CONFLICT);
    expect(maskAt(activeId)).toBeNull();

    connection.exec("UPDATE llm_run SET status='running' WHERE id='search-new'");
    await expect(move(await snapshot())).rejects.toThrow('request in Saul');
    expect(maskAt(nativeId)).toBeNull();
    connection.exec("UPDATE llm_run SET status='completed' WHERE id='search-new'");

    const confirmed = await snapshot();
    const operation = randomUUID();
    const acknowledgement = await move(confirmed, operation);
    expect(acknowledgement).toEqual({ type: 'result', value: null, revision: 0 });
    expect(maskAt(browserId)).toBe(now);
    expect(maskAt(nativeId)).toBe(now);
    expect(maskAt(priorId)).toBe(now - day);
    expect(maskAt('call')).toBeNull();
    expect(maskAt('note')).toBeNull();
    const browserRevision = Number(
      connection.selectValue('SELECT revision FROM history_record WHERE id=?', [browserId]),
    );
    await send({
      type: 'DB_RESTORE_SELECTION',
      payload: { selectionId: browserId, expectedRevision: browserRevision },
    });
    native(concurrentId);
    clock.mockReturnValue(now + day);
    expect(await move(confirmed, operation)).toEqual(acknowledgement);
    expect(maskAt(browserId)).toBeNull();
    expect(maskAt(concurrentId)).toBeNull();
    expect(maskAt(nativeId)).toBe(now);
    expect(maskAt(priorId)).toBe(now - day);
    expect(
      connection.selectValue("SELECT masked_at FROM history_entry WHERE id='search-old'"),
    ).toBe(now - day);
    await expect(move(await snapshot(), operation)).rejects.toThrow('different History input');
    await expect(
      send({
        type: 'DB_PURGE_SELECTION',
        payload: { selectionId: browserId, expectedRevision: browserRevision + 1 },
      }),
    ).rejects.toThrow('Recently deleted');

    clock.mockReturnValue(now + 364 * day);
    await send({ type: 'DB_HISTORY_PAGE', payload: { visibility: 'masked' } });
    expect(maskAt(priorId)).toBeUndefined();
    expect(maskAt(nativeId)).toBe(now);
    clock.mockReturnValue(now + 365 * day);
    await send({ type: 'DB_HISTORY_PAGE', payload: { visibility: 'masked' } });
    expect(maskAt(nativeId)).toBeUndefined();
    expect(await move(confirmed, operation)).toEqual(acknowledgement);
    expect(maskAt(concurrentId)).toBeNull();
  } finally {
    clock.mockRestore();
    history.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
