import { z } from 'zod';
import { eventSchema, uuidSchema } from './diagnostic-events.mts';
import { wireObject, inputSchema, parseArguments } from './tool-schema.mts';
export const DIAGNOSTIC_OPERATIONS = {
  diagnostics_info: {
    description: 'Server identity, recording health, retention and optional tool catalog.',
    input: wireObject({ tools: z.boolean().optional() }),
    readOnly: true,
  },
  diagnostics_append: {
    description: 'Record untrusted app observation metadata. Payloads are rejected.',
    input: wireObject({ event: eventSchema }),
    readOnly: false,
  },
  diagnostics_capture: {
    description: 'Save metadata for exactly one selected interaction.',
    input: wireObject({ interaction: uuidSchema }),
    readOnly: false,
  },
} as const;
export const DIAGNOSTIC_TOOLS = (
  Object.keys(DIAGNOSTIC_OPERATIONS) as (keyof typeof DIAGNOSTIC_OPERATIONS)[]
).map((name) => {
  const operation = DIAGNOSTIC_OPERATIONS[name];
  return {
    name,
    description: operation.description,
    inputSchema: inputSchema(operation.input),
    annotations: { readOnlyHint: operation.readOnly, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  };
});
export function validateDiagnosticCall(name: string, args: unknown) {
  if (!Object.hasOwn(DIAGNOSTIC_OPERATIONS, name)) throw new Error('Unknown diagnostic operation');
  return parseArguments(
    DIAGNOSTIC_OPERATIONS[name as keyof typeof DIAGNOSTIC_OPERATIONS].input,
    args,
    name,
  );
}
