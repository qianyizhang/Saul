import { isRecord } from '../../shared/model/value.mts';
import { seedPersistedHistory } from './database-harness.ts';
import { expect, test } from './fixtures.ts';

test.use({ databaseFixtures: true });

test('bulk masking against an older helper never falls back to permanent clear', async ({
  sandbox,
  fixtureServer,
}) => {
  const browser = await sandbox.launch();
  const { popup, worker } = browser;
  await seedPersistedHistory(browser, fixtureServer.origin + '/legacy-helper', 2);
  const commands: Record<string, unknown>[] = [];
  sandbox.inspectHistoryRequests((request) => {
    if (!isRecord(request) || !isRecord(request.command)) return;
    const { command } = request;
    commands.push(command);
    if (command.kind === 'mask-library')
      throw new Error('Invalid History request. command.kind: Invalid input');
    if (command.view === 'library.mask-snapshot')
      throw new Error('Unsupported History view or change.');
  });
  await popup.getByRole('button', { name: 'History', exact: true }).click();
  await popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
  await popup
    .getByRole('button', { name: 'Move all history to Recently deleted…', exact: true })
    .click();
  await expect(
    popup.getByText(
      'Update Saul and its local storage helper together, then reload Saul in Chrome.',
    ),
  ).toBeVisible();
  await expect(popup.getByRole('dialog')).toHaveCount(0);
  expect(commands.some(({ kind }) => kind === 'mask-library' || kind === 'clear')).toBe(false);
  const oldWorkspaceReply = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      target: 'saul-workspace',
      message: { type: 'DB_CLEAR_HISTORY' },
    }),
  );
  expect(oldWorkspaceReply.success).toBe(false);
  const snapshot = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      target: 'saul-workspace',
      message: { type: 'DB_LIBRARY_MASK_SNAPSHOT' },
    }),
  );
  expect(snapshot).toMatchObject({
    success: false,
    error: 'Unsupported History view or change.',
  });
  const oldOffscreenReply = await worker.evaluate(() =>
    chrome.runtime.sendMessage({ target: 'saul-offscreen', operation: 'delete' }),
  );
  expect(oldOffscreenReply).toMatchObject({ success: false });
  const operationId = '799c6695-f0ce-42b6-ae7b-14b78876342b';
  const mutation = await popup.evaluate(
    (operationId) =>
      chrome.runtime.sendMessage({
        target: 'saul-workspace',
        message: {
          type: 'DB_MASK_LIBRARY',
          payload: { operationId, expectedSnapshot: 'a'.repeat(64) },
        },
      }),
    operationId,
  );
  expect(mutation).toMatchObject({
    success: false,
    error: 'Invalid History request. command.kind: Invalid input',
  });
  expect(
    commands.filter(({ kind }) => kind === 'mask-library' || kind === 'clear' || kind === 'purge'),
  ).toEqual([{ kind: 'mask-library', expectedSnapshot: 'a'.repeat(64) }]);
  const visible = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      target: 'saul-workspace',
      message: { type: 'DB_HISTORY_PAGE', payload: { visibility: 'visible' } },
    }),
  );
  expect(visible.success).toBe(true);
  expect(visible.result.items).toHaveLength(2);
});

test('retrying a confirmed move after an invalid acknowledgement preserves concurrent records', async ({
  sandbox,
  fixtureServer,
}) => {
  const browser = await sandbox.launch();
  const { popup } = browser;
  await seedPersistedHistory(browser, fixtureServer.origin + '/before-uncertain-move', 2);
  const attempts: Record<string, unknown>[] = [];
  sandbox.rewriteHistoryReplies((request, reply) => {
    if (!isRecord(request) || !isRecord(request.command) || request.command.kind !== 'mask-library')
      return reply;
    attempts.push(request);
    return attempts.length === 1 ? { type: 'result', value: null } : reply;
  });
  await popup.getByRole('button', { name: 'History', exact: true }).click();
  await popup.getByRole('button', { name: 'Recently deleted', exact: true }).click();
  await popup
    .getByRole('button', { name: 'Move all history to Recently deleted…', exact: true })
    .click();
  await popup
    .getByRole('dialog')
    .getByRole('button', { name: 'Move all history', exact: true })
    .click();
  const retry = popup.getByRole('button', { name: 'Retry this move', exact: true });
  await expect(retry).toBeVisible();
  const concurrentRestore = await popup.evaluate(async () => {
    function workspace(type: string, payload: unknown) {
      return chrome.runtime.sendMessage({ target: 'saul-workspace', message: { type, payload } });
    }
    const masked = await workspace('DB_HISTORY_PAGE', { visibility: 'masked' });
    const row = masked.result.items[0];
    return workspace('DB_RESTORE_SELECTION', {
      selectionId: row.selectionId,
      expectedRevision: row.revision,
    });
  });
  expect(concurrentRestore).toMatchObject({ success: true });
  await retry.click();
  await expect(popup.getByText('Library history moved to Recently deleted.')).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  const count = (visibility: 'visible' | 'masked') =>
    popup.evaluate(async (visibility) => {
      const reply = await chrome.runtime.sendMessage({
        target: 'saul-workspace',
        message: { type: 'DB_HISTORY_PAGE', payload: { visibility } },
      });
      if (!reply.success) throw new Error(reply.error);
      return reply.result.items.length;
    }, visibility);
  expect(await count('visible')).toBe(1);
  expect(await count('masked')).toBe(1);
});
