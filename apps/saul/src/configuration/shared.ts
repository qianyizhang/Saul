import { asRecipe, asSharedAction } from '../../shared/model/action.ts';
import type { SetupFence } from '../../shared/protocol/connection-coordination.mts';
import { validateScopedConfigValue } from '../../shared/protocol/shared-presets-contract.mts';
import { portableSettings, restoreSettings } from './scoped';
import {
  ConfigUnavailableError,
  scopedCall,
  sharedCall,
  commitSharedConfiguration,
} from '../native/config-transport';
import type { ModelPreset } from '../../shared/model/presets.ts';
import type { Configuration } from './definition';
import type {
  SharedPreset,
  SharedPresets,
} from '../../shared/protocol/shared-presets-contract.mts';
import { configurationFor } from './definition';
import { activeConnections, selectLocalProfile } from './connections';

// Stable migration IDs leave saved attempts untouched and keep recipe references together.
async function sharedID(id: string): Promise<string> {
  if (/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return id.toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`saul:${id}`));
  const h = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
async function withSharedIDs(settings: Configuration): Promise<Configuration> {
  const configuration = configurationFor(settings);
  const mapping = new Map<string, string>();
  for (const p of configuration.presets.filter((p) => p.provider === 'chatgpt-plan' || p.shared))
    mapping.set(p.id, await sharedID(p.id));
  return {
    ...settings,
    ...(settings.summaryPresetId && {
      summaryPresetId: mapping.get(settings.summaryPresetId) ?? settings.summaryPresetId,
    }),
    configuration: {
      ...configuration,
      presets: configuration.presets.map((p) => ({ ...p, id: mapping.get(p.id) ?? p.id })),
      recipes: configuration.recipes.map((r) => ({
        ...r,
        presetId: mapping.get(r.presetId) ?? r.presetId,
      })),
    },
  };
}
const portable = (p: ModelPreset): SharedPreset => ({
  id: p.id,
  name: p.name,
  model: p.model,
  effort: p.effort ?? '',
  fast: p.fast ?? false,
  ...(p.connectionKey ? { connectionKey: p.connectionKey } : {}),
  ...(p.capability ? { capability: p.capability } : {}),
  ...(p.imageOptions ? { imageOptions: p.imageOptions } : {}),
  ...(p.speechOptions ? { speechOptions: p.speechOptions } : {}),
});
const definitions = (settings: Configuration) =>
  configurationFor(settings)
    .presets.filter((p) => p.provider === 'chatgpt-plan' || p.shared)
    .map(portable);

function project(settings: Configuration, library: SharedPresets): Configuration {
  const configuration = configurationFor(settings);
  const connections = structuredClone(library.connections);
  const connectionProfiles = { ...settings.connectionProfiles };
  // Adopt only the previously selected official endpoint and preserve explicit (even unavailable) bindings.
  const official = connections.find((connection) => connection.key === 'openai-api');
  const adopted = official && selectLocalProfile(settings, official);
  if (adopted && !Object.hasOwn(connectionProfiles, 'openai-api'))
    connectionProfiles['openai-api'] = adopted;
  const byKey = new Map(
    activeConnections({ ...settings, connections, connectionProfiles }).map((connection) => [
      connection.key,
      connection,
    ]),
  );
  return {
    ...settings,
    connectionProfiles,
    sharedPresetRevision: library.revision,
    connections,
    configuration: {
      ...configuration,
      recipes: [
        ...configuration.recipes.filter((r) => !r.sharedTarget),
        ...(library.actions ?? []).map(asRecipe),
      ],
      presets: [
        ...configuration.presets.filter((p) => p.provider !== 'chatgpt-plan' && !p.shared),
        ...library.presets.map((p): ModelPreset => ({
          ...p,
          id: p.id.toLowerCase(),
          provider:
            !p.connectionKey || byKey.get(p.connectionKey)?.kind === 'chatgpt-plan'
              ? 'chatgpt-plan'
              : 'openai-compatible',
          ...(p.connectionKey
            ? {
                shared: true,
                profileId:
                  byKey.get(p.connectionKey)?.kind === 'chatgpt-plan'
                    ? undefined
                    : (byKey.get(p.connectionKey)?.localProfileId ?? p.connectionKey),
              }
            : {}),
        })),
      ],
    },
  };
}
export const sharedPresets = {
  async load(source: Configuration, inspectOnly = false): Promise<Configuration> {
    let settings = source;
    const old = definitions(source);
    let library: SharedPresets;
    try {
      library = await sharedCall({ action: 'presets-read' });
    } catch (error) {
      // An API-only installation with no shared presets needs no native helper.
      if (
        !(error instanceof ConfigUnavailableError) ||
        old.length ||
        source.scopedConfigRevision !== undefined
      )
        throw error;
      const local = { ...source };
      delete local.sharedPresetRevision;
      return local;
    }
    if (source.sharedPresetRevision === undefined && old.length) {
      if (inspectOnly) throw Error('Open Saul Settings to finish setup.');
      settings = await withSharedIDs(source);
      library = await sharedCall({ action: 'presets-import', presets: definitions(settings) });
    }
    const projected = project(settings, library);
    const config = await scopedCall({ action: 'config-read', section: 'settings' });
    if (!config.value) {
      if (inspectOnly) return projected;
      const saved = await scopedCall({
        action: 'config-save',
        section: 'settings',
        revision: config.revision,
        value: portableSettings(projected),
      });
      return { ...projected, scopedConfigRevision: saved.revision };
    }
    return restoreSettings(projected, config);
  },
  async save(source: Configuration, setupFence?: SetupFence): Promise<Configuration> {
    const settings = await withSharedIDs(source);
    const presets = definitions(settings);
    if (settings.sharedPresetRevision === undefined) {
      if (!presets.length && !setupFence) return settings;
      throw new Error(
        'Reload saved settings to load shared presets before saving ChatGPT choices.',
      );
    }
    if (settings.scopedConfigRevision === undefined)
      throw new Error('Reload settings before saving unified config.');
    validateScopedConfigValue(portableSettings(settings));
    const request = {
      action: 'config-commit',
      section: 'settings',
      revision: settings.scopedConfigRevision,
      presetRevision: settings.sharedPresetRevision,
      actions: configurationFor(settings)
        .recipes.filter((r) => r.sharedTarget)
        .map(asSharedAction),
      presets,
      connections: settings.connections,
      value: portableSettings(settings),
      ...(setupFence && { setupFence }),
    } as const;
    const result = await commitSharedConfiguration(request);
    const projected = project(settings, result.library);
    return { ...projected, scopedConfigRevision: result.config.revision };
  },
};
