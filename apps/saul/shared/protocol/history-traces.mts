import { z } from 'zod';
import { wireObject } from './tool-schema.mts';

export const launchStages = [
  'launch.lookup',
  'launch.account',
  'launch.models',
  'launch.recheck',
  'launch.starting',
] as const;
export type LaunchStage = (typeof launchStages)[number];

// Only bounded measurements and closed vocabularies cross this boundary.
const runId = z.union([
  z.guid(),
  z.string().regex(/^[a-f0-9]{64}$/),
  z.templateLiteral(['ez:', z.guid()]),
]);
export const traceEvent = z.strictObject({
  traceId: runId,
  runId: runId.optional(),
  attemptId: runId.optional(),
  spanId: z.uuid().optional(),
  parentSpanId: z.uuid().optional(),
  durationMs: z.int().nonnegative().optional(),
  inputTokens: z.int().nonnegative().optional(),
  outputTokens: z.int().nonnegative().optional(),
  at: z.int().nonnegative(),
  page: z.int().min(0).max(999).optional(),
  kind: z.enum([
    'attempt.queued',
    'attempt.started',
    'attempt.saving',
    'attempt.completed',
    'attempt.failed',
    'attempt.interrupted',
    'attempt.cancelled',
    'setup.confirmed',
    'setup.dismissed',
    'reader.displayed',
    'reader.disconnected',
    'reader.reconnected',
    'model.last_output',
    'model.cancelled',
    'save.started',
    'source.reused',
    'panel.requested',
    'panel.opened',
    'panel.failed',
    'reader.requested',
    'reader.opened',
    'reader.failed',
    'launch.requested',
    ...launchStages,
    'launch.lookup.done',
    'launch.account.done',
    'launch.models.done',
    'launch.recheck.done',
    'launch.starting.done',
    'launch.setup',
    'launch.failed',
    'run.reused',
    'run.created',
    'retry.requested',
    'retry.accepted',
    'retry.failed',
    'stop.requested',
    'capture.started',
    'capture.ready',
    'capture.failed',
    'input.blocked',
    'model.requested',
    'model.thinking',
    'model.output',
    'model.completed',
    'model.failed',
    'format.failed',
    'save.failed',
    'page.saved',
    'page.failed',
    'page.interrupted',
    'page.cancelled',
    'page.skipped',
  ]),
  reason: z
    .enum(['dialog', 'short', 'oversize', 'navigation', 'loading', 'timeout', 'empty', 'other'])
    .optional(),
  characters: z.int().nonnegative().optional(),
  truncated: z.boolean().optional(),
  messages: z.int().min(1).max(32).optional(),
  bytes: z.int().nonnegative().optional(),
  estimatedTokens: z.int().nonnegative().optional(),
});
export const pageTrace = z.strictObject({
  traceId: runId,
  attemptId: z.uuid(),
  spanId: z.uuid(),
  parentSpanId: z.uuid(),
  startedAt: z.int().nonnegative(),
});
export type PageTrace = z.infer<typeof pageTrace>;
export type TraceEvent = z.infer<typeof traceEvent>;
const scope = z
  .enum(['calls', 'reading', 'annotations', 'ez'])
  .describe('Defaults to calls. Use the same scope for each page.')
  .optional();
const filters = {
  scope,
  runId: runId.optional(),
  annotationId: z.string().min(1).max(256).describe('Required only for annotations.').optional(),
};
function validScope(query: { scope?: string; annotationId?: string }) {
  return (query.scope === 'annotations') === (query.annotationId !== undefined);
}
export const traceOverviewQuery = wireObject({
  ...filters,
  before: z.int().positive().optional(),
  limit: z.int().min(1).max(12).optional(),
  failedOnly: z.boolean().optional(),
}).refine(validScope, 'Specify annotationId only and always for annotations.');
export const traceOverview = z.strictObject({
  traces: z
    .array(
      z.strictObject({
        traceId: runId,
        runId: runId.optional(),
        last: traceEvent.shape.kind,
        at: traceEvent.shape.at,
        elapsedMs: z.int().nonnegative(),
        events: z.int().positive(),
        attempts: z.int().nonnegative(),
        requests: z.int().nonnegative(),
        failures: z.int().nonnegative(),
        slowest: traceEvent.shape.kind.optional(),
        durationMs: traceEvent.shape.durationMs,
      }),
    )
    .max(12),
  more: z.boolean(),
  nextBefore: z.int().positive().optional(),
});
export const traceQuery = wireObject({
  ...filters,
  traceId: runId.optional(),
  after: z.int().nonnegative().optional(),
  before: z.int().positive().optional(),
  limit: z.int().min(1).max(100).optional(),
})
  .refine(validScope, 'Specify annotationId only and always for annotations.')
  .refine((q) => q.after === undefined || q.before === undefined, 'Choose either after or before.');
export const tracePage = z.strictObject({
  events: z.array(traceEvent.extend({ sequence: z.int().positive() })).max(100),
  more: z.boolean(),
  nextAfter: z.int().positive().optional(),
  nextBefore: z.int().positive().optional(),
});
export const callQuery = wireObject({
  runId,
  page: z.int().min(0).max(999).optional(),
  offset: z.int().nonnegative().optional(),
});
export const callResult = z.strictObject({
  runId,
  page: z.int().nonnegative(),
  status: z.enum([
    'queued',
    'capturing',
    'running',
    'saving',
    'completed',
    'failed',
    'interrupted',
    'cancelled',
    'skipped',
  ]),
  output: z.string().max(4000).optional(),
  nextOffset: z.int().positive().optional(),
});
export interface TraceOperations {
  DB_TOOL_CALL: { payload: z.infer<typeof callQuery>; result: z.infer<typeof callResult> };
  DB_TOOL_TRACE_OVERVIEW: {
    payload: z.infer<typeof traceOverviewQuery>;
    result: z.infer<typeof traceOverview>;
  };
  DB_CALL_TRACE: { payload: TraceEvent; result: void };
  DB_TOOL_TRACES: { payload: z.infer<typeof traceQuery>; result: z.infer<typeof tracePage> };
}
