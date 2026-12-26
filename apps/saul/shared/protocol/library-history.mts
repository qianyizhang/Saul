import { z } from 'zod';
import { isId } from '../model/value.mts';

export const historyVisibility = z.enum(['visible', 'masked', 'all']);
export const librarySnapshot = z.string().regex(/^[a-f0-9]{64}$/);
export const libraryFilters = {
  limit: z.number().int().nonnegative().optional(),
  searchQuery: z.string().max(1000).optional(),
  bookmarksOnly: z.boolean().optional(),
};

const id = z.custom<string>(isId);
const revision = z.number().int().nonnegative();
const selection = z.object({ selectionId: id });
const change = selection.extend({ expectedRevision: revision.optional() });
const empty = z.undefined();

// These operations are exposed to the workspace. Internal runner commands stay out of this list.
// Visibility and revision travel separately on the native wire.
export const libraryInputs = {
  DB_HISTORY_PAGE: z.object({
    ...libraryFilters,
    cursor: z.string().max(4096).optional(),
    visibility: historyVisibility.optional(),
  }),
  DB_DELETE_SELECTION: change.extend({ stopRunId: id.optional() }),
  DB_RESTORE_SELECTION: change,
  DB_PURGE_SELECTION: selection.extend({ expectedRevision: revision }),
  DB_IMAGE: selection.extend({ runId: id.optional() }),
  DB_RUNS: selection,
  DB_PASSAGE: selection,
  DB_SET_BOOKMARK: change.extend({ bookmarked: z.boolean() }),
  DB_VIEW: selection.extend({ runId: id }),
  DB_LIBRARY_MASK_SNAPSHOT: empty,
  DB_MASK_LIBRARY: z.strictObject({ operationId: z.uuid(), expectedSnapshot: librarySnapshot }),
  DB_EXPORT_MARKDOWN: empty,
  DB_UNREAD: empty,
};

export type LibraryPayloads = {
  [K in keyof typeof libraryInputs]: z.infer<(typeof libraryInputs)[K]>;
};
export type HistoryVisibility = z.infer<typeof historyVisibility>;
