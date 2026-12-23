import type { ToolArgs } from '../../shared/protocol/protocol.mts';
import { libraryPage } from '../../shared/protocol/history-tools.mts';
import { revisionOf } from '../../shared/model/revision';
import { runnerRequest } from '../platform/chrome/runner';
import { readToolHistory } from './storage-bridge';

type Edit = ToolArgs['saul_library_apply']['edit'];
async function find(id: string, deleted: boolean) {
  const page = libraryPage.parse(
    await readToolHistory({ type: 'DB_TOOL_LIBRARY_LIST', payload: { id, deleted, limit: 1 } }),
  );
  const item = page.items[0];
  if (!item || item.id !== id) throw Error('Library entry unavailable. List the Library again.');
  return item;
}

export async function changeLibrary(
  edit: Edit,
  grantRevision: string,
  review: string | undefined,
  check: () => Promise<void>,
) {
  const { id, change } = edit;
  const item = await find(id, change === 'restore');
  const bookmark = change === 'bookmark' || change === 'unbookmark';
  if (bookmark && item.bookmarked === (change === 'bookmark'))
    throw Error('Bookmark already in the requested state.');
  const token = await revisionOf([grantRevision, edit, item.revision]);
  if (review === undefined) return { item, change, review: token };
  if (token !== review) throw Error('Library entry changed. Preview again.');
  const payload = { selectionId: id, expectedRevision: item.revision };
  await check();
  try {
    if (change === 'delete') await runnerRequest({ operation: 'delete', ...payload });
    else if (change === 'restore')
      await runnerRequest({ operation: 'db', message: { type: 'DB_RESTORE_SELECTION', payload } });
    else
      await runnerRequest({
        operation: 'db',
        message: {
          type: 'DB_SET_BOOKMARK',
          payload: { ...payload, bookmarked: change === 'bookmark' },
        },
      });
  } catch (error) {
    if (error instanceof Error && /changed|active work|still running/.test(error.message))
      throw Error('Library changed or work is active. Refresh and preview again.', {
        cause: error,
      });
    throw Error('Library save not confirmed. Check the entry before trying again.', {
      cause: error,
    });
  }
  const saved = await find(id, change === 'delete').catch(() => undefined);
  if (!saved || (bookmark && saved.bookmarked !== (change === 'bookmark')))
    throw Error('Could not verify the saved change. Inspect the Library before retrying.');
  return saved;
}
