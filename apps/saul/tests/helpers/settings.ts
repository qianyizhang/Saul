import { DEFAULT_CONFIGURATION, type Configuration } from '../../src/configuration/definition';

export function savedChoices(): Configuration {
  const settings = structuredClone(DEFAULT_CONFIGURATION);
  settings.activeProfileId = 'default';
  settings.openaiCompatible.model = 'saved-api-model';
  settings.profiles = [
    { id: 'default', name: 'Default', config: { ...settings.openaiCompatible } },
    {
      id: 'other',
      name: 'Other',
      config: {
        ...settings.openaiCompatible,
        baseUrl: 'https://other.example.test/v1',
        apiKey: 'fixture-key',
      },
    },
  ];
  settings.chatgptPlan = { accountId: 'local-A', model: 'saved-plan-model' };
  settings.connections.push({
    key: 'plan-b',
    name: 'Plan B',
    kind: 'chatgpt-plan',
    accountId: 'bound-B',
  });
  settings.configuration!.presets.push(
    {
      id: 'other',
      name: 'Other',
      provider: 'openai-compatible',
      profileId: 'other',
      model: 'other-model',
      temperature: 0.8,
    },
    {
      id: 'plan-b',
      name: 'Plan B',
      provider: 'chatgpt-plan',
      connectionKey: 'plan-b',
      model: 'plan-model',
      effort: 'high',
      fast: true,
    },
    {
      id: 'speech',
      name: 'Speech',
      provider: 'openai-compatible',
      connectionKey: 'openai-api',
      capability: 'speak',
      model: 'speech-model',
      speechOptions: { voice: 'cedar' },
    },
  );
  return settings;
}
