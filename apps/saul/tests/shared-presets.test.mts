import { sample } from './helpers/shared-action';
import { storagePort } from './helpers/storage-port';
import { it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SharedPresetsStore } from '../native/storage/shared-presets.mts';
import { sharedPresets } from '../src/configuration/shared';
import { validateStorageResult } from '../shared/protocol/storage-protocol.mts';
import { createConfigurationStore, SETTINGS_STORAGE_KEY } from '../src/configuration/store';
import { DEFAULT_CONFIGURATION } from '../src/configuration/definition';

it('rejects incomplete old helper replies instead of synthesizing connections', () => {
  const request = { action: 'presets-read' } as const;
  expect(() =>
    validateStorageResult(request, { type: 'result', library: { revision: 2, presets: [] } }),
  ).toThrow('invalid reply');
  expect(() =>
    validateStorageResult(request, {
      type: 'result',
      library: { revision: 2, presets: [], connections: [] },
    }),
  ).not.toThrow();
});

it('blocks deleting a connection used by shared or browser-local presets', () => {
  const directory = mkdtempSync(join(tmpdir(), 'saul-connection-delete-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    const original = store.read();
    const preset = {
      id: '559977a6-69e5-4014-a562-29b72522780f',
      name: 'Plan',
      model: 'fixture',
      effort: '',
      fast: false,
    };
    const shared = store.save(original.revision, [preset]);
    const onlyAPI = shared.connections.filter((connection) => connection.key !== 'gpt-plan');
    expect(() => store.save(shared.revision, [preset], onlyAPI)).toThrow('Move the presets');
    expect(store.read()).toEqual(shared);

    const onlyPlan = shared.connections.filter((connection) => connection.key !== 'openai-api');
    const local = store.saveScope('settings', 0, {
      configuration: { presets: [{ connectionKey: 'openai-api' }] },
    });
    expect(() => store.save(shared.revision, [preset], onlyPlan)).toThrow('browser-local presets');
    expect(store.read()).toEqual(shared);
    expect(
      store.commit(
        'settings',
        local.revision,
        { configuration: { presets: [] } },
        shared.revision,
        [preset],
        onlyPlan,
      ).library.connections,
    ).toEqual(onlyPlan);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('guards shared preset removal across both action scopes and checks a staged rebind atomically', () => {
  const directory = mkdtempSync(join(tmpdir(), 'saul-preset-delete-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    const current = {
      id: '559977a6-69e5-4014-a562-29b72522780f',
      name: 'Current',
      model: 'test',
      effort: '',
      fast: false,
    };
    const replacement = { ...current, id: '8391979c-da75-41d6-8806-792a10e0b92f', name: 'mid' };
    writeFileSync(
      store.path,
      JSON.stringify({
        apps: {
          ez: {
            configuration: {
              revision: 1,
              value: {
                recipes: [{ name: 'Define', presetID: current.id.toUpperCase() }],
              },
            },
          },
        },
      }),
    );
    const library = store.save(0, [current, replacement]);
    const original = { configuration: { recipes: [{ name: 'Lookup', presetId: current.id }] } };
    const rebound = { configuration: { recipes: [{ name: 'Lookup', presetId: replacement.id }] } };
    const scope = store.saveScope('settings', 0, original);
    expect(() => store.save(library.revision, [replacement])).toThrow('Lookup (Saul), Define (EZ)');
    const before = readFileSync(store.path, 'utf8');
    expect(() =>
      store.commit('settings', scope.revision, rebound, library.revision, [replacement]),
    ).toThrow('Define (EZ)');
    expect(readFileSync(store.path, 'utf8')).toBe(before);

    const document = JSON.parse(before);
    document.apps.ez.configuration.value.recipes[0].presetID = replacement.id.toUpperCase();
    writeFileSync(store.path, JSON.stringify(document));
    const committed = store.commit('settings', scope.revision, rebound, library.revision, [
      replacement,
    ]);
    expect(committed.config.value).toEqual(rebound);
    expect(committed.library.presets.map((preset) => preset.id)).toEqual([replacement.id]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('shares edits, migrates once, keeps accounts outside presets, and refuses a stale settings save', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saul-shared-presets-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    writeFileSync(store.path, JSON.stringify({ appearance: { theme: 'dark' } }));
    vi.stubGlobal('chrome', {
      runtime: {
        connectNative: storagePort(
          async (
            _host: string,
            {
              id,
              request,
            }: {
              id: string;
              request: {
                action: string;
                section: string;
                value: Record<string, unknown>;
                revision: number;
                presetRevision: number;
                presets: Parameters<typeof store.import>[0];
                connections?: Parameters<typeof store.save>[2];
              };
            },
          ) => ({
            id,
            event: {
              type: 'result',
              ...(request.action === 'config-commit'
                ? store.commit(
                    request.section,
                    request.revision,
                    request.value,
                    request.presetRevision,
                    request.presets,
                    request.connections,
                  )
                : request.action.startsWith('config-')
                  ? {
                      config:
                        request.action === 'config-read'
                          ? store.readScope(request.section)
                          : store.saveScope(request.section, request.revision, request.value),
                    }
                  : {
                      library:
                        request.action === 'presets-read'
                          ? store.read()
                          : request.action === 'presets-import'
                            ? store.import(request.presets)
                            : store.save(request.revision, request.presets, request.connections),
                    }),
            },
          }),
        ),
      },
    });
    const source = structuredClone(DEFAULT_CONFIGURATION);
    source.configuration!.presets[0] = {
      id: 'preset-current',
      name: 'Current',
      provider: 'chatgpt-plan',
      model: 'fixture',
      effort: 'low',
      fast: true,
    };
    source.activeProvider = 'chatgpt-plan';
    source.chatgptPlan = {
      accountId: 'local-account',
      model: 'fixture',
      effort: 'low',
      fast: true,
    };
    let stored = source;
    const owner = createConfigurationStore(
      {
        read: async () => structuredClone(stored),
        write: async (values) => {
          stored = structuredClone(values[SETTINGS_STORAGE_KEY]) as typeof source;
        },
      },
      sharedPresets,
    );
    const beforeInspection = readFileSync(store.path);
    await expect(owner({ action: 'read' }, true)).rejects.toThrow(/finish setup/);
    expect(readFileSync(store.path)).toEqual(beforeInspection);
    expect(stored.sharedPresetRevision).toBeUndefined();
    const first = await owner({ action: 'read' });
    if (first.state !== 'ready') throw new Error('Settings unavailable');
    const migrated = first.settings.configuration!.presets.find(
      (p) => p.provider === 'chatgpt-plan',
    )!;
    expect(migrated.id).not.toBe('preset-current');
    expect(first.settings.configuration!.recipes[0]!.presetId).toBe(migrated.id);
    expect(store.read().presets[0]).not.toHaveProperty('accountId');
    // Upgrades from the earlier shared-preset migration also persist scope adoption.
    delete stored.scopedConfigRevision;
    expect((await owner({ action: 'read' }, true)).state).toBe('ready');
    expect(stored.scopedConfigRevision).toBeUndefined();
    await owner({ action: 'read' });
    expect(stored.scopedConfigRevision).toBeGreaterThan(0);
    const scopedDraft = await sharedPresets.load(stored);
    const modelsBeforeConflict = store.read();
    const scope = store.readScope('settings');
    store.saveScope('settings', scope.revision, { ...scope.value, responseLanguage: 'French' });
    await expect(sharedPresets.save(scopedDraft)).rejects.toThrow();
    expect(store.read()).toEqual(modelsBeforeConflict);
    const otherApp = store.read();
    otherApp.presets[0]!.name = 'Changed in EZ';
    otherApp.presets[0]!.fast = false;
    const draw = {
      id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
      name: 'Illustration',
      model: 'gpt-image-2.5-flare',
      effort: '',
      fast: false,
      connectionKey: 'openai-api',
      capability: 'draw' as const,
      imageOptions: { size: '1536x1024', quality: 'medium' },
    };
    otherApp.presets.push(draw);
    store.save(otherApp.revision, otherApp.presets);
    expect(
      (await owner({ action: 'commit', baseline: first.revision, settings: first.settings })).state,
    ).toBe('conflict');
    const second = await owner({ action: 'read' });
    if (second.state !== 'ready') throw new Error('Settings unavailable');
    expect(second.settings.configuration!.presets.find((p) => p.id === migrated.id)).toMatchObject({
      name: 'Changed in EZ',
      fast: false,
    });
    second.settings.configuration!.presets.find((p) => p.id === migrated.id)!.effort = 'high';
    second.settings.summaryConnectionKey = 'gpt-plan';
    expect(
      (await owner({ action: 'commit', baseline: second.revision, settings: second.settings }))
        .state,
    ).toBe('ready');
    expect(store.read().presets[0]!.effort).toBe('high');
    expect(
      new SharedPresetsStore(store.path).readScope('settings').value?.summaryConnectionKey,
    ).toBeUndefined();
    expect((await sharedPresets.load(stored)).summaryConnectionKey).toBeUndefined();
    expect(store.read().presets.find((p) => p.id === draw.id)).toEqual(draw);
    expect(JSON.parse(readFileSync(store.path, 'utf8')).appearance).toEqual({ theme: 'dark' });
    // An older writer can leave missing references. Loading keeps those actions repairable.
    const external = JSON.parse(readFileSync(store.path, 'utf8'));
    external.modelPresets.presets = [];
    external.modelPresets.revision++;
    writeFileSync(store.path, JSON.stringify(external));
    expect(
      (await sharedPresets.load(stored)).configuration!.presets.filter(
        (p) => p.shared || p.provider === 'chatgpt-plan',
      ),
    ).toEqual([]);
    stored = structuredClone(source);
    Object.assign(stored.configuration!, { schemaVersion: 999 });
    const invalid = await owner({ action: 'read' });
    if (invalid.state !== 'invalid') throw new Error('Invalid settings were accepted');
    const reset = await owner({ action: 'reset', baseline: invalid.revision });
    if (reset.state !== 'ready') throw new Error('Reset failed');
    reset.settings.activeProvider = 'openai-compatible';
    expect(
      (await owner({ action: 'commit', baseline: reset.revision, settings: reset.settings })).state,
    ).toBe('ready');
    vi.stubGlobal('chrome', {
      runtime: {
        connectNative: vi.fn(() => {
          throw new Error('Helper unavailable');
        }),
      },
    });
    const localOnly = await sharedPresets.load({
      ...DEFAULT_CONFIGURATION,
      sharedPresetRevision: 7,
    });
    expect(localOnly.sharedPresetRevision).toBeUndefined();
    await expect(sharedPresets.save(localOnly)).resolves.toEqual(DEFAULT_CONFIGURATION);
  } finally {
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('preserves typed image definitions and rejects malformed image options', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saul-typed-presets-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    const image = {
      id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
      name: 'Illustration',
      model: 'gpt-image-2.5-flare',
      effort: '',
      fast: false,
      connectionKey: 'openai-api',
      capability: 'draw' as const,
      imageOptions: { size: '1536x1024', quality: 'medium' },
    };
    store.save(0, [image]);
    const library = store.read();
    library.presets.push({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Writing',
      model: 'fixture',
      effort: 'low',
      fast: false,
      connectionKey: 'gpt-plan',
      capability: 'write',
    });
    store.save(library.revision, library.presets);
    expect(store.read().presets[0]).toEqual(image);
    const bad = { ...image, imageOptions: { size: '../../escape', quality: 'low' } };
    expect(() => store.save(store.read().revision, [bad])).toThrow();
    expect(store.read().presets[0]).toEqual(image);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('uses the shared provider fixture, preserves definitions on preset-only saves, and rejects invalid changes', async () => {
  const { validateConnections } = await import('../shared/protocol/shared-presets-contract.mts');
  const { validateStorageHelperRequest } = await import('../shared/protocol/storage-protocol.mts');
  const fixture = JSON.parse(
    readFileSync(new URL('../../../contracts/fixtures/connections.json', import.meta.url), 'utf8'),
  );
  const directory = mkdtempSync(join(tmpdir(), 'saul-shared-connections-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    writeFileSync(
      store.path,
      JSON.stringify({
        modelPresets: { revision: 0, presets: [], future: 'retained' },
        apps: {
          ez: { configuration: { revision: 1, value: { connections: fixture.connections } } },
        },
      }),
    );
    // Native-scoped names migrate into the common owner rather than being replaced with defaults.
    expect(store.read().connections).toEqual(fixture.connections);
    const first = store.save(0, []);
    expect(first.connections).toEqual(fixture.connections);
    const renamed = structuredClone(first.connections!);
    renamed[1]!.name = 'Renamed in Saul';
    const saved = store.save(first.revision, [], renamed);
    expect(store.read().connections?.[1]).toEqual({
      ...fixture.connections[1],
      name: 'Renamed in Saul',
    });
    expect(JSON.parse(readFileSync(store.path, 'utf8')).modelPresets.future).toBe('retained');
    const bytes = readFileSync(store.path, 'utf8');
    expect(() => store.save(first.revision, [], fixture.connections)).toThrow('changed');
    for (const connections of fixture.invalid) {
      expect(() => validateConnections(connections)).toThrow();
      expect(() =>
        validateStorageHelperRequest({
          action: 'presets-save',
          revision: saved.revision,
          presets: [],
          connections,
        }),
      ).toThrow();
      expect(() => store.save(saved.revision, [], connections)).toThrow();
      expect(readFileSync(store.path, 'utf8')).toBe(bytes);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('rejects malformed image options without coercion in shared and app-scoped presets', async () => {
  const { validateSharedPresets } = await import('../shared/protocol/shared-presets-contract.mts');
  const { normalizeConfiguration } = await import('../src/configuration/definition');
  const fixture = JSON.parse(
    readFileSync(
      new URL('../../../contracts/fixtures/image-options.json', import.meta.url),
      'utf8',
    ),
  );
  const preset = {
    id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
    name: 'Illustration',
    model: 'gpt-image-2.5-flare',
    effort: '',
    fast: false,
    connectionKey: 'openai-api',
    capability: 'draw',
  };
  for (const imageOptions of fixture.valid) {
    expect(() => validateSharedPresets([{ ...preset, imageOptions }])).not.toThrow();
  }
  for (const imageOptions of fixture.invalid) {
    expect(() => validateSharedPresets([{ ...preset, imageOptions }])).toThrow();
    const source = structuredClone(DEFAULT_CONFIGURATION);
    source.configuration!.presets[0] = { ...source.configuration!.presets[0]!, imageOptions };
    expect(() => normalizeConfiguration(source.configuration, source)).toThrow(
      'image preset options',
    );
  }
});

it('round trips Speak presets and rejects malformed speech options without changing saved bytes', async () => {
  const { validateSharedPresets } = await import('../shared/protocol/shared-presets-contract.mts');
  const { normalizeConfiguration } = await import('../src/configuration/definition');
  const fixture = JSON.parse(
    readFileSync(
      new URL('../../../contracts/fixtures/speech-options.json', import.meta.url),
      'utf8',
    ),
  );
  const directory = mkdtempSync(join(tmpdir(), 'saul-shared-speech-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    const preset = {
      id: 'c14b29f3-3ec2-4efc-8bed-e05531aef2cb',
      name: 'Speak',
      connectionKey: 'openai-api',
      capability: 'speak' as const,
      model: 'gpt-realtime-2.1-mini',
      effort: '',
      fast: false,
    };
    for (const speechOptions of fixture.valid) {
      const value = { ...preset, speechOptions };
      const saved = store.save(store.read().revision, [value]);
      expect(store.read().presets[0]).toEqual(value);
      expect(saved.presets[0]).toEqual(value);
    }
    const bytes = readFileSync(store.path, 'utf8');
    for (const speechOptions of fixture.invalid) {
      expect(() => validateSharedPresets([{ ...preset, speechOptions }])).toThrow();
      expect(() => store.save(store.read().revision, [{ ...preset, speechOptions }])).toThrow();
      expect(readFileSync(store.path, 'utf8')).toBe(bytes);
      const source = structuredClone(DEFAULT_CONFIGURATION);
      source.configuration!.presets[0] = { ...source.configuration!.presets[0]!, speechOptions };
      expect(() => normalizeConfiguration(source.configuration, source)).toThrow(
        'speech preset options',
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('commits shared Actions with the preset revision and protects both shared and Call references', () => {
  const directory = mkdtempSync(join(tmpdir(), 'saul-actions-'));
  try {
    const store = new SharedPresetsStore(join(directory, 'settings.json'));
    const preset = {
      id: sample.action.target.presetId,
      name: 'Write',
      model: 'test',
      effort: '',
      fast: false,
    };
    const save = (revision: number, actions: (typeof sample.action)[]) =>
      store.commit('settings', revision, {}, revision, [preset], undefined, undefined, actions);
    save(0, [sample.action]);
    expect(store.read().actions).toEqual([sample.action]);
    expect(() => save(0, [])).toThrow();
    expect(() => store.save(1, [])).toThrow(/Shared/);
    save(1, []);
    store.saveScope('calls', 0, { builtinPresetId: preset.id });
    expect(() => store.save(2, [])).toThrow(/Calls/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
