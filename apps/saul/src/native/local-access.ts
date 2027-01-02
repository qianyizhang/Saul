import { accessLevel, type AccessLevel } from '../../shared/protocol/local-access.mts';

export const localAccessKeys = {
  enabled: 'saul_local_tools_enabled',
  organize: 'saul_local_tools_organize',
  traces: 'saul_local_tools_trace_read',
  history: 'saul_local_tools_history_read',
  pages: 'saul_local_tools_pages',
  annotations: 'saul_local_tools_annotations',
} as const;

const accessKeys = Object.values(localAccessKeys);

export function isLocalAccessChange(changes: object) {
  return accessKeys.some((key) => Object.hasOwn(changes, key));
}

export interface LocalAccessPreferences {
  enabled: boolean;
  organize: boolean;
  traces: boolean;
  history: boolean;
  pages: AccessLevel;
  annotations: AccessLevel;
}

function level(value: unknown): AccessLevel {
  return accessLevel.safeParse(value).data ?? 'off';
}

export async function readLocalAccess(): Promise<LocalAccessPreferences> {
  const saved = await chrome.storage.local.get(accessKeys);
  return {
    traces: saved[localAccessKeys.traces] === true,
    history: saved[localAccessKeys.history] === true,
    enabled: saved[localAccessKeys.enabled] === true,
    organize: saved[localAccessKeys.organize] === true,
    pages: level(saved[localAccessKeys.pages]),
    annotations: level(saved[localAccessKeys.annotations]),
  };
}
