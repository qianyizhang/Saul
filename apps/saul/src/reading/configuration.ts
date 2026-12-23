import { asSharedAction, prepareText, sharedWrite } from '../../shared/model/action.ts';
import type { ResolvedContext } from '../../shared/model/reading.ts';
import type { Configuration } from '../configuration/definition';
import type { RunInput } from '../../shared/protocol/history-types.ts';
import { configurationFor } from '../configuration/definition';
import { renderRecipePrompt, renderReadingContext } from './prompts';
import { preparePreset, prepareFrozenPreset } from '../configuration/resolver';
import { validateModelPrompts } from '../../shared/model/execution-route.ts';
import { readingContext, frozenReadingRecipe } from '../../shared/protocol/reading-history.mts';

export function prepareRecipeRun(
  settings: Configuration,
  context: ResolvedContext,
  recipeId: string,
  inspectOnly = false,
  override?: string,
): { input: RunInput; credential: string } {
  const configuration = configurationFor(settings);
  const recipe = configuration.recipes.find((item) => item.id === recipeId);
  if (!recipe) throw new Error('This action no longer exists. Choose an action in Settings.');
  if (recipe.sharedTarget === 'agent') throw Error('Agent execution is unavailable.');
  if (override && !recipe.sharedTarget)
    throw Error('Choose a shared Action to override its Model Preset.');
  const preset = configuration.presets.find(
    (item) =>
      item.id === (override ?? recipe.presetId) && (!recipe.sharedTarget || sharedWrite(item)),
  );
  if (recipe.sharedTarget) {
    const policy = settings.contextPolicy;
    context = recipe.includeContext
      ? {
          selection: context.selection,
          pageTitle: policy.includePageMetadata ? context.pageTitle : '',
          pageUrl: policy.includePageMetadata ? context.pageUrl : '',
          ...(policy.includeContainingParagraph && { paragraph: context.paragraph }),
          ...(policy.includeContainingHeading && { heading: context.heading }),
          ...(policy.surroundingCharacters && { surroundingText: context.surroundingText }),
        }
      : { selection: context.selection, pageTitle: '', pageUrl: '' };
  }
  if (!preset)
    throw new Error(`Action “${recipe.name}” needs its default preset. Choose one in Settings.`);
  const prepared = preparePreset(settings, preset, recipe.capability ?? 'write', inspectOnly);
  const language = settings.responseLanguage
    ? `Respond in ${settings.responseLanguage}.`
    : 'Respond in the language of the selected text.';
  const input: RunInput = {
    ...prepared.choices,
    context: structuredClone(context),
    systemPrompt: recipe.systemPrompt,
    userPrompt: recipe.sharedTarget
      ? [
          renderReadingContext(context),
          prepareText(asSharedAction(recipe), context.selection).userPrompt,
        ]
          .filter(Boolean)
          .join('\n')
      : renderRecipePrompt(recipe, context, language),
    recipe: structuredClone(recipe),
    preset: structuredClone(prepared.choices.preset!),
  };
  return { input, credential: prepared.credential };
}

export function prepareFrozenRun(
  settings: Configuration,
  original: RunInput,
): { input: RunInput; credential: string } {
  if (original.recipe?.sharedTarget === 'agent') throw Error('Agent execution is unavailable.');
  validateModelPrompts(original);
  if (
    !readingContext.safeParse(original.context).success ||
    (original.recipe !== undefined && !frozenReadingRecipe.safeParse(original.recipe).success) ||
    (original.followUpQuestion !== undefined && typeof original.followUpQuestion !== 'string')
  )
    throw new Error('Invalid saved reading input. Start a new explanation.');
  return prepareFrozenPreset(settings, original);
}
