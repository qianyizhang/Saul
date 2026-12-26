import { sample } from './helpers/shared-action';
import { portableSettings } from '../src/configuration/scoped';
import { asRecipe, sharedWrite } from '../shared/model/action.ts';
import { expect, it } from 'vitest';
import {
  isSharedPreset,
  createSettingsDraft,
  editSettingsDraft,
  settingsForSave,
  settingsFromDraft,
  inspectDraftPreset,
} from '../src/settings/draft';
import { DEFAULT_CONFIGURATION } from '../src/configuration/definition';
import { configurationFor, validateConfiguration } from '../src/configuration/definition';

import { savedChoices } from './helpers/settings';

it('derives the inspected route without replacing the standalone account or saved provider', () => {
  let draft = createSettingsDraft(savedChoices());
  draft = editSettingsDraft(draft, { type: 'select-preset', id: 'plan-b' });
  expect(inspectDraftPreset(draft).plan).toEqual({
    accountId: 'bound-B',
    model: 'plan-model',
    effort: 'high',
    fast: true,
  });
  draft = editSettingsDraft(draft, { type: 'preset', patch: { model: 'edited-plan-model' } });
  expect(settingsForSave(draft).chatgptPlan).toEqual({
    accountId: 'local-A',
    model: 'saved-plan-model',
  });
  expect(inspectDraftPreset(draft).plan?.accountId).toBe('bound-B');
  draft = editSettingsDraft(draft, { type: 'select-preset', id: 'other' });
  expect(inspectDraftPreset(draft).remote).toMatchObject({
    baseUrl: 'https://other.example.test/v1',
    model: 'other-model',
    temperature: 0.8,
  });
  expect(settingsForSave(draft).activeProfileId).toBe('default');
});

it('updates only an explicitly edited active profile route at the transport boundary', () => {
  const source = savedChoices();
  // Valid older records can disagree with the active profile; inspection must not repair them.
  source.openaiCompatible.baseUrl = 'https://retained.example.test/v1';
  source.openaiCompatible.apiKey = 'retained-key';
  const original = createSettingsDraft(source);
  let draft = editSettingsDraft(original, { type: 'select-preset', id: 'other' });
  expect(settingsForSave(draft).openaiCompatible).toEqual(source.openaiCompatible);
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'other',
    patch: { apiKey: 'other-new-key' },
  });
  expect(settingsForSave(draft).openaiCompatible).toEqual(source.openaiCompatible);
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { baseUrl: 'https://new.example.test/v1' },
  });
  expect(settingsForSave(draft).openaiCompatible).toEqual({
    ...source.openaiCompatible,
    baseUrl: 'https://new.example.test/v1',
    apiKey: '',
    credentialOwner: undefined,
  });
  expect(settingsForSave(original).openaiCompatible).toEqual(source.openaiCompatible);
  expect(inspectDraftPreset(draft).remote.apiKey).toBe('other-new-key');
});

it('keeps managed inspection and unavailable profile edits out of saved defaults', () => {
  const source = savedChoices();
  source.sharedCredentials = 'saul';
  source.connections[1]!.baseUrl = 'https://api.openai.com/v1';
  source.configuration!.presets.push({
    id: 'managed',
    name: 'Managed',
    provider: 'openai-compatible',
    connectionKey: 'openai-api',
    model: 'managed-model',
  });
  let draft = editSettingsDraft(createSettingsDraft(source), {
    type: 'select-preset',
    id: 'managed',
  });
  expect(inspectDraftPreset(draft).remote).toMatchObject({
    apiKey: '',
    credentialOwner: 'saul',
    model: 'managed-model',
  });
  expect(settingsForSave(draft).openaiCompatible).toEqual(source.openaiCompatible);
  draft = { ...draft, values: { ...draft.values, profiles: [] } };
  draft = editSettingsDraft(draft, { type: 'select-preset', id: 'other' });
  expect(inspectDraftPreset(draft).remote.baseUrl).toBe('');
  expect(draft.values.configuration.presets.find((p) => p.id === 'other')?.profileId).toBe('other');
});

it('retains editor IDs after save and shared ID remapping while keeping the saved default', () => {
  let draft = editSettingsDraft(createSettingsDraft(savedChoices()), {
    type: 'select-preset',
    id: 'plan-b',
  });
  draft = editSettingsDraft(draft, { type: 'select-recipe', id: 'recipe-lookup' });
  const saved = settingsForSave(draft);
  saved.configuration!.presets.find((p) => p.id === 'plan-b')!.id = 'remapped-plan';
  const received = createSettingsDraft(saved, draft);
  expect(received.presetId).toBe('remapped-plan');
  expect(received.recipeId).toBe('recipe-lookup');
  expect(received.values.configuration.selectedRecipeId).toBe('recipe-explain');
  expect(settingsForSave(received).chatgptPlan?.accountId).toBe('local-A');
});

it('lets both preset editors reach the stored limit and reuses Draw when full', () => {
  let draft = createSettingsDraft(savedChoices());
  const config = draft.values.configuration;
  config.recipes = config.recipes.filter((recipe) => recipe.id !== 'recipe-illustrate');
  const draw = config.presets.find((preset) => preset.capability === 'draw')!;
  while (draft.values.configuration.presets.length < 128) {
    draft = editSettingsDraft(draft, {
      type: 'add-preset',
      id: `new-${draft.values.configuration.presets.length}`,
    });
  }
  expect(settingsForSave(draft).configuration?.presets).toHaveLength(128);
  expect(() => editSettingsDraft(draft, { type: 'add-preset', id: 'extra' })).toThrow('128');
  const illustrate = editSettingsDraft(draft, { type: 'add-illustrate' });
  expect(illustrate.values.configuration.presets).toHaveLength(128);
  expect(illustrate.values.configuration.recipes.at(-1)?.presetId).toBe(draw.id);
});

it('seeds a new Write preset from the inspected values without changing saved defaults', () => {
  let draft = editSettingsDraft(createSettingsDraft(savedChoices()), {
    type: 'select-preset',
    id: 'other',
  });
  draft = editSettingsDraft(draft, { type: 'add-preset', id: 'new' });
  expect(draft.values.configuration.presets.at(-1)).toMatchObject({
    provider: 'openai-compatible',
    model: 'other-model',
    profileId: 'other',
    temperature: 0.8,
  });
  draft = editSettingsDraft(draft, { type: 'preset-connection', key: 'gpt-plan' });
  expect(draft.values.configuration.presets.at(-1)?.model).toBe('saved-plan-model');
  expect(settingsForSave(draft).openaiCompatible.model).toBe('saved-api-model');
});

it('keeps connection credentials separate when switching presets and connections', () => {
  let draft = createSettingsDraft(DEFAULT_CONFIGURATION);
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { apiKey: 'first-key' },
  });
  draft = editSettingsDraft(draft, { type: 'preset', patch: { model: 'first-model' } });
  draft = editSettingsDraft(draft, { type: 'add-connection', id: 'second' });
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'second',
    patch: { apiKey: 'second-key' },
  });
  draft = editSettingsDraft(draft, { type: 'add-preset', id: 'another' });
  draft = editSettingsDraft(draft, { type: 'preset-profile', id: 'second' });
  draft = editSettingsDraft(draft, { type: 'preset', patch: { model: 'second-model' } });
  draft = editSettingsDraft(draft, { type: 'select-preset', id: 'preset-current' });
  expect(inspectDraftPreset(draft).remote).toMatchObject({
    apiKey: 'first-key',
    model: 'first-model',
  });
  draft = editSettingsDraft(draft, { type: 'select-preset', id: 'another' });
  expect(inspectDraftPreset(draft).remote).toMatchObject({
    apiKey: 'second-key',
    model: 'second-model',
  });
  expect(settingsForSave(draft).profiles).toHaveLength(2);
});

it('clears credentials on origin changes while retaining same-origin path edits', () => {
  let draft = createSettingsDraft(DEFAULT_CONFIGURATION);
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { apiKey: 'private' },
  });
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { baseUrl: 'https://api.openai.com/other' },
  });
  expect(settingsFromDraft(draft).profiles![0]!.config.apiKey).toBe('private');
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { baseUrl: 'https://example.test/v1' },
  });
  expect(settingsFromDraft(draft).profiles![0]!.config.apiKey).toBe('');
});

it('owns recipe/preset references and preserves editing selection across unrelated changes', () => {
  let draft = createSettingsDraft(DEFAULT_CONFIGURATION);
  expect(() => editSettingsDraft(draft, { type: 'remove-preset' })).toThrow('used by');
  draft = editSettingsDraft(draft, { type: 'add-preset', id: 'spare' });
  draft = editSettingsDraft(draft, { type: 'add-recipe', id: 'new' });
  expect(configurationFor(settingsFromDraft(draft)).recipes.at(-1)?.presetId).toBe('spare');
  draft = editSettingsDraft(draft, {
    type: 'recipe',
    patch: { name: 'Custom', template: 'Read {{text}}' },
  });
  draft = editSettingsDraft(draft, { type: 'settings', patch: { responseLanguage: 'Chinese' } });
  expect(draft.recipeId).toBe('new');
  expect(draft.presetId).toBe('spare');
  expect(() => editSettingsDraft(draft, { type: 'remove-preset' })).toThrow('Custom');
  draft = editSettingsDraft(draft, { type: 'remove-recipe' });
  draft = editSettingsDraft(draft, { type: 'remove-preset' });
  expect(draft.presetId).toBe('preset-current');
  expect(configurationFor(settingsForSave(draft)).recipes).toHaveLength(4);
});

it('keeps invalid edits in the draft until explicit validation succeeds', () => {
  let draft = createSettingsDraft(DEFAULT_CONFIGURATION);
  draft = editSettingsDraft(draft, { type: 'recipe', patch: { template: '{{text' } });
  expect(() => settingsForSave(draft)).toThrow('Close each input');
  expect(configurationFor(settingsFromDraft(draft)).recipes[0]?.template).toBe('{{text');
  expect(configurationFor(DEFAULT_CONFIGURATION).recipes[0]?.template).not.toBe('{{text');
});

it('preserves a shared Draw preset through unrelated settings and connection-name edits', () => {
  const source = structuredClone(DEFAULT_CONFIGURATION);
  source.sharedPresetRevision = 2;
  source.connections = [
    { key: 'gpt-plan', name: 'Plan', kind: 'chatgpt-plan' },
    { key: 'openai-api', name: 'API', kind: 'openai-api' },
  ];
  const image = {
    id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
    name: 'Illustration',
    provider: 'openai-compatible' as const,
    connectionKey: 'openai-api',
    capability: 'draw' as const,
    shared: true,
    model: 'gpt-image-2.5-flare',
    effort: '',
    fast: false,
    imageOptions: { size: '1536x1024', quality: 'medium' },
  };
  source.configuration!.presets.push(image);
  let draft = createSettingsDraft(source);
  draft = editSettingsDraft(draft, { type: 'select-preset', id: image.id });
  draft = editSettingsDraft(draft, { type: 'settings', patch: { responseLanguage: 'Chinese' } });
  draft = editSettingsDraft(draft, { type: 'connection-name', key: 'openai-api', name: 'My API' });
  const saved = settingsForSave(draft);
  expect(saved.configuration!.presets.find((p) => p.id === image.id)).toEqual(image);
  expect(saved.connections?.[1]).toEqual({ key: 'openai-api', name: 'My API', kind: 'openai-api' });
});

it('edits provider connections without overwriting a selected Speak or Write preset', () => {
  let draft = createSettingsDraft(DEFAULT_CONFIGURATION);
  draft = editSettingsDraft(draft, { type: 'preset', patch: { model: 'write-choice' } });
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { apiKey: 'private', baseUrl: 'https://api.openai.com/v1' },
  });
  draft = editSettingsDraft(draft, { type: 'settings', patch: { responseLanguage: 'Chinese' } });
  draft = editSettingsDraft(draft, { type: 'preset-name', name: 'Chosen' });
  expect(settingsForSave(draft).configuration!.presets[0]).toMatchObject({
    name: 'Chosen',
    model: 'write-choice',
  });
  draft = editSettingsDraft(draft, { type: 'add-preset', id: 'speak' });
  draft = editSettingsDraft(draft, { type: 'preset-connection', key: 'openai-api' });
  draft = editSettingsDraft(draft, { type: 'preset', patch: { capability: 'speak' } });
  draft = editSettingsDraft(draft, {
    type: 'preset',
    patch: { speechOptions: { voice: 'cedar' } },
  });
  const speech = structuredClone(configurationFor(settingsFromDraft(draft)).presets.at(-1));
  draft = editSettingsDraft(draft, {
    type: 'connection',
    id: 'default',
    patch: { baseUrl: 'https://example.test/v1' },
  });
  expect(configurationFor(settingsFromDraft(draft)).presets.at(-1)).toEqual(speech);
  expect(settingsFromDraft(draft).profiles![0]!.config.apiKey).toBe('');
  draft = editSettingsDraft(draft, { type: 'select-preset', id: 'preset-current' });
  expect(configurationFor(settingsForSave(draft)).presets.at(-1)).toEqual(speech);
});

it('gives a new reading action a Write preset when a Speak preset is being edited', () => {
  let draft = createSettingsDraft(DEFAULT_CONFIGURATION);
  const writing = draft.presetId;
  draft = editSettingsDraft(draft, { type: 'add-preset', id: 'speak' });
  draft = editSettingsDraft(draft, { type: 'preset-connection', key: 'openai-api' });
  draft = editSettingsDraft(draft, { type: 'preset', patch: { capability: 'speak' } });
  draft = editSettingsDraft(draft, { type: 'add-recipe', id: 'reading' });
  expect(configurationFor(settingsFromDraft(draft)).recipes.at(-1)?.presetId).toBe(writing);
});

it('copies to a fresh shared ID only on request and requires explicit field and model repair', () => {
  const settings = savedChoices();
  settings.sharedPresetRevision = 1;
  const preset = settings.configuration!.presets.find((p) => p.id === 'plan-b')!;
  preset.id = crypto.randomUUID();
  const original = settings.configuration!.recipes[0]!;
  original.template = '{{text}} {{heading}}';
  const source = createSettingsDraft(settings);
  const id = crypto.randomUUID();
  let draft = editSettingsDraft(source, { type: 'add-recipe', id, mode: 'copy' });
  expect(draft.values.configuration.recipes.at(-1)).toMatchObject({
    id,
    sharedTarget: 'model',
    includeContext: false,
    presetId: '',
    template: original.template,
  });
  expect(() => settingsForSave(draft)).toThrow();
  draft = editSettingsDraft(draft, {
    type: 'recipe',
    patch: { presetId: preset.id, template: '{{text}}' },
  });
  const saved = settingsForSave(draft).configuration!;
  expect(saved.recipes[0]).toEqual(original);
  expect(saved.selectedRecipeId).toBe(settings.configuration!.selectedRecipeId);
  const duplicate = editSettingsDraft(draft, {
    type: 'add-recipe',
    id: crypto.randomUUID(),
    mode: 'duplicate',
  });
  expect(duplicate.values.configuration.recipes.at(-1)?.id).not.toEqual(id);
});

function actionLibrary(local: number, shared: number) {
  const settings = savedChoices();
  settings.sharedPresetRevision = 1;
  const config = settings.configuration!;
  config.presets.find((p) => p.id === 'plan-b')!.id = sample.action.target.presetId;
  const first = config.recipes[0]!;
  config.recipes = [
    first,
    ...Array.from({ length: local - 1 }, (_, i) => ({
      ...first,
      id: crypto.randomUUID(),
      name: 'Local ' + i,
    })),
    ...Array.from({ length: shared }, (_, i) =>
      asRecipe({ ...sample.action, id: crypto.randomUUID(), name: 'Shared ' + i }),
    ),
  ];
  return settings;
}
it.each(['shared', 'local'] as const)(
  'blocks adding or copying into a full %s list but allows the other scope',
  (scope) => {
    const shared = scope === 'shared';
    const settings = actionLibrary(shared ? 1 : 32, shared ? 32 : 1);
    const draft = createSettingsDraft(settings);
    const add = (mode?: 'local' | 'copy' | 'duplicate') =>
      editSettingsDraft(draft, { type: 'add-recipe', id: crypto.randomUUID(), mode });
    expect(() => add(shared ? undefined : 'local')).toThrow(/32/);
    expect(() => add(shared ? 'copy' : 'duplicate')).toThrow(/32/);
    expect(add(shared ? 'local' : undefined).values.configuration.recipes).toHaveLength(34);
    const config = settings.configuration!;
    const source = config.recipes.find((r) => !!r.sharedTarget === shared)!;
    config.recipes.push({ ...source, id: crypto.randomUUID(), name: 'Extra' });
    expect(() => validateConfiguration(config, true)).toThrow(/32/);
  },
);
it('shares one name scope across target kinds and allows 32 local plus 32 shared Actions', () => {
  const config = actionLibrary(32, 32).configuration!;
  const agent = config.recipes.at(-1)!;
  agent.sharedTarget = 'agent';
  agent.name = config.recipes[0]!.name;
  expect(() => validateConfiguration(config, true)).not.toThrow();
  agent.name = '  SHARED 0  ';
  expect(() => validateConfiguration(config, true)).toThrow(/unique/);
});

it('separates library membership, write eligibility and revision-backed editing', () => {
  const settings = savedChoices();
  const presets = configurationFor(settings).presets;
  const local = presets.find((p) => p.id === 'other')!;
  const plan = presets.find((p) => p.id === 'plan-b')!;
  const speech = presets.find((p) => p.id === 'speech')!;
  speech.shared = true;
  const shared = { ...local, id: 'shared', shared: true };
  presets.push(shared);
  expect([local, plan, speech, shared].map(sharedWrite)).toEqual([false, true, false, true]);
  for (const p of [plan, speech, shared]) {
    expect(isSharedPreset(p, undefined)).toBe(false);
    expect(isSharedPreset(p, 0)).toBe(true);
  }
  expect(isSharedPreset(local, 0)).toBe(false);
  expect(portableSettings(settings).configuration).toMatchObject({
    presets: presets.filter((p) => p !== shared && p !== plan && p !== speech),
  });
});
