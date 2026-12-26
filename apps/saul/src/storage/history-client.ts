import { isActiveReading } from '../../shared/model/reading.ts';
import type { HistoryItem } from '../../shared/protocol/history-types.ts';
import {
  HISTORY_WORKSPACE_TARGET,
  type HistoryWorkspaceMessage,
  type HistoryWorkspaceReply,
  type WorkspaceDbType,
  type WorkspaceRequest,
  type WorkspaceVisibility,
} from '../contracts/workspace';
import { request } from '../platform/chrome/messages';

export async function sendDbMessage<K extends WorkspaceDbType>(
  message: WorkspaceRequest<K>,
): Promise<HistoryWorkspaceReply<K>> {
  return request({
    target: HISTORY_WORKSPACE_TARGET,
    message,
  } satisfies HistoryWorkspaceMessage<K>);
}
export const fetchHistory = (
  limit: number,
  cursor: string | undefined,
  searchQuery: string,
  bookmarksOnly: boolean,
  visibility: WorkspaceVisibility,
) =>
  sendDbMessage({
    type: 'DB_HISTORY_PAGE',
    payload: { limit, cursor, searchQuery, bookmarksOnly, visibility },
  });
export const restoreHistorySelection = ({ selectionId, revision }: HistoryItem) =>
  sendDbMessage({
    type: 'DB_RESTORE_SELECTION',
    payload: { selectionId, expectedRevision: revision },
  });
export const purgeHistorySelection = async ({ selectionId, revision }: HistoryItem) => {
  if (revision === undefined)
    throw new Error('Reload Recently deleted before deleting this entry.');
  return sendDbMessage({
    type: 'DB_PURGE_SELECTION',
    payload: { selectionId, expectedRevision: revision },
  });
};
export const deleteHistorySelection = (
  { selectionId, revision, latest }: HistoryItem,
  { stop = false }: { stop?: boolean } = {},
) => {
  const stopRunId = stop && isActiveReading(latest.status) ? latest.id : undefined;
  return sendDbMessage({
    type: 'DB_DELETE_SELECTION',
    payload: { selectionId, expectedRevision: revision, stopRunId },
  });
};
export const LIBRARY_MASK_HELPER_UPDATE =
  'Update Saul and its local storage helper together, then reload Saul in Chrome.';

async function libraryMaskRequest<K extends 'DB_LIBRARY_MASK_SNAPSHOT' | 'DB_MASK_LIBRARY'>(
  message: WorkspaceRequest<K>,
): Promise<HistoryWorkspaceReply<K>> {
  try {
    return await sendDbMessage(message);
  } catch (cause) {
    if (
      cause instanceof Error &&
      (cause.message === 'Unsupported History view or change.' ||
        cause.message === 'Unknown workspace storage operation' ||
        cause.message.startsWith('Invalid History request. command.kind:'))
    )
      throw new Error(LIBRARY_MASK_HELPER_UPDATE, { cause });
    throw cause;
  }
}

export const fetchLibraryMaskSnapshot = () =>
  libraryMaskRequest({ type: 'DB_LIBRARY_MASK_SNAPSHOT', payload: undefined });
export const maskLibraryHistory = (operationId: string, expectedSnapshot: string) =>
  libraryMaskRequest({ type: 'DB_MASK_LIBRARY', payload: { operationId, expectedSnapshot } });
export const exportKnowledgeMarkdown = () =>
  sendDbMessage({ type: 'DB_EXPORT_MARKDOWN', payload: undefined });
export const setHistoryBookmark = ({ selectionId, revision, bookmarked }: HistoryItem) =>
  sendDbMessage({
    type: 'DB_SET_BOOKMARK',
    payload: { selectionId, bookmarked: !bookmarked, expectedRevision: revision },
  });
