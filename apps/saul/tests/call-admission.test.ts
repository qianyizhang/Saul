import { sample } from './helpers/shared-action';
import { asRecipe } from '../shared/model/action.ts';
import { prepareRecipeRun } from '../src/reading/configuration';
import { expect, it, vi } from 'vitest';
import { createCallAdmission, retryCallCredential } from '../src/calls/admission';
import { DEFAULT_CONFIGURATION, type Configuration } from '../src/configuration/definition';
import { MISSING_CALL_BATCH, type DigestBatch } from '../shared/model/call-batch.ts';
function managed(): Configuration {
  return {
    ...structuredClone(DEFAULT_CONFIGURATION),
    sharedCredentials: 'saul' as const,
    chatgptPlan: { accountId: 'duplicate', model: 'other' },
    connections: [
      { key: 'gpt-plan', name: 'My plan', kind: 'chatgpt-plan' as const, accountId: 'bound' },
    ],
  };
}
it('validates the saved binding when retrying the original Summary route', async () => {
  const settings = managed();
  const saved: DigestBatch = {
    id: 'saved-summary',
    windowId: 1,
    windowTitle: 'Saved window',
    createdAt: 1,
    accountId: 'bound',
    credentialOwner: 'saul',
    connectionKey: 'gpt-plan',
    model: 'gpt-6-luna',
    effort: 'medium',
    prompt: 'Summarize',
    items: [],
  };
  const readSettings = vi.fn(async () => ({ state: 'ready' as const, settings, revision: '1' }));
  const retryCredential = () =>
    retryCallCredential(saved, async () => (await readSettings()).settings);
  await expect(retryCredential()).resolves.toBeUndefined();
  settings.connections = [];
  await expect(retryCredential()).rejects.toThrow('connection changed');

  // Never infer signed ownership from the current mode or a matching account label.
  delete saved.connectionKey;
  saved.credentialOwner = 'local';
  readSettings.mockClear();
  await expect(retryCredential()).rejects.toThrow('Select a new preset');
  delete saved.credentialOwner;
  await expect(retryCredential()).rejects.toThrow('Select a new preset');
  expect(readSettings).not.toHaveBeenCalled();
  // A signed original Summary can retry its exact old registration without finding a new binding.
  saved.credentialOwner = 'saul';
  await expect(retryCredential()).resolves.toBeUndefined();
  settings.sharedCredentials = 'disconnected';
  await expect(retryCredential()).rejects.toThrow('Integrations');
});

function admissionFixture(
  action?: typeof sample.action,
  library: import('../shared/model/custom-action.ts').ActionChoice[] = [],
) {
  const settings = managed();
  const preset = {
    ...settings.configuration!.presets[0]!,
    id: 'summary',
    name: 'Summary model',
    provider: 'chatgpt-plan' as const,
    connectionKey: 'gpt-plan',
    model: 'fixture',
    effort: 'low',
  };
  settings.configuration!.presets = [preset];
  if (action) {
    settings.configuration!.presets.push({
      ...preset,
      id: sample.action.target.presetId,
      name: 'Default',
    });
    settings.configuration!.recipes.push(asRecipe(action));
  }
  let builtinPresetId: string | undefined;
  let url = 'https://example.test/original';
  let revision = '1';
  const readSettings = vi.fn(async () => ({
    state: 'ready' as const,
    revision,
    settings: structuredClone(settings),
  }));
  const checkModel = vi.fn(async () => {});
  const start = vi.fn(async (batch: DigestBatch) => batch);
  const lookup = vi.fn(
    async (): Promise<import('../shared/model/call-batch.ts').DigestResolution> => ({
      comparisons: [],
    }),
  );
  const saveChoices = vi.fn(async (_source: unknown, choices: { builtinPresetId?: string }) => {
    builtinPresetId = choices.builtinPresetId;
  });
  const launch = createCallAdmission({
    readSettings,
    checkModel,
    start,
    lookup,
    saveChoices,
    readBatch: vi.fn(async () => {
      throw new Error(MISSING_CALL_BATCH);
    }),
    readChoices: async () => ({
      source: { kind: 'shared', revision: 1 },
      state: 'ready',
      choices: { builtinPresetId, sharedActionId: action?.id, library },
    }),
    readSources: async () => ({
      windowTitle: 'Research',
      windowId: 2,
      items: [{ index: 0, tabId: 4, title: 'Page', url, status: 'queued', raw: '' }],
    }),
  });
  return {
    launch,
    start,
    lookup,
    checkModel,
    readSettings,
    saveChoices,
    choose: () => {
      builtinPresetId = preset.id;
    },
    navigate: () => {
      url = 'https://example.test/new';
    },
    changeRoute: () => {
      revision = '2';
      settings.connections[0]!.accountId = 'different';
    },
  };
}
const intent = { id: 'attempt', tabIds: [4] };
it('saves a first choice before starting and freezes the exact bound account', async () => {
  const f = admissionFixture();
  const setup = await f.launch(intent);
  if (setup.kind !== 'setup') throw new Error('Expected a choice');
  expect(setup.reason).toBe('choose');
  expect(f.start).not.toHaveBeenCalled();
  f.saveChoices.mockRejectedValueOnce(new Error('Save unconfirmed'));
  const approved = { ...intent, review: { stamp: setup.stamp, presetId: 'summary' } };
  await expect(f.launch(approved)).rejects.toThrow('Save unconfirmed');
  expect(f.start).not.toHaveBeenCalled();
  expect(await f.launch(approved)).toMatchObject({
    kind: 'started',
    batch: { summaryInput: { plan: { accountId: 'bound' }, preset: { id: 'summary' } } },
  });
  expect(f.start).toHaveBeenCalledTimes(1);
});
it.each(['source', 'route'])(
  'asks again if the %s changes while validating the model',
  async (change) => {
    const f = admissionFixture();
    f.choose();
    f.checkModel.mockImplementationOnce(async () => {
      if (change === 'source') f.navigate();
      else f.changeRoute();
    });
    const changed = await f.launch(intent);
    if (changed.kind !== 'setup') throw new Error('Expected review');
    expect(changed).toMatchObject({
      reason: 'changed',
      routeLabel: expect.stringContaining('My plan'),
      reviewSources: [
        {
          title: 'Page',
          url: change === 'source' ? 'https://example.test/new' : 'https://example.test/original',
        },
      ],
    });
    expect(f.start).not.toHaveBeenCalled();
    const accepted = await f.launch({ ...intent, review: { stamp: changed.stamp } });
    expect(accepted).toMatchObject({
      kind: 'started',
      batch: {
        summaryInput: { plan: { accountId: change === 'route' ? 'different' : 'bound' } },
        items: [
          {
            url: change === 'source' ? 'https://example.test/new' : 'https://example.test/original',
          },
        ],
      },
    });
  },
);
it('reopens a saved batch with unreadable provider settings without checking the provider', async () => {
  const f = admissionFixture();
  f.readSettings.mockRejectedValue(new Error('Disconnected'));
  f.lookup.mockResolvedValue({ batch: { id: 'saved' } as DigestBatch, comparisons: [] });
  expect(await f.launch(intent)).toMatchObject({ kind: 'reused', batch: { id: 'saved' } });
  expect(f.checkModel).not.toHaveBeenCalled();
  expect(f.start).not.toHaveBeenCalled();
});

it('shares text only by default, honors context policy and freezes the actual model', async () => {
  const f = admissionFixture(sample.action);
  const { settings } = await f.readSettings();
  settings.responseLanguage = 'Chinese';
  const context = {
    selection: sample.text,
    pageTitle: 'Private',
    pageUrl: 'https://example.org',
    heading: 'Allowed',
  };
  const recipe = settings.configuration!.recipes.at(-1)!;
  const run = () => prepareRecipeRun(settings, context, recipe.id, false, 'summary').input;
  expect(run()).toMatchObject({
    systemPrompt: sample.action.instructions,
    userPrompt: sample.prompt,
    preset: { id: 'summary' },
    recipe: { presetId: sample.action.target.presetId },
    context: { pageTitle: '', pageUrl: '' },
  });
  settings.contextPolicy.includeContainingHeading = true;
  settings.contextPolicy.includePageMetadata = false;
  recipe.includeContext = true;
  expect(run().userPrompt).toBe('Section: Allowed\n' + sample.prompt);
  recipe.sharedTarget = 'agent';
  expect(run).toThrow('Agent execution is unavailable');
  const setup = await f.launch(intent);
  if (setup.kind !== 'setup') throw Error('Missing review');
  expect(setup.perRun).toBe(true);
  const started = await f.launch({
    ...intent,
    review: { stamp: setup.stamp, presetId: 'summary' },
  });
  expect(started).toMatchObject({
    kind: 'started',
    batch: { sharedAction: sample.action, summaryInput: { preset: { id: 'summary' } } },
  });
  expect(f.saveChoices).not.toHaveBeenCalled();
});
it('rejects agent targets before model validation or starting a Call', async () => {
  const f = admissionFixture({
    ...sample.action,
    target: { ...sample.action.target, kind: 'agent' },
  });
  await expect(f.launch(intent)).rejects.toThrow('Agent execution is unavailable');
  expect(f.start).not.toHaveBeenCalled();
  expect(f.checkModel).not.toHaveBeenCalled();
});

it('looks up a disconnected shared Action by ID and preserves the settings error on a miss', async () => {
  const f = admissionFixture(sample.action);
  f.readSettings.mockRejectedValue(new Error('Settings disconnected'));
  f.lookup.mockResolvedValueOnce({ batch: { id: 'saved' } as DigestBatch, comparisons: [] });
  await expect(f.launch(intent)).resolves.toMatchObject({ kind: 'reused', batch: { id: 'saved' } });
  expect(f.lookup).toHaveBeenCalledWith(
    intent.id,
    expect.objectContaining({ sharedAction: { id: sample.action.id } }),
  );
  await expect(f.launch(intent)).rejects.toThrow('Settings disconnected');
  await expect(f.launch({ ...intent, review: { stamp: 'old' } })).rejects.toThrow(
    'Settings disconnected',
  );
  expect(f.checkModel).not.toHaveBeenCalled();
  expect(f.start).not.toHaveBeenCalled();
});

it('reviews each page choice before running and leaves the saved selection untouched', async () => {
  const script = {
    presetId: 'summary',
    revision: {
      name: 'Outline',
      approved: true,
      revision: 'a'.repeat(64),
      source: 'saved source',
      description: '',
      contractVersion: 1 as const,
      language: 'javascript' as const,
      createdAt: 1,
    },
  };
  const f = admissionFixture(sample.action, [
    script,
    {
      ...script,
      revision: { ...script.revision, approved: false, name: 'Draft', revision: 'b'.repeat(64) },
    },
  ]);
  f.choose();
  const menu = async (pick: string) => {
    const result = await f.launch({ ...intent, pick });
    if (result.kind !== 'setup' || !result.picker) throw Error('Expected Action picker');
    return result;
  };
  const first = await menu('default');
  expect(first.picker?.key).toBe('shared:' + sample.action.id);
  expect(first.picker?.options.map((x) => x.kind)).toEqual(['builtin', 'shared', 'script']);
  expect(JSON.stringify(first)).not.toContain('saved source');
  const summary = await menu('summary');
  const key = first.picker!.options[2]!.key;
  const custom = await menu(key);
  expect((await menu('shared:missing')).picker?.blocked).toBe(true);
  await expect(
    f.launch({ ...intent, pick: key, review: { stamp: summary.stamp } }),
  ).resolves.toMatchObject({ kind: 'setup' });
  expect(f.start).not.toHaveBeenCalled();
  expect(f.lookup).not.toHaveBeenCalled();
  await expect(
    f.launch({ ...intent, pick: key, review: { stamp: custom.stamp } }),
  ).resolves.toMatchObject({ kind: 'started', batch: { action: script } });
  await expect(
    f.launch({
      ...intent,
      pick: 'summary',
      review: { stamp: summary.stamp, presetId: sample.action.target.presetId },
    }),
  ).resolves.toMatchObject({
    kind: 'started',
    batch: { summaryInput: { preset: { id: sample.action.target.presetId } } },
  });
  expect(f.saveChoices).not.toHaveBeenCalled();
});
