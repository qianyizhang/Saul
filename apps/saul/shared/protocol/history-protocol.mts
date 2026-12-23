import { MAX_IMAGE_BASE64_LENGTH, IMAGE_CHUNK_LENGTH } from '../model/image.ts';
import {
  contextRead,
  contextResult,
  libraryList,
  libraryPage,
  historySearch,
  historyRead,
  historySearchResult,
  historyReadResult,
} from './history-tools.mts';
import { z } from 'zod';
import { isRecord } from '../model/value.mts';
import type { DbOperations, DbRequest, DbType } from './history-types.ts';
import {
  READING_HISTORY_OPERATIONS,
  readingContext,
  readingSnapshot,
  savedReadingInput,
} from './reading-history.mts';
import {
  annotationIdSchema,
  annotationReplySchema,
  scopeSchema,
  pageUrl,
  requestSchema,
  validAnnotationResult,
} from './annotations.ts';
import { annotationStatusSchema } from './annotation-attempts.ts';
import { callSchemas, callWriteSchemas, annotationSchemas } from './history-feature-schemas.mts';

const id = z.string().min(1);
const identity = z.uuid();
const librarySnapshot = z.string().regex(/^[a-f0-9]{64}$/);
export const libraryMaskPayload = z.strictObject({
  operationId: identity,
  expectedSnapshot: librarySnapshot,
});
export const LIBRARY_MASK_CONFLICT = 'History changed. Review the Library and confirm again.';
const integer = z.number().int().nonnegative();
const text = z.string();
const empty = z.undefined();
const mediaType = z.enum(['image/png', 'image/gif']);
const image = z.strictObject({ data: z.base64().min(4).max(MAX_IMAGE_BASE64_LENGTH), mediaType });
const selection = { selectionId: id };
const run = { ...selection, runId: id.optional() };
const filters = {
  limit: integer.optional(),
  searchQuery: text.max(1000).optional(),
  bookmarksOnly: z.boolean().optional(),
};
const visibility = z.enum(['visible', 'masked', 'all']);
const checkRun = z.object({
  id,
  status: z.enum([
    'queued',
    'running',
    'saving',
    'completed',
    'failed',
    'interrupted',
    'cancelled',
  ]),
  responseRaw: text,
  model: text,
  provider: text,
  createdAt: integer,
  maskedAt: integer.optional(),
  latencyMs: z.number().nonnegative().optional(),
  recordedOptions: z
    .object({
      connectionName: text.optional(),
      effort: text.optional(),
      requestedServiceTier: text.optional(),
      actualServiceTier: text.optional(),
    })
    .optional(),
  viewedAt: integer.optional(),
  error: text.optional(),
  reason: text.optional(),
  hasImage: z.boolean().optional(),
  capability: z.enum(['write', 'draw', 'speak']).optional(),
  recipe: z.object({ id, name: text }).optional(),
  preset: z.object({ id, name: text }).optional(),
  inspection: savedReadingInput
    .pick({ systemPrompt: true, userPrompt: true, context: true, followUpQuestion: true })
    .extend({ inputValues: z.record(z.string(), text).optional() })
    .optional(),
});
const presentation = {
  latest: checkRun,
  completed: checkRun.optional(),
  bookmarked: z.boolean(),
  unread: z.boolean(),
};
const libraryItem = z.object({
  ...presentation,
  ...selection,
  selectedText: text,
  pageTitle: text,
  pageUrl: text,
  responseRaw: text,
  model: text,
  provider: text,
  createdAt: integer,
  latencyMs: z.number().nonnegative().optional(),
  hasImage: z.boolean().optional(),
  maskedAt: integer.optional(),
  revision: integer.optional(),
});
const passage = z.object({
  ...presentation,
  snapshot: readingSnapshot,
  revision: integer.optional(),
});
export type HistoryOperationPolicy = 'read' | 'repeatable-write' | 'explicit-write';
type ReadKind = 'list' | 'get' | 'entries' | 'attachment';
type RecordTarget = { collection: 'library' | 'calls' | 'annotations'; id: string };
export type HistoryTargetReference = RecordTarget | { readingRunId: string };
type TargetResolver<T> = (payload: T, value: unknown) => HistoryTargetReference[];
type Operation<T = unknown> = {
  name: string;
  kind: ReadKind | 'commit';
  policy: HistoryOperationPolicy;
  result: z.ZodType;
  decode(
    payload: unknown,
    path: string[],
  ): {
    payload: T;
    targets(value: unknown): HistoryTargetReference[];
  };
};
function historyError(error: z.ZodError, path: string[] = []): Error {
  const field = (keys: PropertyKey[]) =>
    keys.reduce<string>(
      (name, key) =>
        typeof key === 'number'
          ? `${name}[${key}]`
          : [name, String(key).slice(0, 120)].filter(Boolean).join('.'),
      '',
    ) || 'request';
  function fields(issues: z.core.$ZodIssue[], prefix: PropertyKey[]): string[] {
    return issues.flatMap((issue) => {
      const location = [...prefix, ...issue.path];
      if (issue.code === 'invalid_union' && issue.errors.length > 0)
        return issue.errors.flatMap((branch) => fields(branch, location));
      return issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => `${field([...location, key])}: unknown field`)
        : [`${field(location)}: ${issue.message}`];
    });
  }
  const details = [...new Set(fields(error.issues, path))].slice(0, 5).join(' ');
  return new Error(`Invalid History request. ${details}`);
}

function operation<T>(
  kind: Operation['kind'],
  name: string,
  input: z.ZodType<T>,
  result: z.ZodType,
  targets: TargetResolver<NoInfer<T>>,
  policy: HistoryOperationPolicy,
): Operation<T> {
  return {
    kind,
    name,
    policy,
    result,
    decode(payload, path) {
      const parsed = input.safeParse(payload);
      if (!parsed.success) throw historyError(parsed.error, path);
      return { payload: parsed.data, targets: (value) => targets(parsed.data, value) };
    },
  };
}
const read = <T,>(
  kind: ReadKind,
  name: string,
  input: z.ZodType<T>,
  result: z.ZodType,
  targets: TargetResolver<NoInfer<T>>,
) => operation(kind, name, input, result, targets, 'read');
const commit = <T,>(
  name: string,
  input: z.ZodType<T>,
  result: z.ZodType,
  targets: TargetResolver<NoInfer<T>>,
  policy: Exclude<HistoryOperationPolicy, 'read'> = 'repeatable-write',
) => operation('commit', name, input, result, targets, policy);

function readingWrite<T>(
  name: string,
  schema: { input: z.ZodType<T>; result: z.ZodType },
  targets: TargetResolver<NoInfer<T>>,
) {
  return commit(name, schema.input, schema.result, targets);
}

const noTargets = () => [];
const singleTarget =
  <K extends string>(collection: RecordTarget['collection'], field: K) =>
  (payload: Record<K, string>): RecordTarget[] => [{ collection, id: payload[field] }];
const selectionTarget = singleTarget('library', 'selectionId');
const callsTarget = singleTarget('calls', 'id');
const annotationTarget = singleTarget('annotations', 'id');
const runTarget = ({ runId }: { runId: string }) => [{ readingRunId: runId }];
const annotationTargets = (ids: string[]): RecordTarget[] =>
  [...new Set(ids)].map((id) => ({ collection: 'annotations', id }));
const LIFE = {
  DB_DELETE_SELECTION: { kind: 'mask', collection: 'library' },
  DB_RESTORE_SELECTION: { kind: 'restore', collection: 'library' },
  DB_PURGE_SELECTION: { kind: 'purge', collection: 'library' },
  DB_DIGEST_DELETE: { kind: 'mask', collection: 'calls' },
  DB_MASK_LIBRARY: { kind: 'mask-library' },
} as const;
type LifecycleType = keyof typeof LIFE;

// Feature-local names and shapes travel through the four read operations and one writer.
const OPERATIONS = {
  DB_LIBRARY_MASK_SNAPSHOT: read('get', 'library.mask-snapshot', empty, librarySnapshot, noTargets),
  DB_DIGEST_ITEMS_PAGE: read(
    'entries',
    'calls.items',
    z.strictObject({ id, limit: integer.optional(), cursor: id.optional() }),
    z.strictObject({ items: callSchemas.item.array(), cursor: id.optional() }),
    callsTarget,
  ),
  DB_READING_ATTEMPTS_PAGE: read(
    'entries',
    'reading.attempts',
    z.strictObject({ ...selection, limit: integer.optional(), cursor: id.optional() }),
    z.strictObject({ items: checkRun.array(), cursor: id.optional() }),
    selectionTarget,
  ),
  DB_ANNOTATION_ACTIVITY: read(
    'entries',
    'annotations.activity',
    z.strictObject({
      annotationId: annotationIdSchema,
      limit: integer.optional(),
      cursor: id.optional(),
    }),
    z.strictObject({ items: annotationSchemas.attempt.array(), cursor: id.optional() }),
    singleTarget('annotations', 'annotationId'),
  ),
  DB_ANNOTATION_CONVERSATION: read(
    'entries',
    'annotations.conversation',
    z.strictObject({
      scope: scopeSchema,
      id: annotationIdSchema,
      limit: integer.optional(),
      cursor: id.optional(),
    }),
    z.strictObject({ items: annotationReplySchema.array(), cursor: id.optional() }),
    annotationTarget,
  ),
  DB_ANNOTATION: commit(
    'annotations.change',
    requestSchema.safeExtend({ external: z.literal(true).optional() }),
    z.custom(validAnnotationResult),
    ({ operation }) => {
      switch (operation.action) {
        case 'create':
          return annotationTargets([operation.capture.id]);
        case 'change':
          return annotationTargets(operation.changes.map(({ id }) => id));
        case 'read':
          return annotationTarget(operation);
        case 'list':
          return [];
      }
    },
    'explicit-write',
  ),
  DB_ANNOTATION_IMAGE: commit(
    'annotations.capture',
    z.strictObject({ id: annotationIdSchema, image: text.optional(), error: text.optional() }),
    empty,
    annotationTarget,
  ),
  DB_ANNOTATION_ATTEMPT: commit(
    'annotations.attempt',
    annotationSchemas.attemptOperation,
    annotationSchemas.attempt.array(),
    (payload) => {
      switch (payload.action) {
        case 'admit':
          return annotationTargets(payload.attempts.map(({ annotationId }) => annotationId));
        case 'save':
        case 'complete':
          return annotationTargets([payload.attempt.annotationId]);
        case 'read':
          return payload.annotationId ? annotationTargets([payload.annotationId]) : [];
        case 'recover':
          return [];
      }
    },
    'explicit-write',
  ),
  DB_ANNOTATION_STATUS: read(
    'get',
    'annotations.editor',
    annotationStatusSchema,
    annotationSchemas.editor,
    annotationTarget,
  ),
  DB_ANNOTATION_URLS: read(
    'list',
    'annotations.urls',
    z.strictObject({ url: pageUrl }),
    text.array(),
    noTargets,
  ),
  DB_IMAGE: read(
    'attachment',
    'library.image',
    z.strictObject(run),
    image.optional(),
    selectionTarget,
  ),
  DB_IMAGE_CHUNK: commit(
    'reading.image-transfer',
    z.strictObject({
      runId: id,
      offset: integer,
      data: text.max(IMAGE_CHUNK_LENGTH).regex(/^[A-Za-z0-9+/]*={0,2}$/),
      mediaType,
      last: z.boolean(),
    }),
    empty,
    runTarget,
  ),
  DB_READING_RESOLVE: commit(
    'reading.reuse',
    z.strictObject({ snapshot: readingSnapshot, submissionId: id, recipeId: id }),
    id.optional(),
    (_payload, value) => (typeof value === 'string' ? [{ collection: 'library', id: value }] : []),
  ),
  DB_RECOVER: commit('reading.recover', empty, empty, noTargets),
  DB_PAGE: read('list', 'reading.page', z.strictObject({ url: id }), passage.array(), noTargets),
  DB_PASSAGE: read(
    'get',
    'reading.passage',
    z.strictObject(selection),
    passage.optional(),
    selectionTarget,
  ),
  DB_CONTEXT: read('get', 'reading.context', z.strictObject(run), readingContext, selectionTarget),
  DB_INPUT: read(
    'get',
    'reading.frozen-input',
    z.strictObject(run),
    savedReadingInput.optional(),
    selectionTarget,
  ),
  DB_RUNS: read(
    'entries',
    'reading.legacy-attempts',
    z.strictObject(selection),
    checkRun.array(),
    selectionTarget,
  ),
  DB_VIEW: commit(
    'reading.viewed',
    z.strictObject({ ...selection, runId: id }),
    empty,
    selectionTarget,
  ),
  DB_TOOL_READING_CONTEXT: read(
    'list',
    'reading.saved-context',
    contextRead,
    contextResult,
    noTargets,
  ),
  DB_TOOL_LIBRARY_LIST: read('list', 'library.paired-list', libraryList, libraryPage, noTargets),
  DB_TOOL_HISTORY_SEARCH: read(
    'list',
    'library.tool-search',
    historySearch,
    historySearchResult,
    noTargets,
  ),
  DB_TOOL_HISTORY_READ: read('get', 'library.tool-read', historyRead, historyReadResult, noTargets),
  DB_UNREAD: read('list', 'library.unread', empty, integer, noTargets),
  DB_HISTORY_PAGE: read(
    'list',
    'library.records',
    z.strictObject({ ...filters, cursor: id.optional() }),
    z.strictObject({ items: libraryItem.array(), cursor: id.optional() }),
    noTargets,
  ),
  DB_SET_BOOKMARK: commit(
    'library.bookmark',
    z.strictObject({ ...selection, bookmarked: z.boolean() }),
    empty,
    selectionTarget,
    'explicit-write',
  ),
  DB_EXPORT_MARKDOWN: read('list', 'library.markdown', empty, text, noTargets),
  DB_DIGEST_FIND: read(
    'list',
    'calls.reusable',
    z.strictObject({
      urls: id.array(),
      actionRevision: id.optional(),
      actionPresetId: id.optional(),
    }),
    callSchemas.batch.optional(),
    noTargets,
  ),
  DB_DIGEST_ACTION_REVISIONS: read(
    'list',
    'calls.action-revisions',
    empty,
    text.array(),
    noTargets,
  ),
  DB_DIGEST_CREATE: commit('calls.create', callWriteSchemas.batch, callSchemas.batch, callsTarget),
  DB_DIGEST_GET: read('get', 'calls.run', z.strictObject({ id }), callSchemas.batch, callsTarget),
  DB_DIGEST_RETRY: commit('calls.retry', z.strictObject({ id }), callSchemas.batch, callsTarget),
  DB_DIGEST_INTERRUPT: commit(
    'calls.interrupt',
    z.strictObject({ id, error: text }),
    callSchemas.batch,
    callsTarget,
  ),
  DB_DIGEST_LIST: read('list', 'calls.runs', empty, callSchemas.overview.array(), noTargets),
  DB_DIGEST_ITEM: commit(
    'calls.update-item',
    z.strictObject({ id, item: callWriteSchemas.item, source: callWriteSchemas.source.optional() }),
    empty,
    callsTarget,
  ),
  DB_DIGEST_SOURCE: read(
    'attachment',
    'calls.source',
    z.strictObject({ id, index: integer }),
    callSchemas.source.optional(),
    callsTarget,
  ),
  DB_DIGEST_RECOVER: commit('calls.recover', empty, empty, noTargets),
  DB_SUBMIT: readingWrite(
    'reading.submit',
    READING_HISTORY_OPERATIONS.DB_SUBMIT,
    (_payload, value) =>
      isRecord(value) && typeof value.passageId === 'string'
        ? [{ collection: 'library', id: value.passageId }]
        : [],
  ),
  DB_CLAIM: readingWrite('reading.claim', READING_HISTORY_OPERATIONS.DB_CLAIM, runTarget),
  DB_SAVING: readingWrite('reading.saving', READING_HISTORY_OPERATIONS.DB_SAVING, runTarget),
  DB_CHECKPOINT: readingWrite(
    'reading.checkpoint',
    READING_HISTORY_OPERATIONS.DB_CHECKPOINT,
    runTarget,
  ),
  DB_FINISH: readingWrite('reading.finish', READING_HISTORY_OPERATIONS.DB_FINISH, runTarget),
} satisfies {
  [K in Exclude<DbType, LifecycleType>]: Operation<DbOperations[K]['payload']>;
};

type FeatureType = keyof typeof OPERATIONS;
const features = Object.entries(OPERATIONS) as [FeatureType, Operation][];
const annotationViews = {
  'annotations.records': 'DB_ANNOTATION',
  'annotations.record': 'DB_ANNOTATION',
  'annotations.image': 'DB_ANNOTATION',
  'annotations.legacy-activity': 'DB_ANNOTATION_ATTEMPT',
} as const;
const byName = new Map<string, FeatureType>([
  ...features.map(([type, operation]): [string, FeatureType] => [operation.name, type]),
  ...Object.entries(annotationViews),
]);
const collection = z.enum(['library', 'calls', 'annotations']);
const revision = integer.nullable().optional();
const target = z.strictObject({ collection, id, entryId: id.optional() });
const commandSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum(['list', 'get', 'entries', 'attachment']),
    view: id,
    query: z.unknown().optional(),
    visibility: visibility.optional(),
  }),
  z.strictObject({
    kind: z.literal('commit'),
    change: id,
    input: z.unknown().optional(),
    target: target.optional(),
    expectedRevision: revision,
  }),
  z.strictObject({
    kind: z.enum(['mask', 'restore', 'purge']),
    target,
    expectedRevision: revision,
  }),
  z.strictObject({ kind: z.literal('mask-library'), expectedSnapshot: librarySnapshot }),
  z.strictObject({ kind: z.literal('clear'), collection: z.enum(['calls', 'annotations']) }),
]);
const requestSchemaV1 = z.strictObject({
  operation: z.literal('history'),
  owner: identity,
  operationId: identity,
  command: commandSchema,
});
export type HistoryRequest = z.infer<typeof requestSchemaV1>;

function annotationRead(
  type: FeatureType,
  payload: unknown,
): { kind: ReadKind; name: string } | undefined {
  if (!isRecord(payload)) return undefined;
  if (type === 'DB_ANNOTATION' && isRecord(payload.operation)) {
    if (payload.operation.action === 'list') return { kind: 'list', name: 'annotations.records' };
    if (payload.operation.action === 'read')
      return payload.operation.image
        ? { kind: 'attachment', name: 'annotations.image' }
        : { kind: 'get', name: 'annotations.record' };
  }
  if (type === 'DB_ANNOTATION_ATTEMPT' && payload.action === 'read')
    return { kind: 'entries', name: 'annotations.legacy-activity' };
  return undefined;
}

function projectedQuery(message: DbRequest): {
  query: unknown;
  visibility?: z.infer<typeof visibility>;
} {
  switch (message.type) {
    case 'DB_HISTORY_PAGE':
    case 'DB_ANNOTATION_STATUS':
    case 'DB_ANNOTATION_URLS': {
      const { visibility, ...query } = message.payload;
      return { query, visibility };
    }
    case 'DB_ANNOTATION': {
      const { operation, ...request } = message.payload;
      if (operation.action === 'list' && operation.filter === 'deleted')
        return { query: message.payload, visibility: 'masked' };
      if (operation.action !== 'read') break;
      const { visibility, ...query } = operation;
      return { query: { ...request, operation: query }, visibility };
    }
  }
  return { query: message.payload };
}

// Offscreen commands can affect active work before the native store receives them.
export function validateFeaturePayload(type: FeatureType, payload: unknown): void {
  OPERATIONS[type].decode(payload, ['payload']);
}

function featureOperation(command: HistoryRequest['command']) {
  if (!('view' in command || 'change' in command)) return undefined;
  const reading = 'view' in command;
  const name = reading ? command.view : command.change;
  const type = byName.get(name);
  if (!type) throw new Error('Unsupported History view or change.');
  const operation = OPERATIONS[type];
  const { payload, targets } = reading
    ? operation.decode(command.query, ['command', 'query'])
    : operation.decode(command.input, ['command', 'input']);
  const route = annotationRead(type, payload) ?? operation;
  if (route.kind !== command.kind || route.name !== name)
    throw new Error(
      `Invalid History request for ${name}. Command does not match the requested operation.`,
    );
  return { message: { type, payload } as DbRequest, operation, targets };
}

declare const historyOperation: unique symbol;
export type HistoryRequestFor<K extends DbType> = HistoryRequest & {
  readonly [historyOperation]: K;
};

export function createHistoryRequest<K extends DbType>(
  owner: string,
  operationId: string,
  message: DbRequest<K>,
): HistoryRequestFor<K>;
export function createHistoryRequest(
  owner: string,
  operationId: string,
  dbMessage: DbRequest,
): HistoryRequest {
  let command: HistoryRequest['command'];
  switch (dbMessage.type) {
    case 'DB_MASK_LIBRARY':
      operationId = dbMessage.payload.operationId;
      command = { ...LIFE[dbMessage.type], expectedSnapshot: dbMessage.payload.expectedSnapshot };
      break;
    case 'DB_DIGEST_DELETE':
      command = { kind: 'mask', target: { collection: 'calls', id: dbMessage.payload.id } };
      break;
    case 'DB_DELETE_SELECTION':
    case 'DB_RESTORE_SELECTION':
    case 'DB_PURGE_SELECTION':
      command = {
        kind: LIFE[dbMessage.type].kind,
        target: { collection: 'library', id: dbMessage.payload.selectionId },
        expectedRevision: dbMessage.payload.expectedRevision,
      };
      break;
    case 'DB_SET_BOOKMARK': {
      const { expectedRevision, ...input } = dbMessage.payload;
      command = {
        kind: 'commit',
        change: OPERATIONS.DB_SET_BOOKMARK.name,
        input,
        target: { collection: 'library', id: input.selectionId },
        expectedRevision,
      };
      break;
    }
    default: {
      const operation = OPERATIONS[dbMessage.type];
      const { kind, name } = annotationRead(dbMessage.type, dbMessage.payload) ?? operation;
      command =
        kind === 'commit'
          ? { kind, change: name, input: dbMessage.payload }
          : { kind, view: name, ...projectedQuery(dbMessage) };
    }
  }
  return { operation: 'history', owner, operationId, command };
}

export function isHistoryToolRead({ command }: HistoryRequest): boolean {
  return (
    'view' in command &&
    (command.view === OPERATIONS.DB_TOOL_READING_CONTEXT.name ||
      command.view === OPERATIONS.DB_TOOL_LIBRARY_LIST.name ||
      command.view === OPERATIONS.DB_TOOL_HISTORY_SEARCH.name ||
      command.view === OPERATIONS.DB_TOOL_HISTORY_READ.name)
  );
}

export function historyRequestPolicy(request: HistoryRequest): HistoryOperationPolicy {
  if ('view' in request.command) return 'read';
  return featureOperation(request.command)?.operation.policy ?? 'explicit-write';
}

function checkResult(
  feature: ReturnType<typeof featureOperation>,
  writing: boolean,
  event: unknown,
) {
  const validEnvelope = isRecord(event) && event.type === 'result' && Object.hasOwn(event, 'value');
  const value = validEnvelope ? (event.value ?? undefined) : undefined;
  const annotation =
    feature?.message.type === 'DB_ANNOTATION' ? feature.message.payload.operation : undefined;
  if (
    !validEnvelope ||
    (event.revision !== undefined && !integer.safeParse(event.revision).success) ||
    (feature
      ? annotation
        ? !validAnnotationResult(value, annotation)
        : !feature.operation.result.safeParse(value).success
      : value !== undefined || !integer.safeParse(event.revision).success)
  ) {
    throw new Error(
      `Saul History returned an invalid reply.${writing ? ' The write may have been applied. Refresh the affected History view before trying again.' : ''}`,
    );
  }
}

export function decodeHistoryRequest(value: unknown) {
  const parsed = requestSchemaV1.safeParse(value);
  if (!parsed.success) throw historyError(parsed.error);
  const { command } = parsed.data;
  const feature = featureOperation(command);
  if (command.kind === 'commit' && command.expectedRevision !== undefined && !command.target)
    throw new Error('A record target is required for a revision check.');
  return {
    // The envelope preserves the wire input. Receipts hash it without feature defaults.
    request: parsed.data,
    feature,
    validateResult: (event: unknown) => checkResult(feature, !('view' in command), event),
  };
}

export function validateHistoryResult(request: HistoryRequest, event: unknown): void {
  decodeHistoryRequest(request).validateResult(event);
}

export function validateHistoryRequest(value: unknown): asserts value is HistoryRequest {
  decodeHistoryRequest(value);
}
