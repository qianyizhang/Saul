import type { ControlSymbol } from '../../../browser/control-symbols';

export const SETTINGS_SECTIONS = [
  { id: 'overview', symbol: 'overview' },
  { id: 'models', symbol: 'models' },
  { id: 'reading', symbol: 'actions' },
  { id: 'calls', symbol: 'calls' },
  { id: 'preferences', symbol: 'preferences' },
  { id: 'connections', symbol: 'connections' },
] as const satisfies readonly { id: string; symbol: ControlSymbol }[];

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];
