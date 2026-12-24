import { getMinimumMode } from '../storage/presentation';
import { readDeepDiveInstruction } from '../deep-dives/background';
import type { ToolResults } from '../../shared/protocol/protocol.mts';
import {
  configurationFor,
  recipePreset,
  type Configuration,
  type ReadingConfiguration,
} from '../configuration/definition';
import type { Recipe } from '../../shared/model/presets.ts';

function summary(config: ReadingConfiguration, r: Recipe) {
  return {
    id: r.id,
    name: r.name,
    scope: r.sharedTarget ? ('shared' as const) : ('local' as const),
    presetAvailable: !!recipePreset(config, r),
  };
}

export function preflightActions(settings: Configuration) {
  const config = configurationFor(settings);
  return config.recipes
    .filter((r) => (r.capability ?? 'write') === 'write' && r.sharedTarget !== 'agent')
    .map((r) => ({ ...summary(config, r), presetId: r.presetId }));
}

// Allowlist the public fields here. Neither a configuration nor a connection is a wire value.
export async function inspectSettings(
  settings: Configuration,
  actionId?: string,
): Promise<ToolResults['saul_settings_read']> {
  const config = configurationFor(settings);
  const describe = (r: Recipe) => ({
    ...summary(config, r),
    capability: r.capability ?? ('write' as const),
    target: { kind: r.sharedTarget ?? ('model' as const), presetId: r.presetId },
  });
  if (actionId !== undefined) {
    const r = config.recipes.find((a) => a.id === actionId);
    if (!r) throw new Error('Unknown Action. Read settings again to choose an Action ID.');
    return {
      action: {
        ...describe(r),
        instructions: r.systemPrompt,
        template: r.template,
        ...(r.sharedTarget && { includeContext: r.includeContext ?? false }),
      },
    };
  }
  const [minimumMode, deepDiveInstruction] = await Promise.all([
    getMinimumMode(),
    readDeepDiveInstruction(),
  ]).catch(() => {
    throw new Error('Preferences unavailable. Review Saul Settings.');
  });
  const c = settings.contextPolicy;
  return {
    defaultActionId: config.selectedRecipeId,
    actions: config.recipes.map(describe),
    modelPresets: config.presets.map((p) => ({
      id: p.id,
      name: p.name,
      provider: p.provider,
      model: p.model,
      capability: p.capability ?? 'write',
      scope:
        p.shared || (p.provider === 'chatgpt-plan' && settings.sharedPresetRevision !== undefined)
          ? 'shared'
          : 'local',
      connection: settings.connections.find((item) => item.key === p.connectionKey)?.name,
      effort: p.effort,
      fast: p.fast ?? false,
      temperature: p.temperature,
      topK: p.topK,
      ...(p.imageOptions && {
        imageOptions: {
          size: p.imageOptions.size,
          quality: p.imageOptions.quality,
          outputFormat: p.imageOptions.outputFormat,
        },
      }),
      ...(p.speechOptions && { speechOptions: { voice: p.speechOptions.voice } }),
    })),
    preferences: {
      minimumMode,
      deepDiveInstruction,
      responseLanguage: settings.responseLanguage || null,
      pdfProcessing: settings.summaryPdfProcessing ?? 'attachment',
      context: {
        includeSelection: c.includeSelection,
        includeContainingHeading: c.includeContainingHeading,
        includeContainingParagraph: c.includeContainingParagraph,
        includePageMetadata: c.includePageMetadata,
        ...(c.surroundingCharacters && {
          surroundingCharacters: {
            before: c.surroundingCharacters.before,
            after: c.surroundingCharacters.after,
          },
        }),
      },
    },
  };
}
