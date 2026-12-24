import { sharedWrite } from '../../shared/model/action';
import { revisionOf } from '../../shared/model/revision';
import type { ToolArgs, ToolResults } from '../../shared/protocol/protocol.mts';
import { configurationFor, recipePreset, type Configuration } from '../configuration/definition';
import { createSettingsDraft, editSettingsDraft, settingsForSave } from '../settings/draft';
import type { SettingsState } from '../settings/contract';

type Edit = ToolArgs['saul_settings_preview']['edit'];
type Preview = ToolResults['saul_settings_preview'];

function describe(
  settings: Configuration,
  edit: Edit,
  createdId?: string,
): Record<string, string | boolean> {
  const config = configurationFor(settings);
  switch (edit.kind) {
    case 'defaultAction':
      return { defaultActionId: config.selectedRecipeId };
    case 'createAction':
    case 'action': {
      const id = edit.kind === 'action' ? edit.actionId : createdId;
      const r = config.recipes.find((a) => a.id === id);
      if (!r || r.capability === 'draw' || r.sharedTarget === 'agent')
        throw Error('Choose an existing model-backed text Action.');
      return {
        name: r.name,
        template: r.template,
        instructions: r.systemPrompt,
        presetId: r.presetId,
      };
    }
    case 'responseLanguage':
      return { responseLanguage: settings.responseLanguage ?? '' };
    case 'pdfProcessing':
      return { pdfProcessing: settings.summaryPdfProcessing ?? 'attachment' };
    case 'context':
      return { [edit.field]: settings.contextPolicy[edit.field] };
  }
}

export async function previewSettings(
  current: Extract<SettingsState, { state: 'ready' }>,
  edit: Edit,
  grantRevision: string,
) {
  const draft = createSettingsDraft(current.settings);
  const config = draft.values.configuration;
  const before = edit.kind === 'createAction' ? {} : describe(current.settings, edit);
  let createdId: string | undefined;
  const action =
    'actionId' in edit ? config.recipes.find((a) => a.id === edit.actionId) : undefined;
  if ('actionId' in edit && !action) throw Error('Unknown Action. Read settings again.');
  let next;
  if (edit.kind === 'createAction') {
    const shared = edit.scope === 'shared';
    const preset = config.presets.find((p) => p.id === edit.presetId);
    if (
      !preset ||
      (preset.capability ?? 'write') !== 'write' ||
      (shared && (current.settings.sharedPresetRevision === undefined || !sharedWrite(preset)))
    ) {
      throw Error('Choose a compatible Write Model Preset for this scope.');
    }
    createdId = crypto.randomUUID();
    const added = editSettingsDraft(draft, {
      type: 'add-recipe',
      id: createdId,
      ...(!shared && { mode: 'local' as const }),
    });
    next = editSettingsDraft(added, {
      type: 'recipe',
      patch: {
        name: edit.name,
        systemPrompt: edit.instructions,
        template: edit.template ?? '{{text}}',
        presetId: preset.id,
      },
    });
  } else if (edit.kind === 'action') {
    const { instructions, ...other } = edit.patch;
    const patch = { ...other, ...(instructions !== undefined && { systemPrompt: instructions }) };
    if (!action || !recipePreset(config, { ...action, ...patch }))
      throw Error('Choose a compatible Model Preset.');
    next = editSettingsDraft(
      editSettingsDraft(draft, { type: 'select-recipe', id: edit.actionId }),
      { type: 'recipe', patch },
    );
  } else if (edit.kind === 'defaultAction') {
    if (!action || !recipePreset(config, action))
      throw Error('Choose an Action with a compatible Model Preset.');
    next = editSettingsDraft(draft, { type: 'default-recipe', id: edit.actionId });
  } else {
    const patch =
      edit.kind === 'context'
        ? { contextPolicy: { ...current.settings.contextPolicy, [edit.field]: edit.value } }
        : edit.kind === 'responseLanguage'
          ? { responseLanguage: edit.value }
          : { summaryPdfProcessing: edit.value };
    next = editSettingsDraft(draft, { type: 'settings', patch });
  }
  let settings: Configuration;
  try {
    settings = settingsForSave(next);
  } catch {
    throw Error(
      'Invalid change. Check the Action name, template, Model Preset and saved settings.',
    );
  }
  const after = describe(settings, edit, createdId);
  const changes = createdId
    ? Object.entries(after).map(([field, value]) => ({ field, before: '', after: value }))
    : Object.entries(before).flatMap(([field, value]) =>
        value === after[field] ? [] : [{ field, before: value, after: after[field]! }],
      );
  if (!changes.length) throw Error('Already saved. No change needed.');
  const preview: Preview = {
    scope:
      edit.kind === 'createAction'
        ? edit.scope
        : edit.kind === 'action' && action?.sharedTarget
          ? 'shared'
          : 'local',
    subject: edit.kind === 'createAction' ? edit.name : (action?.name ?? 'Saul preferences'),
    changes,
    review: await revisionOf([grantRevision, current.revision, edit]),
  };
  return { settings, preview, createdId };
}

export type CommitSettings = (baseline: string, settings: Configuration) => Promise<SettingsState>;
export async function applySettings(
  current: Extract<SettingsState, { state: 'ready' }>,
  edit: Edit,
  plan: Awaited<ReturnType<typeof previewSettings>>,
  review: string,
  commit: CommitSettings,
  read: () => Promise<Extract<SettingsState, { state: 'ready' }>>,
) {
  if (review !== plan.preview.review) throw Error('Settings or proposal changed. Preview again.');
  const saved = await commit(current.revision, plan.settings).catch((error: unknown) => {
    if (error instanceof Error && /shared configuration may already/i.test(error.message))
      throw Error(
        'Shared settings may have saved while local save failed. Inspect both before retrying.',
      );
    throw Error('Settings save not confirmed. Read settings before trying again.');
  });
  if (saved.state !== 'ready') throw Error('Settings changed. Read settings and preview again.');
  const actual = await read().catch(() => undefined);
  if (
    !actual ||
    JSON.stringify(describe(actual.settings, edit, plan.createdId)) !==
      JSON.stringify(describe(plan.settings, edit, plan.createdId))
  )
    throw Error('Could not verify saved settings. Inspect the current values before retrying.');
  const { scope, subject, changes } = plan.preview;
  return {
    scope,
    subject,
    changes,
    saved: true,
    ...(plan.createdId && { actionId: plan.createdId }),
  } satisfies ToolResults['saul_settings_apply'];
}
