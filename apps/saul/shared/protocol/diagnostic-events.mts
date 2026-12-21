import { z } from 'zod';
import { integer, wireObject } from './tool-schema.mts';

export const PAYLOAD_LIMIT = 64 * 1024;
export const uuidSchema = z
  .string()
  .regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
export const payloadSchema = wireObject({
  text: z.string().max(PAYLOAD_LIMIT),
  originalBytes: integer.min(0),
  redacted: z.boolean(),
  truncated: z.boolean(),
  omitted: z.boolean(),
});
export const eventMetadataSchema = wireObject({
  id: uuidSchema,
  session: uuidSchema,
  interaction: uuidSchema,
  time: z.iso.datetime().max(30),
  source: z.enum(['app', 'server']),
  method: z.string().max(120),
  direction: z.enum([
    'App → Host',
    'Host → App',
    'Adapter → App',
    'App → Local server',
    'Local server → App',
    'Client → Server',
    'Server → Client',
  ]),
  phase: z.enum(['request', 'result', 'error']),
  status: z.enum(['sending', 'received', 'returned', 'rejected', 'unconfirmed']),
});
export const eventSchema = wireObject({ ...eventMetadataSchema.shape, payload: payloadSchema });
export type Event = z.infer<typeof eventSchema>;
// Keep the payload envelope readable by older panels without retaining even a prefix or size.
export const omittedPayload = Object.freeze({
  text: '[payload omitted by recording policy]',
  originalBytes: 0,
  redacted: false,
  truncated: false,
  omitted: true,
});
export class Recorder {
  readonly session = crypto.randomUUID();
  readonly events: Event[] = [];
  dropped = 0;
  readonly source: Event['source'];
  readonly sink?: (event: Event) => void;
  constructor(source: Event['source'], sink?: (event: Event) => void) {
    this.source = source;
    this.sink = sink;
  }
  record(
    interaction: string,
    method: string,
    direction: Event['direction'],
    phase: Event['phase'],
    status: Event['status'],
  ): Event {
    const event = eventSchema.parse({
      id: crypto.randomUUID(),
      session: this.session,
      interaction,
      time: new Date().toISOString(),
      source: this.source,
      method,
      direction,
      phase,
      status,
      payload: omittedPayload,
    });
    this.events.push(event);
    if (this.events.length > 250) {
      this.events.shift();
      this.dropped++;
    }
    // Recording is best effort and must not change the observed action's result.
    try {
      this.sink?.(event);
    } catch {
      /* Sink exposes its own health. */
    }
    return event;
  }
}
