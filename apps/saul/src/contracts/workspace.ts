import type { z } from 'zod';
import type { DbOperations } from '../../shared/protocol/history-types.ts';
import { libraryInputs, historyVisibility } from '../../shared/protocol/library-history.mts';
import { isRecord } from '../../shared/model/value.mts';

export const HISTORY_WORKSPACE_TARGET = 'saul-workspace';
export type HistoryWorkspaceMessage<K extends WorkspaceDbType = WorkspaceDbType> = {
  target: typeof HISTORY_WORKSPACE_TARGET;
  message: WorkspaceRequest<K>;
};
export type HistoryWorkspaceReply<K extends WorkspaceDbType> = DbOperations[K]['result'];

// The workspace can read visible or masked rows. Only trusted runner callers may request both.
const workspaceVisibility = historyVisibility.exclude(['all']);
export type WorkspaceVisibility = z.infer<typeof workspaceVisibility>;
const workspaceInputs = {
  ...libraryInputs,
  DB_HISTORY_PAGE: libraryInputs.DB_HISTORY_PAGE.extend({
    visibility: workspaceVisibility.optional(),
  }),
};
export type WorkspaceDbType = keyof typeof workspaceInputs;

export type WorkspaceRequest<K extends WorkspaceDbType = WorkspaceDbType> = {
  [P in K]: { type: P; payload: z.infer<(typeof workspaceInputs)[P]> };
}[K];

function isWorkspaceType(type: unknown): type is WorkspaceDbType {
  return typeof type === 'string' && Object.hasOwn(workspaceInputs, type);
}

export function validateWorkspace(v: unknown): asserts v is WorkspaceRequest {
  if (!isRecord(v)) throw new Error('Invalid workspace request');
  if (!isWorkspaceType(v.type) || !workspaceInputs[v.type].safeParse(v.payload).success)
    throw new Error('Invalid or unavailable workspace operation');
}
