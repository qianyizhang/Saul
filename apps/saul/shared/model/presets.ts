import type {
  ActionCapability,
  SharedImageOptions,
  SharedSpeechOptions,
} from '../protocol/shared-presets-contract.mts';
export const presetLimit = 128;
export const connectionLimit = 32;
export const configurationNameLimit = 80;
export const speechPreviewLimit = 512;

export const DEFAULT_IMAGE_OPTIONS = {
  size: '1024x1024',
  quality: 'low',
  outputFormat: 'png',
} as const satisfies SharedImageOptions;
export const DEFAULT_VOICE = 'marin';

export type ProviderType = 'openai-compatible' | 'chatgpt-plan';

export interface ModelPreset {
  id: string;
  name: string;
  provider: ProviderType;
  model: string;
  profileId?: string;
  temperature?: number;
  effort?: string;
  fast?: boolean;
  connectionKey?: string;
  capability?: ActionCapability;
  imageOptions?: SharedImageOptions;
  speechOptions?: SharedSpeechOptions;
  shared?: boolean;
}

/** Library membership is independent of whether the shared revision has loaded. */
export function usesSharedLibrary(preset: ModelPreset): boolean {
  return preset.provider === 'chatgpt-plan' || preset.shared === true;
}

export interface Recipe {
  sharedTarget?: 'model' | 'agent';
  includeContext?: boolean;
  capability?: 'write' | 'draw';
  id: string;
  name: string;
  presetId: string;
  template: string;
  systemPrompt: string;
}
