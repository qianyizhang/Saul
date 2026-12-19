import {
  conversationLimit,
  followUpQuestionLimit,
  validFollowUpQuestion,
  type ResolvedContext,
} from '../../shared/model/reading.ts';
import type { Configuration } from '../configuration/definition';
import type { RunInput } from '../../shared/protocol/history-types.ts';
import { configurationFor } from '../configuration/definition';
import { renderRecipePrompt } from './prompts';
import { preparePreset, prepareFrozenPreset } from '../configuration/resolver';
import { validateModelPrompts } from '../../shared/model/execution-route.ts';
import { readingContext, frozenReadingRecipe } from '../../shared/protocol/reading-history.mts';
import { answerText, parseTerms } from '../../shared/model/tag-stream-parser.ts';

const FOLLOW_UP_INSTRUCTION =
  'Answer the latest follow-up question directly. Use the original passage and earlier exchanges as context.';

export function prepareRecipeRun(
  settings: Configuration,
  context: ResolvedContext,
  recipeId: string,
  inspectOnly = false,
): { input: RunInput; credential: string } {
  const configuration = configurationFor(settings);
  const recipe = configuration.recipes.find((item) => item.id === recipeId);
  if (!recipe) throw new Error('This action no longer exists. Choose an action in Settings.');
  const preset = configuration.presets.find((item) => item.id === recipe.presetId);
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
    userPrompt: renderRecipePrompt(recipe, context, language),
    recipe: structuredClone(recipe),
    preset: structuredClone(prepared.choices.preset!),
  };
  return { input, credential: prepared.credential };
}

export function prepareFrozenRun(
  settings: Configuration,
  original: RunInput,
): { input: RunInput; credential: string } {
  validateModelPrompts(original);
  if (
    !readingContext.safeParse(original.context).success ||
    (original.recipe !== undefined && !frozenReadingRecipe.safeParse(original.recipe).success) ||
    (original.followUpQuestion !== undefined && typeof original.followUpQuestion !== 'string')
  )
    throw new Error('Invalid saved reading input. Start a new explanation.');
  return prepareFrozenPreset(settings, original);
}

export function prepareFollowUpRun(
  settings: Configuration,
  original: RunInput,
  answer: string,
  question: string,
): { input: RunInput; credential: string } {
  if (original.preset?.capability === 'draw')
    throw new Error('Select the passage and Illustrate to create another image.');
  if (!validFollowUpQuestion(question))
    throw new Error(
      `Enter a follow-up question of up to ${followUpQuestionLimit.toLocaleString('en-US')} characters.`,
    );
  const previousAnswer = answerText(parseTerms(answer));
  if (!previousAnswer.trim())
    throw new Error('Wait for a completed answer before asking a follow-up.');
  const prepared = prepareFrozenRun(settings, original);
  if (!prepared.input.systemPrompt.endsWith(FOLLOW_UP_INSTRUCTION))
    prepared.input.systemPrompt = [prepared.input.systemPrompt, FOLLOW_UP_INSTRUCTION]
      .filter(Boolean)
      .join('\n\n');
  prepared.input.userPrompt += `\n\n--- Previous answer ---\n${previousAnswer}\n\n--- Follow-up question ---\n${question}`;
  if (prepared.input.userPrompt.length > conversationLimit)
    throw new Error('This conversation is too long. Start a new explanation.');
  prepared.input.followUpQuestion = question;
  return prepared;
}
