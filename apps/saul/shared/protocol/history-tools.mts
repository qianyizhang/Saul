import { z } from 'zod';
import { authorSchema, annotationReplySchema, pageUrl } from './annotations.ts';
import { wireObject } from './tool-schema.mts';

const cursor = z.string().min(1).max(4096);
const recordId = z.string().min(1).max(1024);
const source = z.enum(['saul', 'ez']);
const timestamp = z.number().int().nonnegative();
export const historySearch = wireObject({
  query: z.string().trim().min(1).max(1000),
  limit: z.number().int().min(1).max(50).optional(),
  cursor: cursor.optional(),
});
export const historySearchResult = z.object({
  items: z
    .array(
      z.object({
        id: recordId,
        source,
        createdAt: timestamp,
        title: z.string().max(200),
        excerpt: z.string().max(320),
      }),
    )
    .max(50),
  cursor: cursor.optional(),
});
export const historyRead = wireObject({
  id: recordId,
  cursor: cursor.optional(),
  textCursor: cursor.optional(),
});
export const historyTextLimit = 32000;
export const historyReadResult = z.object({
  id: recordId,
  source,
  attemptId: z.string(),
  createdAt: timestamp,
  status: z.string(),
  prompt: z.string().max(historyTextLimit),
  answer: z.string().max(historyTextLimit),
  cursor: cursor.optional(),
  textCursor: cursor.optional(),
});
export const contextQuery = wireObject({
  url: pageUrl,
  include: z
    .array(z.enum(['annotations', 'explanations']))
    .min(1)
    .max(2)
    .refine((values) => new Set(values).size === values.length, 'Choose each collection once.'),
  cursor: cursor.optional(),
});
export const contextRead = contextQuery.safeExtend({ grantRevision: z.uuid() });
const evidence = {
  id: recordId,
  createdAt: timestamp,
  quote: z.string(),
  prefix: z.string(),
  suffix: z.string(),
  truncated: z.boolean(),
};
export const contextResult = z.object({
  url: pageUrl,
  evidence: z.literal('saved'),
  annotations: z
    .array(
      z.strictObject({
        ...evidence,
        author: authorSchema,
        editedBy: authorSchema.optional(),
        updatedAt: timestamp,
        comment: z.string(),
        replies: z.array(annotationReplySchema),
        hasImage: z.boolean(),
        imageError: z.string().optional(),
      }),
    )
    .optional(),
  explanations: z
    .array(
      z.strictObject({
        ...evidence,
        selectionId: recordId,
        bookmarked: z.boolean(),
        question: z.string().optional(),
        explanation: z.string(),
        author: z.literal('model'),
      }),
    )
    .optional(),
  cursor: cursor.optional(),
});
export const libraryList = wireObject({
  query: historySearch.shape.query.optional(),
  bookmarksOnly: z.boolean().optional(),
  deleted: z.boolean().optional(),
  id: recordId.optional(),
  limit: z.number().int().min(1).max(50).optional(),
  cursor: cursor.optional(),
});
export const libraryItem = z.strictObject({
  ...historySearchResult.shape.items.element.shape,
  bookmarked: z.boolean(),
  deleted: z.boolean(),
  revision: z.number().int().nonnegative(),
});
export const libraryPage = z.strictObject({
  items: z.array(libraryItem).max(50),
  cursor: cursor.optional(),
});
export interface LibraryToolOperations {
  DB_TOOL_LIBRARY_LIST: {
    payload: z.infer<typeof libraryList>;
    result: z.infer<typeof libraryPage>;
  };
  DB_TOOL_READING_CONTEXT: {
    payload: z.infer<typeof contextRead>;
    result: z.infer<typeof contextResult>;
  };
  DB_TOOL_HISTORY_SEARCH: {
    payload: z.infer<typeof historySearch>;
    result: z.infer<typeof historySearchResult>;
  };
  DB_TOOL_HISTORY_READ: {
    payload: z.infer<typeof historyRead>;
    result: z.infer<typeof historyReadResult>;
  };
}
