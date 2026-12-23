import { actionSection, type SharedAction } from '../model/action.ts';
import type { DbOperations, DbType } from './history-types.ts';
import type { HistoryRequestFor } from './history-protocol.mts';
import {
  validateHistoryRequest,
  validateHistoryResult,
  type HistoryRequest,
} from './history-protocol.mts';
import { validSetupFence, type SetupFence } from './connection-coordination.mts';
import { isRecord } from '../model/value.mts';
import {
  validScopedConfig,
  validateScopedConfigValue,
  type ScopedConfig,
  validateSharedPresets,
  validateConnections,
  type ConnectionDefinition,
  type SharedPreset,
  type SharedPresets,
} from './shared-presets-contract.mts';
export type PairingRequest = { code: string; confirmation: string };
export type StorageHelperRequest =
  | { action: 'pair-request'; accept?: string }
  | { action: 'history'; request: HistoryRequest }
  | { action: 'config-read'; section: 'settings' | 'calls' }
  | {
      action: 'config-save';
      section: 'settings' | 'calls';
      revision: number;
      value: Record<string, unknown>;
    }
  | { action: 'connection-settings-capabilities' }
  | { action: 'presets-read' }
  | {
      action: 'config-commit';
      section: 'settings';
      revision: number;
      value: Record<string, unknown>;
      presetRevision: number;
      actions?: SharedAction[];
      setupFence?: SetupFence;
      presets: SharedPreset[];
      connections?: ConnectionDefinition[];
    }
  | { action: 'presets-import'; presets: SharedPreset[] }
  | {
      action: 'presets-save';
      revision: number;
      presets: SharedPreset[];
      connections?: ConnectionDefinition[];
    };
export interface StorageResults {
  'pair-request': { invitation: PairingRequest | null };
  history: { value: unknown; revision?: number };
  'connection-settings-capabilities': { connectionSettings: 1 };
  'config-read': { config: ScopedConfig };
  'config-save': { config: ScopedConfig };
  'config-commit': { config: ScopedConfig; library: SharedPresets };
  'presets-read': { library: SharedPresets };
  'presets-import': { library: SharedPresets };
  'presets-save': { library: SharedPresets };
}
export type StorageResult<T extends StorageHelperRequest = StorageHelperRequest> = {
  type: 'result';
} & (T extends { action: 'history'; request: HistoryRequestFor<infer K extends DbType> }
  ? { value: DbOperations[K]['result'] | null; revision?: number }
  : StorageResults[T['action']]);
export type StorageEvent = StorageResult | { type: 'error'; message: string };

export const STORAGE_HOST = 'com.saul.chatgpt'; // Stable installed identity.
export const STORAGE_PORT = 'saul-chatgpt';
export function validateStorageHelperRequest(v: unknown): asserts v is StorageHelperRequest {
  if (!isRecord(v)) throw new Error('Invalid storage request');
  if (['accounts', 'login', 'logout', 'models', 'generate'].some((action) => action === v.action))
    throw new Error(
      'Standalone ChatGPT sign-in has retired. Connect to the signed Saul helper in Settings.',
    );
  const operations: Record<StorageHelperRequest['action'], string[]> = {
    'pair-request': ['accept'],
    history: ['request'],
    'config-read': ['section'],
    'config-save': ['section', 'revision', 'value'],
    'config-commit': [
      'section',
      'revision',
      'value',
      'presetRevision',
      'actions',
      'presets',
      'connections',
      'setupFence',
    ],
    'connection-settings-capabilities': [],
    'presets-read': [],
    'presets-import': ['presets'],
    'presets-save': ['revision', 'presets', 'connections'],
  };
  const keys =
    typeof v.action === 'string' && Object.hasOwn(operations, v.action)
      ? operations[v.action as StorageHelperRequest['action']]
      : undefined;
  if (!keys || Object.keys(v).some((k) => k !== 'action' && !keys.includes(k)))
    throw new Error('Unsupported storage operation');
  if (v.action === 'pair-request') {
    if (
      v.accept !== undefined &&
      (typeof v.accept !== 'string' || !v.accept.length || v.accept.length > 200)
    )
      throw Error('Invalid pairing request.');
    return;
  }
  if (v.action === 'history') {
    validateHistoryRequest(v.request);
    return;
  }
  if (v.action === 'config-commit') {
    if (
      v.section !== 'settings' ||
      !validScopedConfig(v) ||
      !Number.isSafeInteger(v.presetRevision) ||
      Number(v.presetRevision) < 0 ||
      (v.setupFence !== undefined && !validSetupFence(v.setupFence))
    )
      throw new Error('Invalid configuration transaction.');
    if (v.actions !== undefined) actionSection.parse({ version: 1, actions: v.actions });
    validateScopedConfigValue(v.value);
    validateSharedPresets(v.presets);
    if (v.connections !== undefined) validateConnections(v.connections);
    return;
  }
  if (v.action === 'config-read' || v.action === 'config-save') {
    if (v.section !== 'settings' && v.section !== 'calls')
      throw new Error('Invalid config section.');
    if (v.action === 'config-save') {
      if (!validScopedConfig(v)) throw new Error('Invalid config revision.');
      validateScopedConfigValue(v.value);
    }
    return;
  }
  if (v.action === 'presets-read') return;
  if (v.action === 'presets-import' || v.action === 'presets-save') {
    validateSharedPresets(v.presets);
    if (v.connections !== undefined) validateConnections(v.connections);
    if (
      v.action === 'presets-save' &&
      (!Number.isSafeInteger(v.revision) || Number(v.revision) < 0)
    )
      throw new Error('Invalid shared preset revision.');
    return;
  }
}
const record = isRecord;
export function validateStorageResult<T extends StorageHelperRequest>(
  request: T,
  value: unknown,
): asserts value is StorageResult<T> {
  if (request.action === 'history') validateHistoryResult(request.request, value);
  const validators: Record<
    StorageHelperRequest['action'],
    (v: Record<string, unknown>) => boolean
  > = {
    'pair-request': ({ invitation: v }) =>
      v === null ||
      (record(v) &&
        typeof v.code === 'string' &&
        v.code.startsWith('saul1.') &&
        v.code.length <= 200 &&
        typeof v.confirmation === 'string' &&
        /^[A-F0-9]{8}$/.test(v.confirmation)),
    history: (v) => Object.hasOwn(v, 'value'),
    'connection-settings-capabilities': (v) => v.connectionSettings === 1,
    'config-read': (v) => validScopedConfig(v.config),
    'config-save': (v) => validScopedConfig(v.config),
    'config-commit': (v) => validScopedConfig(v.config) && sharedLibrary(v),
    'presets-read': sharedLibrary,
    'presets-import': sharedLibrary,
    'presets-save': sharedLibrary,
  };
  if (
    !record(value) ||
    value.type !== 'result' ||
    !Object.hasOwn(validators, request.action) ||
    !validators[request.action](value)
  )
    throw new Error('Saul storage helper returned an invalid reply. Update the helper and retry.');
}

function sharedLibrary(value: Record<string, unknown>): boolean {
  if (
    !record(value.library) ||
    !Number.isSafeInteger(value.library.revision) ||
    Number(value.library.revision) < 0
  )
    return false;
  try {
    if (value.library.actions !== undefined)
      actionSection.parse({ version: 1, actions: value.library.actions });
    validateSharedPresets(value.library.presets);
    validateConnections(value.library.connections);
    return true;
  } catch {
    return false;
  }
}
