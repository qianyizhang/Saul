import type { ScopedConfig } from '../../shared/protocol/shared-presets-contract.mts';
import type { Configuration } from './definition';
import { localProfile } from './connections';
import { decodeConfiguration } from './codec';

// Connection secrets and the selected local account never enter the JSON file.
export function portableSettings(settings: Configuration): Record<string, unknown> {
  const value: Omit<Configuration, 'connections'> & { connections?: Configuration['connections'] } =
    structuredClone(settings);
  delete value.chatgptPlan;
  delete value.sharedCredentials;
  delete value.sharedPresetRevision;
  delete value.connections;
  delete value.scopedConfigRevision;
  value.openaiCompatible.apiKey = '';
  delete value.openaiCompatible.credentialOwner;
  for (const profile of value.profiles || []) {
    profile.config.apiKey = '';
    delete profile.config.credentialOwner;
  }
  if (value.configuration) {
    const config = value.configuration;
    const selected = config.recipes.find((r) => r.id === config.selectedRecipeId);
    config.recipes = config.recipes.filter((r) => !r.sharedTarget);
    if (selected?.sharedTarget || config.selectedRecipeId.startsWith('missing:')) {
      Object.assign(config, { sharedDefaultId: config.selectedRecipeId.replace(/^missing:/, '') });
      config.selectedRecipeId = config.recipes[0]!.id;
    }
  }
  if (value.configuration)
    value.configuration.presets = value.configuration.presets.filter(
      (p) => p.provider !== 'chatgpt-plan' && !p.shared,
    );
  return value as unknown as Record<string, unknown>;
}
export function restoreSettings(local: Configuration, config: ScopedConfig): Configuration {
  if (!config.value) return { ...local, scopedConfigRevision: config.revision };
  const value = decodeConfiguration({
    ...config.value,
    sharedPresetRevision: local.sharedPresetRevision,
    connections: local.connections,
    connectionProfiles: config.value.connectionProfiles ?? local.connectionProfiles,
  });
  const restoreCredential = (config: Configuration['openaiCompatible'], id: string) => {
    const current = localProfile(local, id)?.config;
    // A missing binding or changed endpoint never borrows another credential.
    config.apiKey = current?.baseUrl === config.baseUrl ? current.apiKey : '';
    config.credentialOwner =
      current?.baseUrl === config.baseUrl ? current.credentialOwner : undefined;
  };
  restoreCredential(value.openaiCompatible, value.activeProfileId || 'default');
  for (const profile of value.profiles ?? []) restoreCredential(profile.config, profile.id);
  value.chatgptPlan = local.chatgptPlan;
  value.sharedCredentials = local.sharedCredentials;
  value.configuration!.presets.push(
    ...(local.configuration?.presets || []).filter(
      (p) => p.provider === 'chatgpt-plan' || p.shared,
    ),
  );
  const configValue = config.value.configuration as { sharedDefaultId?: unknown } | undefined;
  const sharedId = configValue?.sharedDefaultId;
  const shared = local.configuration?.recipes.filter((r) => r.sharedTarget) ?? [];
  value.configuration!.recipes.push(...shared);
  if (typeof sharedId === 'string')
    value.configuration!.selectedRecipeId = shared.some((r) => r.id === sharedId)
      ? sharedId
      : 'missing:' + sharedId;
  return { ...value, scopedConfigRevision: config.revision };
}
