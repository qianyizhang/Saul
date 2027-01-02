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
export const traceEvent = z.strictObject({
  traceId: z.uuid(),
  runId: z.uuid().optional(),
  at: z.int().nonnegative(),
  page: z.int().min(0).max(999).optional(),
  kind: z.enum([
    'panel.requested',
    'panel.opened',
    'panel.failed',
    'reader.requested',
    'reader.opened',
    'reader.failed',
    'launch.requested',
    ...launchStages,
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
export type TraceEvent = z.infer<typeof traceEvent>;
export const traceQuery = wireObject({
  traceId: z.uuid().optional(),
  runId: z.uuid().optional(),
  after: z.int().nonnegative().optional(),
  before: z.int().positive().optional(),
  limit: z.int().min(1).max(100).optional(),
});
export const tracePage = z.strictObject({
  events: z.array(traceEvent.extend({ sequence: z.int().positive() })).max(100),
  more: z.boolean(),
});
export interface TraceOperations {
  DB_CALL_TRACE: { payload: TraceEvent; result: void };
  DB_TOOL_CALL_TRACES: { payload: z.infer<typeof traceQuery>; result: z.infer<typeof tracePage> };
}
