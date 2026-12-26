import { SerialQueue } from '../async';
import type { SetupFence } from '../../shared/protocol/connection-coordination.mts';
import { revisionOf } from '../../shared/model/revision.ts';
import type { Configuration } from './definition';
import { validateSettingsRequest, type SettingsState } from '../settings/contract';
import { InvalidStoredSettingsError, decodeConfiguration, settingsFromStored } from './codec';
import { DEFAULT_CONFIGURATION } from './definition';
import { validateSettingsConnections } from './resolver';

export const SETTINGS_STORAGE_KEY = 'saul_user_settings';
const RECOVERY_BACKUP_KEY = 'saul_user_settings_recovery_backup';

interface SharedConfigurationAccess {
  load(settings: Configuration, inspectOnly?: boolean): Promise<Configuration>;
  save(settings: Configuration, fence?: SetupFence): Promise<Configuration>;
}
export interface CredentialAccess {
  prepare(settings: Configuration, current: Configuration): Promise<Configuration>;
}

export interface ConfigurationStorage {
  /** Return a detached raw record, or undefined for a new installation. */
  read(): Promise<unknown>;
  /** Apply all keys together, including the invalid-record backup during reset. */
  write(values: Record<string, unknown>): Promise<void>;
}

/** One background instance serializes editor reads, commits and recovery.
 * Rejected operations do not poison the lane. Shared and credential effects are
 * not replayed after an uncertain write; callers must read a fresh revision.
 */
export function createConfigurationStore(
  storage: ConfigurationStorage,
  shared?: SharedConfigurationAccess,
  credentials?: CredentialAccess,
): (request: unknown, inspectOnly?: boolean) => Promise<SettingsState> {
  const queue = new SerialQueue();
  function conflict(): SettingsState {
    return {
      state: 'conflict',
      error:
        'Settings changed in another surface. Your draft is still here. Review latest settings to keep your edits, or discard your settings draft.',
    };
  }
  function revisionFor(stored: unknown, settings?: Configuration) {
    return revisionOf(
      shared
        ? {
            stored,
            sharedRevision: settings?.sharedPresetRevision,
            scopedRevision: settings?.scopedConfigRevision,
          }
        : stored,
    );
  }
  async function saved(settings: Configuration) {
    return { state: 'ready', settings, revision: await revisionFor(settings, settings) } as const;
  }

  async function reset(stored: unknown) {
    let settings = structuredClone(DEFAULT_CONFIGURATION);
    if (
      stored &&
      typeof stored === 'object' &&
      'sharedCredentials' in stored &&
      ['saul', 'disconnected'].includes(String(stored.sharedCredentials))
    )
      settings.sharedCredentials = 'disconnected';
    if (shared) settings = await shared.load(settings);
    try {
      await storage.write({
        [RECOVERY_BACKUP_KEY]: stored,
        [SETTINGS_STORAGE_KEY]: settings,
      });
    } catch (cause) {
      throw new Error('Could not back up and reset saved settings. Try again.', { cause });
    }
    return { ...(await saved(settings)), reset: true };
  }

  return (value, inspectOnly = false) => {
    // Freeze direct callers too; Chrome messages already arrive as copies.
    const request: unknown = structuredClone(value);
    return queue.run(async (): Promise<SettingsState> => {
      validateSettingsRequest(request);
      const stored = await storage.read();
      let local: Configuration;
      try {
        local = settingsFromStored(stored);
      } catch (error) {
        if (!(error instanceof InvalidStoredSettingsError)) throw error;
        const revision = await revisionFor(stored);
        if (request.action !== 'read' && request.baseline !== revision) return conflict();
        if (request.action === 'read') return { state: 'invalid', revision, error: error.message };
        if (request.action === 'commit') throw error;
        return reset(stored);
      }
      const loaded = shared ? await shared.load(local, inspectOnly) : local;
      // Initial adoption persists remapped IDs and revisions only on a normal read.
      if (
        !inspectOnly &&
        request.action === 'read' &&
        shared &&
        ((loaded.sharedPresetRevision !== undefined && local.sharedPresetRevision === undefined) ||
          (loaded.scopedConfigRevision !== undefined && local.scopedConfigRevision === undefined))
      ) {
        await storage.write({ [SETTINGS_STORAGE_KEY]: loaded });
        return saved(loaded);
      }
      const revision = await revisionFor(stored, loaded);
      if (request.action !== 'read' && request.baseline !== revision) return conflict();

      if (request.action !== 'commit')
        return {
          state: 'ready',
          revision,
          settings: loaded,
          ...(request.action === 'reset' ? { reset: false } : {}),
        };
      // Normalize and validate in the write owner, not only in the form.
      // The revision token names the loaded state. A draft cannot pick a
      // different shared revision or bypass the shared commit by omitting it.
      let settings = decodeConfiguration(
        Object.assign({}, request.settings, {
          sharedPresetRevision: loaded.sharedPresetRevision,
          scopedConfigRevision: loaded.scopedConfigRevision,
        }),
      );
      validateSettingsConnections(settings);
      if (credentials) settings = await credentials.prepare(settings, loaded);
      if (shared) settings = await shared.save(settings, request.setupFence);
      else if (request.setupFence) throw new Error('Shared configuration is unavailable.');
      try {
        await storage.write({ [SETTINGS_STORAGE_KEY]: settings });
      } catch (cause) {
        if (!shared) throw cause;
        throw new Error(
          'Settings could not be saved locally. Shared configuration may already be saved; reload saved settings before saving again.',
          { cause },
        );
      }
      return saved(settings);
    });
  };
}
