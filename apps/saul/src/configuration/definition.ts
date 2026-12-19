import { activeConnections } from './connections.ts';
import { EXPLAIN_RECIPE_ID } from '../../shared/model/action-ids.ts';
import {
  configurationNameLimit,
  presetLimit,
  DEFAULT_IMAGE_OPTIONS,
  type ModelPreset,
  type Recipe,
  type ProviderType,
} from '../../shared/model/presets.ts';
import type { ContextPolicy } from '../../shared/model/reading.ts';
import type { ConnectionDefinition } from '../../shared/protocol/shared-presets-contract.mts';
/** Explicit defaults used when creating a new Preset or switching its provider. */
export interface ProviderDefaults {
  provider: ProviderType;
  profileId?: string;
  remote: Configuration['openaiCompatible'];
  plan?: Configuration['chatgptPlan'];
  local: Configuration['chromeAi'];
}

export interface APIProfile {
  id: string;
  name: string;
  config: Configuration['openaiCompatible'];
}

export const readingActionLimit = 32;
export const endpointProfileLimit = 32;

export interface ReadingConfiguration {
  schemaVersion: 1;
  selectedRecipeId: string;
  presets: ModelPreset[];
  recipes: Recipe[];
}

export interface Configuration {
  /** Per-installation choice; never portable to another machine's settings. */
  sharedCredentials?: 'saul' | 'disconnected';
  summaryPdfProcessing?: 'attachment' | 'local';
  /** Legacy Calls migration input. Custom Actions persists the saved Call selection. */
  summaryPresetId?: string;
  /** Legacy Calls migration input for a connection-only summary. */
  summaryConnectionKey?: string;
  sharedPresetRevision?: number;
  connections: ConnectionDefinition[];
  /** App-local connection key → API profile ID; contains no credential. */
  connectionProfiles?: Record<string, string>;
  scopedConfigRevision?: number;
  profiles?: APIProfile[];
  activeProfileId?: string;
  responseLanguage?: string;
  activeProvider: ProviderType;
  openaiCompatible: {
    baseUrl: string;
    apiKey: string;
    credentialOwner?: 'saul';
    model: string;
    temperature: number;
  };
  chatgptPlan?: { accountId: string; model: string; effort?: string; fast?: boolean };
  chromeAi: {
    temperature: number;
    topK: number;
  };
  contextPolicy: ContextPolicy;
  customPromptTemplate?: string;
  configuration?: ReadingConfiguration;
}

import {
  DEFAULT_CONNECTIONS,
  validImageOptions,
  validSpeechOptions,
} from '../../shared/protocol/shared-presets-contract.mts';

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

export function presetFromSelection(
  settings: ProviderDefaults,
  id: string,
  name: string,
): ModelPreset {
  switch (settings.provider) {
    case 'chatgpt-plan':
      return {
        id,
        name,
        provider: 'chatgpt-plan',
        model: settings.plan?.model || '',
        ...(settings.plan?.effort === undefined ? {} : { effort: settings.plan.effort }),
        ...(settings.plan?.fast === undefined ? {} : { fast: settings.plan.fast }),
      };
    case 'chrome-ai':
      return { id, name, provider: 'chrome-ai', model: 'gemini-nano', ...settings.local };
    case 'openai-compatible':
      return {
        id,
        name,
        provider: 'openai-compatible',
        model: settings.remote.model,
        profileId: settings.profileId || 'default',
        temperature: settings.remote.temperature,
      };
  }
}

export const DEFAULT_SYSTEM_PROMPT = `You are Saul, an expert AI reading companion and concept explainer.
Your goal is to provide a clear, concise, and insightful explanation of the selected text within its surrounding context.

Formatting Rules:
1. Provide a direct, well-structured explanation (2-4 sentences).
2. Identify 1 to 4 key technical terms, underlying mechanisms, or domain concepts in your explanation that the reader might want elaborated.
3. For each of these key terms, wrap it in an inline XML tag: <term note="Concise, plain-English 1-2 sentence definition or explanation of this specific term">exact term</term>.
4. Do NOT nest <term> tags.
5. Do NOT output markdown code fences around the text. Output plain text with inline <term note="...">...</term> tags directly.`;

export const DEFAULT_RECIPE_SYSTEM_PROMPT =
  'You are Saul, a concise language assistant. Follow the requested task and answer directly. Use plain text; annotate useful concepts with <term note="A brief explanation">concept</term> when helpful. Do not nest term tags.';
export function starterConfiguration(settings: Configuration): ReadingConfiguration {
  const preset = presetFromSelection(
    {
      provider: settings.activeProvider,
      remote: settings.openaiCompatible,
      local: settings.chromeAi,
      plan: settings.chatgptPlan,
      profileId: settings.activeProfileId,
    },
    'preset-current',
    'Current',
  );
  return {
    schemaVersion: 1,
    selectedRecipeId: EXPLAIN_RECIPE_ID,
    presets: [preset, illustrationPreset(settings)],
    recipes: [
      {
        id: EXPLAIN_RECIPE_ID,
        name: 'Explain',
        presetId: preset.id,
        template: '\n--- Selected Text to Explain ---\n"{{text}}"',
        systemPrompt: settings.customPromptTemplate || DEFAULT_SYSTEM_PROMPT,
      },
      {
        id: 'recipe-lookup',
        name: 'Lookup',
        presetId: preset.id,
        template:
          'Define this word or phrase in context. Give the relevant meaning and one natural example.\n\n{{text}}',
        systemPrompt: DEFAULT_RECIPE_SYSTEM_PROMPT,
      },
      {
        id: 'recipe-nudge',
        name: 'Nudge',
        presetId: preset.id,
        template:
          'Improve this wording while preserving its meaning and voice. Put the revised text first, then briefly explain any changes.\n\n{{text}}',
        systemPrompt: DEFAULT_RECIPE_SYSTEM_PROMPT,
      },
      illustrationRecipe(),
    ],
  };
}

export function illustrationPreset(settings: Configuration): ModelPreset {
  return {
    id: 'preset-illustration',
    name: 'Saul illustration',
    provider: 'openai-compatible',
    connectionKey: 'openai-api',
    capability: 'draw',
    model: '',
    profileId:
      activeConnections(settings).find((connection) => connection.key === 'openai-api')
        ?.localProfileId ??
      settings.activeProfileId ??
      'default',
    imageOptions: { ...DEFAULT_IMAGE_OPTIONS },
  };
}
export function illustrationRecipe(): Recipe {
  return {
    id: 'recipe-illustrate',
    name: 'Illustrate',
    presetId: 'preset-illustration',
    capability: 'draw',
    template: 'Create a clear illustration of the following context:\n\n{{text}}',
    systemPrompt: '',
  };
}
export function configurationFor(
  settings: Pick<Configuration, 'configuration'>,
): ReadingConfiguration {
  if (!settings.configuration)
    throw new Error('Saved configuration is missing. Back up and reset it from Settings.');
  return settings.configuration;
}

export function recipePreset(configuration: ReadingConfiguration, recipe: Recipe) {
  return configuration.presets.find(
    (preset) =>
      preset.id === recipe.presetId &&
      (preset.capability ?? 'write') === (recipe.capability ?? 'write'),
  );
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function string(value: unknown, label: string, max = 32768): string {
  if (typeof value !== 'string' || value.length > max)
    throw new Error(`${label} must be text of at most ${max} characters.`);
  return value;
}
function optionalText(value: unknown, label: string): string | undefined {
  return value === undefined ? undefined : string(value, label, 256);
}
function optionalNumber(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new Error(`${label} must be a finite number.`);
  return value;
}
export function normalizeConfiguration(
  value: unknown,
  settings: Configuration,
): ReadingConfiguration {
  if (value === undefined)
    throw new Error('Saved configuration is missing. Back up and reset it from Settings.');
  const stored = record(value, 'Configuration');
  if ('providers' in stored) throw new Error('Obsolete configuration fields are not supported.');
  if (stored.schemaVersion !== 1)
    throw new Error('Unsupported configuration version. Original settings are preserved.');
  if (!Array.isArray(stored.presets) || !Array.isArray(stored.recipes))
    throw new Error('Presets and actions must be lists.');
  const configuration: ReadingConfiguration = {
    schemaVersion: 1,
    selectedRecipeId: string(stored.selectedRecipeId, 'Default action ID', 128),
    presets: stored.presets.map((entry) => {
      const preset = record(entry, 'Preset');
      if ('providerKey' in preset) throw new Error('Obsolete preset fields are not supported.');
      if (
        preset.provider !== 'openai-compatible' &&
        preset.provider !== 'chatgpt-plan' &&
        preset.provider !== 'chrome-ai'
      )
        throw new Error('Preset provider is not supported.');
      if (preset.fast !== undefined && typeof preset.fast !== 'boolean')
        throw new Error('Preset Fast must be true or false.');
      if (
        preset.capability !== undefined &&
        preset.capability !== 'write' &&
        preset.capability !== 'draw' &&
        preset.capability !== 'speak'
      )
        throw new Error('Invalid preset capability.');
      if (preset.shared !== undefined && typeof preset.shared !== 'boolean')
        throw new Error('Invalid shared preset marker.');
      if (preset.imageOptions !== undefined && !validImageOptions(preset.imageOptions))
        throw new Error('Invalid image preset options.');
      if (preset.speechOptions !== undefined && !validSpeechOptions(preset.speechOptions))
        throw new Error('Invalid speech preset options.');
      return {
        id: string(preset.id, 'Preset ID', 128),
        name: string(preset.name, 'Preset name', configurationNameLimit),
        provider: preset.provider,
        model: string(preset.model, 'Preset model', 256),
        profileId: optionalText(preset.profileId, 'Preset profile'),
        temperature: optionalNumber(preset.temperature, 'Preset temperature'),
        topK: optionalNumber(preset.topK, 'Preset top K'),
        effort: optionalText(preset.effort, 'Preset effort'),
        fast: preset.fast as boolean | undefined,
        ...(preset.connectionKey === undefined
          ? {}
          : { connectionKey: string(preset.connectionKey, 'Connection key', 64) }),
        ...(preset.capability === undefined
          ? {}
          : { capability: preset.capability as ModelPreset['capability'] }),
        ...(preset.shared === undefined ? {} : { shared: preset.shared as boolean }),
        ...(preset.imageOptions === undefined ? {} : { imageOptions: preset.imageOptions }),
        ...(preset.speechOptions === undefined ? {} : { speechOptions: preset.speechOptions }),
      };
    }),
    recipes: stored.recipes.map((entry) => {
      const recipe = record(entry, 'Action');
      if (
        recipe.capability !== undefined &&
        recipe.capability !== 'write' &&
        recipe.capability !== 'draw'
      )
        throw new Error('Invalid action capability.');
      return {
        ...(recipe.capability === undefined ? {} : { capability: recipe.capability }),
        id: string(recipe.id, 'Action ID', 128),
        name: string(recipe.name, 'Action name', configurationNameLimit),
        presetId: string(recipe.presetId, 'Default preset ID', 128),
        template: string(recipe.template, 'Prompt template'),
        systemPrompt: string(recipe.systemPrompt, 'System prompt'),
      };
    }),
  };
  validateConfiguration(configuration, settings.sharedPresetRevision !== undefined);
  return configuration;
}

export function validateConfiguration(configuration: ReadingConfiguration, shared = false): void {
  if (configuration.schemaVersion !== 1) throw new Error('Unsupported configuration version.');
  for (const [label, items, limit] of [
    ['presets', configuration.presets, presetLimit],
    ['recipes', configuration.recipes, readingActionLimit],
  ] as const) {
    const minimum = shared && label === 'presets' ? 0 : 1;
    if (items.length < minimum || items.length > limit)
      throw new Error(`Keep between ${minimum} and ${limit} ${label}.`);
    const names = items.map((item) => item.name.trim().toLocaleLowerCase());
    const identities = items.map(
      (item) => `${'provider' in item ? item.provider : ''}:${item.name.trim().toLowerCase()}`,
    );
    if (names.some((name) => !name) || new Set(identities).size !== identities.length)
      throw new Error(`Names must be nonempty and unique within ${label}.`);
    const ids = items.map((item) => item.id);
    if (ids.some((id) => !id) || new Set(ids).size !== ids.length)
      throw new Error(`Duplicate or missing ${label} IDs.`);
  }
  if (!configuration.recipes.some((recipe) => recipe.id === configuration.selectedRecipeId))
    throw new Error('Choose an existing default action.');
  for (const recipe of configuration.recipes) {
    if (!shared && !configuration.presets.some((preset) => preset.id === recipe.presetId))
      throw new Error(`Action “${recipe.name}” needs an existing default preset.`);
    parseTemplate(recipe.template);
    if (new TextEncoder().encode(recipe.systemPrompt).length > 32768)
      throw new Error(`“${recipe.name}” system prompt exceeds 32 KB.`);
  }
}

const DEFAULT_CONNECTION_SETTINGS: Configuration = {
  connections: structuredClone([...DEFAULT_CONNECTIONS]),
  activeProvider: 'openai-compatible',
  openaiCompatible: {
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: '',
    temperature: 0.3,
  },
  chromeAi: {
    temperature: 0.3,
    topK: 3,
  },
  contextPolicy: {
    includeSelection: true,
    includeContainingParagraph: true,
    includeContainingHeading: true,
    includePageMetadata: true,
  },
  customPromptTemplate: DEFAULT_SYSTEM_PROMPT,
};
export const DEFAULT_CONFIGURATION: Configuration = {
  ...DEFAULT_CONNECTION_SETTINGS,
  summaryPdfProcessing: 'attachment',
  configuration: starterConfiguration(DEFAULT_CONNECTION_SETTINGS),
};
