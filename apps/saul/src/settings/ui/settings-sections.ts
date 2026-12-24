import type { ControlSymbol } from '../../../browser/control-symbols';

export const SETTINGS_SECTIONS = [
  { id: 'reading', symbol: 'actions' },
  { id: 'models', symbol: 'models' },
  { id: 'connections', symbol: 'connections' },
  { id: 'preferences', symbol: 'preferences' },
] as const satisfies readonly { id: string; symbol: ControlSymbol }[];

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];
