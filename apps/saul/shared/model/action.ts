import { z } from 'zod';
import type { Recipe, ModelPreset } from './presets.ts';
export const TEMPLATE_FIELDS = [
  'text',
  'context',
  'page title',
  'page url',
  'heading',
  'paragraph',
] as const;
export type TemplateField = (typeof TEMPLATE_FIELDS)[number];
type Part = { text: string } | { field: TemplateField };

/** Literal substitutions only. Inserted page text is never parsed as a template. */
export function parseTemplate(source: string): { parts: Part[]; fields: TemplateField[] } {
  if (new TextEncoder().encode(source).length > 32768)
    throw new Error('Prompt template exceeds 32 KB.');
  if (source.includes('{%') || source.includes('%}'))
    throw new Error('Use {{field name}} only; template expressions are not supported.');
  const parts: Part[] = [];
  const fields: TemplateField[] = [];
  let rest = source;
  while (rest.includes('{{')) {
    const opening = rest.indexOf('{{');
    const literal = rest.slice(0, opening);
    if (literal.includes('}}')) throw new Error('Unmatched }} in prompt template.');
    parts.push({ text: literal });
    const closing = rest.indexOf('}}', opening + 2);
    if (closing < 0) throw new Error('Close each input field with }}.');
    const name = rest.slice(opening + 2, closing).trim();
    if (!(TEMPLATE_FIELDS as readonly string[]).includes(name))
      throw new Error(
        `Unknown field “${name}”. Use ${TEMPLATE_FIELDS.map((field) => `{{${field}}}`).join(', ')}.`,
      );
    const field = name as TemplateField;
    parts.push({ field });
    if (!fields.includes(field)) fields.push(field);
    rest = rest.slice(closing + 2);
  }
  if (rest.includes('}}')) throw new Error('Unmatched }} in prompt template.');
  parts.push({ text: rest });
  if (!fields.includes('text')) throw new Error('Include {{text}} for the selected text.');
  return { parts, fields };
}

const uuid = z
  .string()
  .regex(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i)
  .toLowerCase();
export const targetKind = z.enum(['model', 'agent']);
export const sharedAction = z.strictObject({
  id: uuid,
  name: z
    .string()
    .min(1)
    .max(80)
    .refine((name) => !!name.trim()),
  instructions: z.string().refine((value) => new TextEncoder().encode(value).length <= 32768),
  template: z.string().refine((value) => {
    try {
      return parseTemplate(value).fields.length === 1;
    } catch {
      return false;
    }
  }, 'Shared Actions require only {{text}}.'),
  includeContext: z.boolean(),
  target: z.strictObject({ kind: targetKind, presetId: uuid }),
});
export type SharedAction = z.infer<typeof sharedAction>;
export const sharedActionLimit = 32;
export const actionSection = z
  .strictObject({ version: z.literal(1), actions: z.array(sharedAction).max(sharedActionLimit) })
  .refine(
    ({ actions }) =>
      new Set(actions.map((a) => a.id)).size === actions.length &&
      new Set(actions.map((a) => a.name.trim().toLowerCase())).size === actions.length,
    'Use unique shared Action names and IDs.',
  );
export function asRecipe(a: SharedAction): Recipe {
  return {
    id: a.id,
    name: a.name,
    systemPrompt: a.instructions,
    template: a.template,
    sharedTarget: a.target.kind,
    presetId: a.target.presetId,
    includeContext: a.includeContext,
  };
}
export function asSharedAction(r: Recipe): SharedAction {
  if (r.capability === 'draw' || !r.sharedTarget) throw Error('Only Write Actions can be shared.');
  return sharedAction.parse({
    id: r.id,
    name: r.name,
    template: r.template,
    instructions: r.systemPrompt,
    includeContext: r.includeContext ?? false,
    target: { kind: r.sharedTarget, presetId: r.presetId },
  });
}
export const sharedWrite = (p: ModelPreset) =>
  (p.provider === 'chatgpt-plan' || p.shared === true) && (p.capability ?? 'write') === 'write';
export function prepareText(action: SharedAction, text: string) {
  if (action.target.kind !== 'model') throw new Error('Agent execution is unavailable.');
  if (!text.trim()) throw new Error('Enter text to run this Action.');
  const { parts, fields } = parseTemplate(action.template);
  if (fields.length !== 1) throw new Error('Shared Actions require only {{text}}.');
  return {
    systemPrompt: action.instructions,
    userPrompt: parts.map((part) => ('text' in part ? part.text : text)).join(''),
  };
}
