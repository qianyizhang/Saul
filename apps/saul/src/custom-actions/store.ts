import { scopedCall, ConfigUnavailableError } from '../native/config-transport';
import { isRecord as record } from '../../shared/model/value.mts';
import type { ActionChoice } from '../../shared/model/custom-action.ts';
import {
  deserializeChoices,
  recoverChoices,
  serializeChoices,
  validatePart,
} from './choice-record';
import {
  type CallChoiceSource,
  type CallChoices,
  type CallEditorStorage,
  type SavedCallChoices,
  type SavedCallDraft,
} from './contract';

const CHOICES_KEY = 'saul_call_choices_v1';
const DRAFT_KEY = 'saul_call_draft_v1';
const UNIFIED_KEY = 'saul_calls_unified';
const DRAFT_FIELDS = ['candidate', 'prompt', 'raw', 'error', 'building'] as const;

function localRecord(value: unknown): { revision: number; value: unknown } {
  if (
    record(value) &&
    Number.isSafeInteger(value.revision) &&
    Number(value.revision) > 0 &&
    Object.hasOwn(value, 'value') &&
    Object.keys(value).length === 2
  )
    return { revision: Number(value.revision), value: value.value ?? null };
  return { revision: 0, value };
}

function choiceRecord(source: CallChoiceSource, value: unknown): SavedCallChoices {
  try {
    return {
      state: 'ready',
      source,
      choices: value === undefined ? { library: [] } : deserializeChoices(value),
    };
  } catch (error) {
    return {
      state: 'invalid',
      source,
      error: error instanceof Error ? error.message : String(error),
      recovery: recoverChoices(value),
    };
  }
}

/** Serialize choice writes independently from drafts. */
export function createCustomActionStore(): CallEditorStorage & {
  readLibrary(): Promise<ActionChoice[]>;
} {
  let pending: Promise<unknown> = Promise.resolve();
  function choiceOperation<T>(work: () => Promise<T>) {
    const next = pending.then(work);
    pending = next.catch(() => undefined);
    return next;
  }

  async function saveChoices(source: CallChoiceSource, choices: CallChoices) {
    const value = serializeChoices(choices);
    const data = await chrome.storage.local.get([CHOICES_KEY, UNIFIED_KEY]);
    if (source.kind === 'chrome') {
      if (data[UNIFIED_KEY] || source.revision !== localRecord(data[CHOICES_KEY]).revision)
        throw new Error('Saved Calls changed. Reload the saved selection.');
      await chrome.storage.local.set({
        [CHOICES_KEY]: { revision: source.revision + 1, value },
      });
      return;
    }
    // The pending marker prevents fallback after a write with unknown delivery.
    if (!data[UNIFIED_KEY]) await chrome.storage.local.set({ [UNIFIED_KEY]: 'pending' });
    try {
      await scopedCall({
        action: 'config-save',
        section: 'calls',
        revision: source.revision,
        value,
      });
    } catch (error) {
      if (!(error instanceof ConfigUnavailableError)) throw error;
      throw new Error(
        'Could not confirm the saved Call preset. Check the current selection before changing it again.',
        { cause: error },
      );
    }
    if (data[UNIFIED_KEY] !== true) {
      try {
        await chrome.storage.local.set({ [UNIFIED_KEY]: true });
      } catch {
        // The shared write is acknowledged. The pending marker still prevents
        // fallback while the helper is out, and the next read can confirm it.
      }
    }
  }

  const readChoices = (): Promise<SavedCallChoices> =>
    choiceOperation(async () => {
      const data = await chrome.storage.local.get([CHOICES_KEY, UNIFIED_KEY]);
      const local = localRecord(data[CHOICES_KEY]);
      let source: CallChoiceSource;
      let configValue: unknown;
      try {
        const config = await scopedCall({ action: 'config-read', section: 'calls' });
        source = { kind: 'shared', revision: config.revision };
        if (config.value && data[UNIFIED_KEY] !== true) {
          try {
            await chrome.storage.local.set({ [UNIFIED_KEY]: true });
          } catch (error) {
            if (data[UNIFIED_KEY] !== 'pending') throw error;
          }
        }
        if (!config.value && data[UNIFIED_KEY] === true) return choiceRecord(source, undefined);
        configValue = config.value;
      } catch (error) {
        if (data[UNIFIED_KEY] || !(error instanceof ConfigUnavailableError)) throw error;
        source = { kind: 'chrome', revision: local.revision };
      }

      const saved = choiceRecord(source, configValue ?? local.value);
      if (
        saved.state !== 'ready' ||
        source.kind === 'chrome' ||
        configValue !== undefined ||
        local.value === undefined
      )
        return saved;
      // Promote the current Chrome selection before exposing a shared revision.
      await saveChoices(source, saved.choices);
      return { ...saved, source: { ...source, revision: source.revision + 1 } };
    });

  return {
    readChoices,
    async readLibrary() {
      const saved = await readChoices();
      return saved.state === 'ready'
        ? (saved.choices.library ?? []).filter((choice) => choice.revision.approved === true)
        : [];
    },
    saveChoices: (source, choices) => choiceOperation(() => saveChoices(source, choices)),
    async readDraft() {
      const data = await chrome.storage.local.get(DRAFT_KEY);
      const draft = data[DRAFT_KEY] ?? {};
      validatePart(draft, DRAFT_FIELDS);
      return draft as SavedCallDraft;
    },
    async saveDraft(draft) {
      validatePart(draft, DRAFT_FIELDS);
      await chrome.storage.local.set({ [DRAFT_KEY]: draft });
    },
  };
}
