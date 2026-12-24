import { sharedWrite, sharedActionLimit } from '../../shared/model/action.ts';
import { inspectPreset } from '../configuration/inspect';
import { validateConnections } from '../../shared/protocol/shared-presets-contract.mts';
import { officialOpenAI } from '../../shared/protocol/credentials-contract.mts';
import {
  connectionLimit,
  presetLimit,
  DEFAULT_IMAGE_OPTIONS,
  DEFAULT_VOICE,
  type ModelPreset,
  type ProviderType,
  type Recipe,
} from '../../shared/model/presets.ts';
import type { Configuration } from '../configuration/definition';
import { DEFAULT_CONFIGURATION } from '../configuration/definition';
import { validateSettingsConnections } from '../configuration/resolver';
import {
  endpointProfileLimit,
  readingActionLimit,
  configurationFor,
  illustrationPreset,
  illustrationRecipe,
  DEFAULT_RECIPE_SYSTEM_PROMPT,
  presetFromSelection,
  validateConfiguration,
} from '../configuration/definition';

import {
  decodeDraftSettings,
  draftInspectionSettings,
  settingsFromDraft,
  type SettingsDraft,
} from './draft-storage';
import { selectLocalProfile } from '../configuration/connections';

export { settingsFromDraft, type SettingsDraft } from './draft-storage';

export type SettingsPreferences = Pick<
  Configuration,
  'responseLanguage' | 'contextPolicy' | 'summaryPdfProcessing'
>;

export type SettingsEdit =
  | { type: 'settings'; patch: Partial<SettingsPreferences> }
  | { type: 'select-preset'; id: string }
  | { type: 'add-preset'; id: string }
  | { type: 'preset-name'; name: string }
  | { type: 'connection-name'; key: string; name: string }
  | { type: 'preset-connection'; key: string }
  | { type: 'preset-local-provider'; provider: Exclude<ProviderType, 'chatgpt-plan'> }
  | {
      type: 'preset';
      patch: Partial<
        Pick<
          ModelPreset,
          | 'model'
          | 'capability'
          | 'effort'
          | 'fast'
          | 'temperature'
          | 'speechOptions'
          | 'imageOptions'
        >
      >;
    }
  | {
      type: 'connection';
      id: string;
      patch: Partial<Pick<Configuration['openaiCompatible'], 'baseUrl' | 'apiKey'>>;
      name?: string;
    }
  | { type: 'connection-profile'; key: string; profileId: string }
  | { type: 'plan-account'; accountId: string }
  | { type: 'add-connection'; id: string }
  | { type: 'preset-profile'; id: string }
  | { type: 'remove-preset' }
  | { type: 'select-recipe'; id: string }
  | { type: 'add-recipe'; id: string; mode?: 'local' | 'duplicate' | 'copy' }
  | { type: 'add-illustrate' }
  | { type: 'recipe'; patch: Partial<Recipe> }
  | { type: 'default-recipe'; id: string }
  | { type: 'remove-recipe' };

export function nextName(base: string, items: { name: string }[]): string {
  let name = base;
  for (
    let suffix = 2;
    items.some((item) => item.name.trim().toLowerCase() === name.toLowerCase());
    suffix++
  )
    name = `${base} ${suffix}`;
  return name;
}

function origin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/** Keep editable records, transport defaults and inspection selection distinct. */
export function createSettingsDraft(
  source: Configuration,
  previous?: SettingsDraft,
): SettingsDraft {
  const decoded = decodeDraftSettings(source);
  const { configuration } = decoded.values;
  const recipe =
    configuration.recipes.find((item) => item.id === configuration.selectedRecipeId) ??
    configuration.recipes[0]!;
  const preset =
    configuration.presets.find((item) => item.id === recipe.presetId) ?? configuration.presets[0];
  const selected = previous?.values.configuration.presets.find((p) => p.id === previous.presetId);
  const restored =
    configuration.presets.find((p) => p.id === previous?.presetId) ??
    (selected &&
      configuration.presets.find(
        (p) => p.name === selected.name && p.provider === selected.provider,
      ));
  return {
    ...decoded,
    presetId: restored?.id ?? preset?.id ?? '',
    recipeId: configuration.recipes.some((r) => r.id === previous?.recipeId)
      ? previous!.recipeId
      : recipe.id,
  };
}

/** Ephemeral view only. Missing/unavailable choices remain editable. */
export function inspectDraftPreset(draft: SettingsDraft) {
  const settings = draftInspectionSettings(draft);
  const preset = draft.values.configuration.presets.find((p) => p.id === draft.presetId);
  return inspectPreset(settings, preset);
}

function writePreset(draft: SettingsDraft) {
  const { presets } = draft.values.configuration;
  const writes = (preset: ModelPreset) => !preset.capability || preset.capability === 'write';
  return presets.find((p) => p.id === draft.presetId && writes(p)) ?? presets.find(writes);
}

export function isSharedPreset(preset: ModelPreset, sharedRevision?: number) {
  return sharedRevision !== undefined && (preset.provider === 'chatgpt-plan' || !!preset.shared);
}

function removalIssue(draft: SettingsDraft) {
  const { presets, recipes } = draft.values.configuration;
  const target = presets.find((p) => p.id === draft.presetId);
  if (!target) return 'Choose an existing preset.';
  // Shared references are checked transactionally across both applications at save time.
  const shared = isSharedPreset(target, draft.retained.sharedPresetRevision);
  const used = recipes.filter((recipe) => recipe.presetId === target.id);
  if (used.length && !shared)
    return `This preset is used by ${used.map((recipe) => recipe.name).join(', ')}. Choose another default preset for those actions first.`;
  if (presets.length <= 1) return 'Keep at least one preset.';
}

export function settingsOperations(draft: SettingsDraft, locked?: string, connectionLock?: string) {
  const { profiles, configuration, connections, sharedCredentials } = draft.values;
  const { recipes, presets, selectedRecipeId } = configuration;
  const presetFull =
    presets.length >= presetLimit ? `Keep at most ${presetLimit} presets.` : undefined;
  const sharedCount = recipes.filter((r) => r.sharedTarget).length;
  const localFull =
    recipes.length - sharedCount >= readingActionLimit
      ? `Keep at most ${readingActionLimit} local Actions.`
      : undefined;
  const sharedFull =
    sharedCount >= sharedActionLimit
      ? `Keep at most ${sharedActionLimit} shared Actions.`
      : undefined;
  const available = (issue?: string) => {
    const reason = locked ?? issue;
    return { enabled: !reason, reason };
  };
  const portable = draft.retained.sharedPresetRevision !== undefined && presets.some(sharedWrite);
  const local = available(
    writePreset(draft) ? localFull : 'Add a Write preset before adding a reading action.',
  );
  const shared = available(portable ? sharedFull : 'Choose a shared Write Model Preset first.');
  const selected = recipes.find((r) => r.id === draft.recipeId);
  return {
    'add-preset': available(presetFull),
    'remove-preset': available(removalIssue(draft)),
    'add-recipe': {
      ...(portable ? shared : local),
      local,
      copy: shared,
      duplicate: available(selected?.sharedTarget ? sharedFull : localFull),
    },
    'remove-recipe': available(
      draft.recipeId === selectedRecipeId
        ? 'Choose another default action before removing this one.'
        : recipes.filter((r) => !r.sharedTarget).length === 1 &&
            recipes.some((r) => r.id === draft.recipeId && !r.sharedTarget)
          ? 'Keep a local Action.'
          : undefined,
    ),
    'add-illustrate': {
      ...available(
        localFull ?? (presets.some((p) => p.capability === 'draw') ? undefined : presetFull),
      ),
      visible: !recipes.some((r) => r.id === 'recipe-illustrate'),
    },
    'add-connection': available(
      profiles.length >= endpointProfileLimit
        ? `Keep at most ${endpointProfileLimit} API connections.`
        : undefined,
    ),
    'add-managed-connection': available(
      connectionLock ??
        (sharedCredentials !== 'saul'
          ? 'Enable shared credentials before adding a connection.'
          : connections.length >= connectionLimit
            ? `Keep at most ${connectionLimit} connections.`
            : undefined),
    ),
  };
}

export type SettingsOperations = ReturnType<typeof settingsOperations>;

/** Views supply edits; presets and connections retain separate owners. */
export function editSettingsDraft(draft: SettingsDraft, edit: SettingsEdit): SettingsDraft {
  const settings = draft.values;
  const configuration = settings.configuration;
  // Recompute against the current draft even if a caller holds an older snapshot.
  const choices = settingsOperations(draft);
  const operations: Partial<
    Record<SettingsEdit['type'], { enabled: boolean; reason?: string; visible?: boolean }>
  > = choices;
  const operation =
    edit.type === 'add-recipe' && edit.mode
      ? choices['add-recipe'][edit.mode]
      : operations[edit.type];
  if (operation && 'visible' in operation && operation.visible === false) return draft;
  if (operation && !operation.enabled) throw new Error(operation.reason);
  switch (edit.type) {
    case 'add-connection': {
      return {
        ...draft,
        values: {
          ...settings,
          profiles: [
            ...(settings.profiles ?? []),
            {
              id: edit.id,
              name: nextName('New connection', settings.profiles ?? []),
              config: { ...DEFAULT_CONFIGURATION.openaiCompatible },
            },
          ],
        },
      };
    }
    case 'preset-profile': {
      if (!settings.profiles?.some((p) => p.id === edit.id))
        throw new Error('Choose an existing connection.');
      const preset = configuration.presets.find((p) => p.id === draft.presetId);
      if (preset?.connectionKey)
        return editSettingsDraft(draft, {
          type: 'connection-profile',
          key: preset.connectionKey,
          profileId: edit.id,
        });
      const next = {
        ...settings,
        configuration: {
          ...configuration,
          presets: configuration.presets.map((p) =>
            p.id === draft.presetId ? { ...p, profileId: edit.id } : p,
          ),
        },
      };
      return {
        ...draft,
        values: next,
      };
    }
    case 'plan-account':
      return {
        ...draft,
        values: {
          ...settings,
          planAccountId: edit.accountId,
        },
      };
    case 'connection': {
      const profile = settings.profiles?.find((p) => p.id === edit.id);
      if (!profile) throw new Error('Choose an existing connection.');
      const config = { ...profile.config, ...edit.patch };
      if (!officialOpenAI(config.baseUrl)) delete config.credentialOwner;
      if (origin(config.baseUrl) !== origin(profile.config.baseUrl)) {
        config.apiKey = '';
        delete config.credentialOwner;
      }
      return {
        ...draft,
        values: {
          ...settings,
          profiles: settings.profiles?.map((p) =>
            p.id === profile.id
              ? { ...p, config, ...(edit.name === undefined ? {} : { name: edit.name }) }
              : p,
          ),
        },
      };
    }
    case 'connection-profile': {
      if (
        !settings.connections.some((c) => c.key === edit.key && c.kind === 'openai-api') ||
        !settings.profiles.some((p) => p.id === edit.profileId)
      )
        throw new Error('Choose an existing connection.');
      return {
        ...draft,
        values: {
          ...settings,
          connections: settings.connections.map((connection) =>
            connection.key === edit.key
              ? { ...connection, localProfileId: edit.profileId }
              : connection,
          ),
        },
      };
    }
    case 'preset': {
      const preset = configuration.presets.find((p) => p.id === draft.presetId);
      if (!preset) throw new Error('Choose an existing preset.');
      const updated = { ...preset, ...edit.patch };
      if (edit.patch.capability === 'draw' && preset.capability !== 'draw')
        Object.assign(updated, {
          model: edit.patch.model ?? '',
          effort: '',
          fast: false,
          imageOptions: { ...DEFAULT_IMAGE_OPTIONS },
        });
      if (edit.patch.capability === 'speak' && preset.capability !== 'speak')
        Object.assign(updated, {
          model: edit.patch.model ?? '',
          effort: '',
          fast: false,
          speechOptions: { voice: DEFAULT_VOICE },
        });
      const next = {
        ...settings,
        configuration: {
          ...configuration,
          presets: configuration.presets.map((p) => (p.id === preset.id ? updated : p)),
        },
      };
      return { ...draft, values: next };
    }
    case 'connection-name':
      return {
        ...draft,
        values: {
          ...settings,
          connections: settings.connections.map((connection) =>
            connection.key === edit.key ? { ...connection, name: edit.name } : connection,
          ),
        },
      };
    case 'preset-connection': {
      const connection = settings.connections.find((item) => item.key === edit.key);
      const preset = configuration.presets.find((item) => item.id === draft.presetId);
      if (!connection || !preset) throw new Error('Choose an available connection.');
      const saved = draftInspectionSettings(draft);
      const kind = connection.kind === 'chatgpt-plan' ? 'chatgpt-plan' : 'openai-compatible';
      const choices =
        preset.provider === kind
          ? preset
          : presetFromSelection(
              { ...inspectDraftPreset(draft), provider: kind },
              preset.id,
              preset.name,
            );
      const updated = {
        ...preset,
        model: choices.model,
        effort: choices.effort,
        fast: choices.fast,
        temperature: choices.temperature,
        topK: choices.topK,
        shared: draft.retained.sharedPresetRevision !== undefined,
        connectionKey: connection.key,
        provider:
          connection.kind === 'chatgpt-plan'
            ? ('chatgpt-plan' as const)
            : ('openai-compatible' as const),
        profileId:
          selectLocalProfile(saved, connection) ??
          (connection.kind === 'openai-api' ? connection.key : undefined),
      };
      const configured = {
        ...settings,
        configuration: {
          ...configuration,
          presets: configuration.presets.map((item) => (item.id === preset.id ? updated : item)),
        },
      };
      return { ...draft, values: configured };
    }
    case 'settings':
      return { ...draft, values: { ...settings, ...edit.patch } };
    case 'preset-local-provider': {
      const preset = configuration.presets.find((p) => p.id === draft.presetId);
      if (!preset) throw new Error('Choose an existing preset.');
      const choices = presetFromSelection(
        { ...inspectDraftPreset(draft), provider: edit.provider },
        preset.id,
        preset.name,
      );
      const updated = {
        ...preset,
        ...choices,
        connectionKey: undefined,
        shared: undefined,
        effort: choices.effort,
        fast: choices.fast,
        temperature: choices.temperature,
        topK: choices.topK,
      };
      const next = {
        ...settings,
        configuration: {
          ...configuration,
          presets: configuration.presets.map((p) => (p.id === preset.id ? updated : p)),
        },
      };
      return { ...draft, values: next };
    }
    case 'select-preset': {
      const preset = configuration.presets.find((item) => item.id === edit.id);
      if (!preset) throw new Error('Choose an existing preset.');
      return {
        ...draft,
        presetId: preset.id,
      };
    }
    case 'add-preset':
      return {
        ...draft,
        presetId: edit.id,
        values: {
          ...settings,
          configuration: {
            ...configuration,
            presets: [
              ...configuration.presets,
              presetFromSelection(
                inspectDraftPreset(draft),
                edit.id,
                nextName('New preset', configuration.presets),
              ),
            ],
          },
        },
      };
    case 'preset-name':
      return {
        ...draft,
        values: {
          ...settings,
          configuration: {
            ...configuration,
            presets: configuration.presets.map((item) =>
              item.id === draft.presetId ? { ...item, name: edit.name } : item,
            ),
          },
        },
      };
    case 'remove-preset': {
      const presets = configuration.presets.filter((preset) => preset.id !== draft.presetId);
      return {
        ...draft,
        presetId: presets[0]!.id,
        values: { ...settings, configuration: { ...configuration, presets } },
      };
    }
    case 'select-recipe':
      if (!configuration.recipes.some((recipe) => recipe.id === edit.id))
        throw new Error('Choose an existing action.');
      return { ...draft, recipeId: edit.id };
    case 'add-illustrate': {
      const draw = configuration.presets.find((p) => p.capability === 'draw');
      const preset = draw ?? illustrationPreset(draftInspectionSettings(draft));
      return {
        ...draft,
        recipeId: 'recipe-illustrate',
        values: {
          ...settings,
          configuration: {
            ...configuration,
            presets: draw
              ? configuration.presets
              : [
                  ...configuration.presets,
                  { ...preset, name: nextName(preset.name, configuration.presets) },
                ],
            recipes: [
              ...configuration.recipes,
              {
                ...illustrationRecipe(),
                name: nextName('Illustrate', configuration.recipes),
                presetId: preset.id,
              },
            ],
          },
        },
      };
    }
    case 'add-recipe': {
      const portable =
        draft.retained.sharedPresetRevision !== undefined &&
        configuration.presets.find(sharedWrite);
      const shared = edit.mode !== 'local' && portable;
      const writing = shared || writePreset(draft)!;
      const original =
        edit.mode === 'duplicate' || edit.mode === 'copy'
          ? configuration.recipes.find((r) => r.id === draft.recipeId)
          : undefined;
      if (edit.mode === 'copy' && (!shared || !original || original.capability === 'draw'))
        throw Error('Choose a shared Write Model Preset first.');
      const created: Recipe = original
        ? {
            ...original,
            id: edit.id,
            name: nextName(
              original.name.slice(0, 68) + (edit.mode === 'copy' ? ' (Shared)' : ' (Copy)'),
              configuration.recipes,
            ),
            ...(edit.mode === 'copy' && {
              sharedTarget: 'model',
              includeContext: false,
              presetId: configuration.presets.some(
                (p) => p.id === original.presetId && sharedWrite(p),
              )
                ? original.presetId
                : '',
            }),
          }
        : {
            id: edit.id,
            name: nextName('New action', configuration.recipes),
            presetId: writing.id,
            template: '{{text}}',
            systemPrompt: shared ? '' : DEFAULT_RECIPE_SYSTEM_PROMPT,
            ...(shared && { sharedTarget: 'model' as const, includeContext: false }),
          };
      return {
        ...draft,
        recipeId: edit.id,
        values: {
          ...settings,
          configuration: {
            ...configuration,
            recipes: [...configuration.recipes, created],
          },
        },
      };
    }
    case 'recipe':
      return {
        ...draft,
        values: {
          ...settings,
          configuration: {
            ...configuration,
            recipes: configuration.recipes.map((recipe) =>
              recipe.id === draft.recipeId ? { ...recipe, ...edit.patch, id: recipe.id } : recipe,
            ),
          },
        },
      };
    case 'default-recipe':
      if (!configuration.recipes.some((recipe) => recipe.id === edit.id))
        throw new Error('Choose an existing default action.');
      return {
        ...draft,
        values: { ...settings, configuration: { ...configuration, selectedRecipeId: edit.id } },
      };
    case 'remove-recipe':
      return {
        ...draft,
        recipeId: configuration.selectedRecipeId,
        values: {
          ...settings,
          configuration: {
            ...configuration,
            recipes: configuration.recipes.filter((recipe) => recipe.id !== draft.recipeId),
          },
        },
      };
  }
}

export function settingsForSave(draft: SettingsDraft): Configuration {
  const settings = settingsFromDraft(draft);
  validateConfiguration(configurationFor(settings), settings.sharedPresetRevision !== undefined);
  validateSettingsConnections(settings);
  if (settings.connections) validateConnections(settings.connections);
  return structuredClone(settings);
}
