import { z } from 'zod';
import { wireObject } from './tool-schema.mts';

export const uuidSchema = z
  .string()
  .regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
export const eventSchema = wireObject({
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
export type Event = z.infer<typeof eventSchema>;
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
