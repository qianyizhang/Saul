import type { TraceOperations } from './history-traces.mts';
import type { LibraryPayloads } from './library-history.mts';
import type { LibraryToolOperations } from './history-tools.mts';
import type { ReadingHistoryOperations } from './reading-history.mts';
import type { AnnotationDbOperations } from './annotation-attempts.ts';
import type { ModelActivity } from '../model/model-events.ts';
import type { DigestDbOperations } from '../model/call-batch.ts';
import type { SelectionSnapshot, ResolvedContext } from '../model/reading.ts';
import type { Recipe, ModelPreset } from '../model/presets.ts';

export type RunStatus =
  'queued' | 'running' | 'saving' | ReadingHistoryOperations['DB_FINISH']['payload']['status'];
export interface RunResult {
  id: string;
  status: RunStatus;
  responseRaw: string;
  hasImage?: boolean;
  capability?: 'write' | 'draw' | 'speak';
  imageOptions?: import('./shared-presets-contract.mts').SharedImageOptions;
  maskedAt?: number;
  /** Live runner state only; never inferred from elapsed time or persisted. */
  activity?: ModelActivity;
  error?: string;
  reason?: string;
  model: string;
  provider: string;
  createdAt: number;
  latencyMs?: number;
  recordedOptions?: {
    connectionName?: string;
    effort?: string;
    requestedServiceTier?: string;
    actualServiceTier?: string;
  };
  viewedAt?: number;
  recipe?: Pick<Recipe, 'id' | 'name'>;
  preset?: Pick<ModelPreset, 'id' | 'name'>;
  inspection?: Pick<RunInput, 'systemPrompt' | 'userPrompt' | 'context' | 'followUpQuestion'> & {
    inputValues?: Record<string, string>;
  };
}
export interface Passage {
  revision?: number;
  snapshot: SelectionSnapshot;
  bookmarked: boolean;
  latest: RunResult;
  completed?: RunResult;
  unread: boolean;
}
export type Submission = ReadingHistoryOperations['DB_SUBMIT']['payload'];
export type RunInput = Submission['input'];
export type QueuedRun = NonNullable<ReadingHistoryOperations['DB_SUBMIT']['result']['run']>;
export type { HistoryVisibility } from './library-history.mts';
export interface HistoryItem {
  maskedAt?: number;
  revision?: number;
  hasImage?: boolean;
  bookmarked: boolean;
  selectionId: string;
  selectedText: string;
  pageTitle: string;
  pageUrl: string;
  responseRaw: string;
  model: string;
  provider: string;
  latencyMs?: number;
  createdAt: number;
  latest: RunResult;
  completed?: RunResult;
  unread: boolean;
}

interface LibraryResults {
  DB_IMAGE: import('../model/image.ts').GeneratedImage | undefined;
  DB_PASSAGE: Passage | undefined;
  DB_RUNS: RunResult[];
  DB_UNREAD: number;
  DB_HISTORY_PAGE: { items: HistoryItem[]; cursor?: string };
  DB_LIBRARY_MASK_SNAPSHOT: string;
  DB_EXPORT_MARKDOWN: string;
  DB_DELETE_SELECTION: void;
  DB_RESTORE_SELECTION: void;
  DB_PURGE_SELECTION: void;
  DB_SET_BOOKMARK: void;
  DB_MASK_LIBRARY: void;
  DB_VIEW: void;
}
type LibraryOperations = {
  [K in keyof LibraryPayloads]: { payload: LibraryPayloads[K]; result: LibraryResults[K] };
};

export interface DbOperations
  extends
    TraceOperations,
    LibraryOperations,
    LibraryToolOperations,
    DigestDbOperations,
    AnnotationDbOperations,
    ReadingHistoryOperations {
  DB_IMAGE_CHUNK: {
    payload: {
      runId: string;
      offset: number;
      data: string;
      mediaType: 'image/png' | 'image/gif';
      last: boolean;
    };
    result: void;
  };
  DB_READING_RESOLVE: {
    payload: { snapshot: SelectionSnapshot; submissionId: string; recipeId: string };
    result: string | undefined;
  };
  DB_RECOVER: { payload: undefined; result: void };
  DB_PAGE: { payload: { url: string }; result: Passage[] };
  DB_CONTEXT: { payload: { selectionId: string; runId?: string }; result: ResolvedContext };
  DB_INPUT: { payload: { selectionId: string; runId?: string }; result: RunInput | undefined };
}
export type DbType = keyof DbOperations;
export type DbRequest<K extends DbType = DbType> = {
  [P in K]: { type: P; payload: DbOperations[P]['payload'] };
}[K];
export type DbCall<Allowed extends DbType = DbType> = <K extends Allowed>(
  message: DbRequest<K>,
) => Promise<DbOperations[K]['result']>;
export type Reply<T> = { success: true; result: T } | { success: false; error: string };
