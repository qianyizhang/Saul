import { savedChoices } from './helpers/settings';
import { expect, it } from 'vitest';
import {
  createSettingsDraft,
  editSettingsDraft,
  settingsFromDraft,
  settingsForSave,
} from '../src/settings/draft';
import { reviewSettings } from '../src/settings/recovery';
import { DEFAULT_CONFIGURATION } from '../src/configuration/definition';

const baseDraft = () => createSettingsDraft(DEFAULT_CONFIGURATION);

it('keeps the latest account when reviewing an unrelated edit on a bound preset', () => {
  const source = savedChoices();
  const base = createSettingsDraft(source);
  const selected = editSettingsDraft(base, { type: 'select-preset', id: 'plan-b' });
  const latest = {
    ...source,
    scopedConfigRevision: 7,
    chatgptPlan: { accountId: 'elsewhere-D', model: 'new-model', effort: 'low', fast: true },
  };
  const inspection = reviewSettings(base, selected, latest);
  expect(inspection.changes).toEqual([]);
  expect(inspection.apply({}).dirty).toBe(false);
  const mine = editSettingsDraft(selected, {
    type: 'settings',
    patch: { responseLanguage: 'Chinese' },
  });
  const applied = reviewSettings(base, mine, latest).apply({});
  expect(applied.draft.presetId).toBe('plan-b');
  expect(settingsForSave(applied.draft)).toMatchObject({
    chatgptPlan: latest.chatgptPlan,
    scopedConfigRevision: 7,
    responseLanguage: 'Chinese',
  });
});

it('rebuilds the saved active route from reviewed profile edits and keeps latest transport defaults', () => {
  const base = baseDraft();
  const mine = editSettingsDraft(base, {
    type: 'connection',
    id: 'default',
    patch: { baseUrl: 'https://edited.example.test/v1' },
  });
  const latest = settingsFromDraft(base);
  latest.openaiCompatible = { ...latest.openaiCompatible, model: 'latest-default' };
  latest.scopedConfigRevision = 12;
  const applied = reviewSettings(base, mine, latest).apply({});
  expect(settingsForSave(applied.draft).openaiCompatible).toMatchObject({
    baseUrl: 'https://edited.example.test/v1',
    apiKey: '',
    model: 'latest-default',
  });
  expect(settingsForSave(applied.draft).scopedConfigRevision).toBe(12);
  expect(applied.dirty).toBe(true);
});

it('reapplies only local fields onto latest values and preserves selection', () => {
  const base = baseDraft();
  const mine = editSettingsDraft(base, { type: 'preset-name', name: 'My writing' });
  const latest = editSettingsDraft(base, { type: 'preset', patch: { model: 'new-model' } });
  const review = reviewSettings(base, mine, settingsFromDraft(latest));
  expect(review.changes).toHaveLength(1);
  expect(review.changes[0]).toMatchObject({ mine: 'My writing', conflict: false });
  const result = review.apply({});
  expect(result.draft.values.configuration?.presets[0]).toMatchObject({
    name: 'My writing',
    model: 'new-model',
  });
  expect(result.draft.presetId).toBe(mine.presetId);
  expect(result.dirty).toBe(true);
  expect(base.values.configuration?.presets[0]?.name).not.toBe('My writing');
});

it('requires a choice for a field edited on both sides', () => {
  const base = baseDraft();
  const mine = editSettingsDraft(base, { type: 'preset-name', name: 'Mine' });
  const latest = editSettingsDraft(base, { type: 'preset-name', name: 'Elsewhere' });
  const review = reviewSettings(base, mine, settingsFromDraft(latest));
  const change = review.changes[0]!;
  expect(change.conflict).toBe(true);
  expect(() => review.apply({})).toThrow('Choose Mine or Latest');
  expect(review.apply({ [change.id]: 'mine' }).draft.values.configuration?.presets[0]?.name).toBe(
    'Mine',
  );
  const saved = review.apply({ [change.id]: 'latest' });
  expect(saved.draft.values.configuration?.presets[0]?.name).toBe('Elsewhere');
  expect(saved.dirty).toBe(false);
});

it('restores the inspected preset after an identity remap without treating inspection as an edit', () => {
  const base = editSettingsDraft(baseDraft(), { type: 'add-preset', id: 'second' });
  const latest = settingsForSave(base);
  latest.configuration!.presets.find((p) => p.id === 'second')!.id = 'remapped-second';
  latest.scopedConfigRevision = 8;
  const review = reviewSettings(base, base, latest);
  expect(review.changes).toEqual([]);
  const applied = review.apply({});
  expect(applied.draft.presetId).toBe('remapped-second');
  expect(applied.dirty).toBe(false);
});

it('requires an explicit choice before restoring an item deleted elsewhere', () => {
  const base = editSettingsDraft(baseDraft(), { type: 'add-preset', id: 'spare' });
  const mine = editSettingsDraft(base, { type: 'preset-name', name: 'Keep me' });
  const latest = editSettingsDraft(base, { type: 'remove-preset' });
  const review = reviewSettings(base, mine, settingsFromDraft(latest)),
    change = review.changes[0]!;
  expect(change).toMatchObject({ latest: 'Not present', conflict: true });
  expect(() => review.apply({})).toThrow('Choose');
  expect(
    review.apply({ [change.id]: 'mine' }).draft.values.configuration?.presets.at(-1)?.name,
  ).toBe('Keep me');
  expect(
    review
      .apply({ [change.id]: 'latest' })
      .draft.values.configuration?.presets.some((p) => p.id === 'spare'),
  ).toBe(false);
});

it('treats a local item deletion as an explicit choice and rejects broken references', () => {
  const base = editSettingsDraft(baseDraft(), { type: 'add-preset', id: 'spare' });
  const mine = editSettingsDraft(base, { type: 'remove-preset' });
  const unchanged = reviewSettings(base, mine, settingsFromDraft(base));
  expect(unchanged.changes[0]?.conflict).toBe(true);
  const latest = editSettingsDraft(base, { type: 'add-recipe', id: 'new-action' });
  const review = reviewSettings(base, mine, settingsFromDraft(latest)),
    change = review.changes[0]!;
  expect(() => review.apply({ [change.id]: 'mine' })).toThrow();
  expect(
    review
      .apply({ [change.id]: 'latest' })
      .draft.values.configuration?.presets.some((p) => p.id === 'spare'),
  ).toBe(true);
  expect(mine.values.configuration?.presets.some((p) => p.id === 'spare')).toBe(false);
});

it('keeps independent additions and latest ordering', () => {
  const base = baseDraft();
  const mine = editSettingsDraft(base, { type: 'add-preset', id: 'mine' });
  const latest = editSettingsDraft(base, { type: 'add-preset', id: 'theirs' });
  // Real editors choose unique names; resolve that invariant before this review.
  const uniqueMine = editSettingsDraft(mine, { type: 'preset-name', name: 'My new preset' });
  const result = reviewSettings(base, uniqueMine, settingsFromDraft(latest)).apply({});
  expect(result.draft.values.configuration?.presets.slice(-2).map((p) => p.id)).toEqual([
    'theirs',
    'mine',
  ]);
});

it('keeps credentials masked and does not combine a key with a changed endpoint', () => {
  const base = editSettingsDraft(baseDraft(), {
    type: 'connection',
    id: 'default',
    patch: { apiKey: 'old-secret' },
  });
  const mine = editSettingsDraft(base, {
    type: 'connection',
    id: 'default',
    patch: { apiKey: 'new-secret' },
  });
  const latest = editSettingsDraft(base, {
    type: 'connection',
    id: 'default',
    patch: { baseUrl: 'https://elsewhere.test/v1' },
  });
  const review = reviewSettings(base, mine, settingsFromDraft(latest)),
    change = review.changes[0]!;
  expect(review.changes).toHaveLength(1);
  expect(change.conflict).toBe(true);
  expect(JSON.stringify(review.changes)).not.toContain('old-secret');
  expect(JSON.stringify(review.changes)).not.toContain('new-secret');
  expect(review.apply({ [change.id]: 'mine' }).draft.values.profiles?.[0]?.config).toMatchObject({
    baseUrl: base.values.profiles![0]!.config.baseUrl,
    apiKey: 'new-secret',
  });
  expect(review.apply({ [change.id]: 'latest' }).draft.values.profiles?.[0]?.config).toMatchObject({
    baseUrl: 'https://elsewhere.test/v1',
    apiKey: '',
  });
});

it('reviews conflicting connection bindings as one edit and preserves unlisted legacy references', () => {
  const source = structuredClone(DEFAULT_CONFIGURATION);
  source.profiles = ['original', 'mine', 'latest'].map((id) => ({
    id,
    name: id,
    config: { ...source.openaiCompatible },
  }));
  source.activeProfileId = 'original';
  source.connectionProfiles = { 'openai-api': 'original', 'retired-route': 'original' };
  const base = createSettingsDraft(source);
  const mine = editSettingsDraft(base, {
    type: 'connection-profile',
    key: 'openai-api',
    profileId: 'mine',
  });
  const latest = {
    ...source,
    connectionProfiles: { 'openai-api': 'latest', 'retired-route': 'latest' },
  };
  const review = reviewSettings(base, mine, latest);
  expect(review.changes).toHaveLength(1);
  expect(review.changes[0]).toMatchObject({
    original: 'original',
    mine: 'mine',
    latest: 'latest',
    conflict: true,
  });
  const result = settingsForSave(review.apply({ [review.changes[0]!.id]: 'mine' }).draft);
  expect(result.connectionProfiles).toEqual({ 'openai-api': 'mine', 'retired-route': 'latest' });
  expect(
    result.connections.every((connection) => !Object.hasOwn(connection, 'localProfileId')),
  ).toBe(true);
  expect(result.configuration!.presets).toEqual(source.configuration!.presets);
});
