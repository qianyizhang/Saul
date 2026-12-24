import { actionChoiceKey, type ActionChoice } from '../../shared/model/custom-action.ts';
import { isRecord as record } from '../../shared/model/value.mts';
import { validateSavedActionState, type CallChoices } from './contract';

const CHOICE_FIELDS = ['library', 'selected', 'previous', 'builtinPresetId', 'sharedActionId'];
const STORED_FIELDS = [...CHOICE_FIELDS, 'schema'];

export function validatePart(value: unknown, keys: readonly string[]) {
  validateSavedActionState(value);
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new Error('Invalid Call data.');
}

/** The library owns each custom choice. Slots persist only references to its entries. */
export function serializeChoices(choices: CallChoices): Record<string, unknown> {
  validatePart(choices, CHOICE_FIELDS);
  const { builtinPresetId, library, selected, previous } = choices;
  const stored = {
    schema: 2,
    ...(choices.sharedActionId && { sharedActionId: choices.sharedActionId }),
    library: library ?? [],
    ...(builtinPresetId === undefined ? {} : { builtinPresetId }),
    ...(selected && { selected: actionChoiceKey(selected) }),
    ...(previous && { previous: actionChoiceKey(previous) }),
  };
  deserializeChoices(stored);
  return stored;
}

export function deserializeChoices(value: unknown): CallChoices {
  if (
    !record(value) ||
    value.schema !== 2 ||
    !Array.isArray(value.library) ||
    Object.keys(value).some((key) => !STORED_FIELDS.includes(key))
  )
    throw new Error('Invalid Call data.');
  const { library, builtinPresetId, selected, previous } = value;
  validateSavedActionState({ library, builtinPresetId, sharedActionId: value.sharedActionId });
  if (selected && value.sharedActionId) throw Error('Ambiguous Call selection.');
  const choices = new Map(
    (library as ActionChoice[]).map((choice) => [actionChoiceKey(choice), choice]),
  );
  const resolve = (key: unknown) => {
    if (key === undefined) return undefined;
    if (typeof key !== 'string' || !choices.has(key))
      throw new Error('A saved Call choice is missing from the library.');
    return choices.get(key);
  };
  return {
    library,
    ...(value.sharedActionId !== undefined && { sharedActionId: value.sharedActionId as string }),
    builtinPresetId: builtinPresetId as string | undefined,
    selected: resolve(selected),
    previous: resolve(previous),
  };
}

/** Preserve readable entries when the user explicitly resets a damaged selection. */
export function recoverChoices(value: unknown): CallChoices | undefined {
  if (!record(value)) return { library: [] };
  if (value.schema !== 2 || Object.keys(value).some((key) => !STORED_FIELDS.includes(key)))
    return undefined;
  const library = new Map<string, ActionChoice>();
  function add(choice: unknown) {
    if (choice === undefined) return undefined;
    try {
      const entry: unknown = { selected: choice };
      validateSavedActionState(entry);
      if (!entry.selected) return undefined;
      const key = actionChoiceKey(entry.selected);
      if (!library.has(key) && library.size >= 128) return undefined;
      library.set(key, entry.selected);
      return entry.selected;
    } catch {
      return undefined;
    }
  }
  if (Array.isArray(value.library)) for (const choice of value.library) add(choice);
  const resolve = (choice: unknown) =>
    typeof choice === 'string' ? library.get(choice) : undefined;
  const previous = resolve(value.previous);
  const selected = resolve(value.selected);
  let builtinPresetId: string | undefined;
  try {
    const entry: unknown = { builtinPresetId: value.builtinPresetId };
    validateSavedActionState(entry);
    builtinPresetId = entry.builtinPresetId;
  } catch {
    // The damaged built-in reference can be chosen again after recovery.
  }
  return { library: [...library.values()], previous, selected, builtinPresetId };
}
