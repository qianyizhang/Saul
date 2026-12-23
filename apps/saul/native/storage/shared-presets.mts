import { actionSection, type SharedAction } from '../../shared/model/action.ts';
import { withConnectionSettingsWrite } from './connection-coordination.ts';
import type { SetupFence } from '../../shared/protocol/connection-coordination.mts';
import { upgradeConnectionDocument } from './connection-migration.mts';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
  lstatSync,
  chmodSync,
  openSync,
  fsyncSync,
  closeSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isRecord, errorCode } from '../../shared/model/value.mts';
import {
  validScopedConfig,
  validateScopedConfigValue,
  validateSharedPresets,
  validateConnections,
  validateConnectionChanges,
  DEFAULT_CONNECTIONS,
  type ConnectionDefinition,
  type SharedPreset,
  type SharedPresets,
} from '../../shared/protocol/shared-presets-contract.mts';

export const sharedPresetsPath = () =>
  join(homedir(), 'Library/Application Support/Little Clarity/settings.json');

export class SharedPresetsStore {
  readonly path: string;
  constructor(path = sharedPresetsPath()) {
    this.path = path;
  }
  private update<T>(change: (document: Record<string, unknown>) => T, fence?: SetupFence): T {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const lockPath = `${this.path}.lock.sqlite3`;
    for (const path of [this.path, lockPath]) {
      try {
        if (!lstatSync(path).isFile()) throw new Error('Settings paths must be regular files.');
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') throw error;
      }
    }
    // SQLite supplies the same crash-released process lock to Swift and Node.
    // Connection coordination metadata shares the lease; settings remain in JSON.
    const lock = new DatabaseSync(lockPath);
    try {
      chmodSync(lockPath, 0o600);
      lock.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
      try {
        const document = upgradeConnectionDocument(this.document());
        const before = this.library(document).connections;
        const result = change(document);
        const after = this.library(document).connections;
        return withConnectionSettingsWrite(this.path, lock, before, after, fence, () => {
          this.writeDocument(document);
          return result;
        });
      } finally {
        lock.exec('ROLLBACK');
      }
    } finally {
      lock.close();
    }
  }
  private document(): Record<string, unknown> {
    let value: unknown;
    try {
      value = JSON.parse(readFileSync(this.path, 'utf8'));
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return {};
      throw error;
    }
    if (!isRecord(value)) throw new Error('Shared settings must be a JSON object.');
    return value;
  }
  private readDocument(): Record<string, unknown> {
    const original = this.document();
    const upgraded = upgradeConnectionDocument(original);
    if (JSON.stringify(original) === JSON.stringify(upgraded)) return original;
    return this.update((document) => document);
  }
  readScope(
    section: string,
  ): import('../../shared/protocol/shared-presets-contract.mts').ScopedConfig {
    return this.scope(this.readDocument(), section);
  }
  private scope(
    document: Record<string, unknown>,
    section: string,
    app: 'saul' | 'ez' = 'saul',
  ): import('../../shared/protocol/shared-presets-contract.mts').ScopedConfig {
    const apps = document.apps;
    if (apps !== undefined && !isRecord(apps)) throw new Error('Invalid app settings.');
    const sections = apps?.[app];
    if (sections !== undefined && !isRecord(sections))
      throw new Error(app === 'saul' ? 'Invalid Saul settings.' : 'Invalid EZ settings.');
    const value = sections?.[section];
    if (value === undefined) return { revision: 0 };
    if (!validScopedConfig(value))
      throw new Error('Invalid scoped settings. Original file preserved.');
    if (app === 'saul' && value.value !== undefined) validateScopedConfigValue(value.value);
    return value;
  }
  saveScope(section: string, revision: number, value: Record<string, unknown>) {
    return this.update((document) => this.setScope(document, section, revision, value));
  }
  private setScope(
    document: Record<string, unknown>,
    section: string,
    revision: number,
    value: Record<string, unknown>,
  ) {
    validateScopedConfigValue(value);
    if (this.scope(document, section).revision !== revision)
      throw new Error('Scoped settings changed. Reload before saving again.');
    const saved = { revision: revision + 1, value };
    const apps = isRecord(document.apps) ? document.apps : {};
    const saul = isRecord(apps.saul) ? apps.saul : {};
    document.apps = { ...apps, saul: { ...saul, [section]: saved } };
    return saved;
  }
  private writeDocument(document: Record<string, unknown>) {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const temporary = `${this.path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify(document, null, 2) + '\n', {
        mode: 0o600,
        flag: 'wx',
      });
      const descriptor = openSync(temporary, 'r');
      try {
        fsyncSync(descriptor);
      } finally {
        closeSync(descriptor);
      }
      renameSync(temporary, this.path);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  read(): SharedPresets {
    return this.library(this.readDocument());
  }
  private library(document: Record<string, unknown>): SharedPresets {
    const value = document.modelPresets;
    if (value === undefined)
      return { revision: 0, presets: [], connections: structuredClone([...DEFAULT_CONNECTIONS]) };
    const connections = isRecord(value) ? value.connections : undefined;
    validateConnections(connections);
    if (!isRecord(value) || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0)
      throw new Error('Shared presets could not be read. The original file is preserved.');
    validateSharedPresets(value.presets);
    return {
      ...(document.sharedActions !== undefined && {
        actions: actionSection.parse(document.sharedActions).actions,
      }),
      revision: Number(value.revision),
      connections,
      presets: value.presets.map((p) => ({ ...p, id: p.id.toLowerCase() })),
    };
  }
  save(
    revision: number,
    presets: SharedPreset[],
    connections?: ConnectionDefinition[],
  ): SharedPresets {
    return this.update((document) => this.setPresets(document, revision, presets, connections));
  }
  private setPresets(
    document: Record<string, unknown>,
    revision: number,
    presets: SharedPreset[],
    connections?: ConnectionDefinition[],
  ): SharedPresets {
    validateSharedPresets(presets);
    const current = this.library(document);
    if (current.revision !== revision)
      throw new Error(
        'Shared presets changed in the other app. Reload saved settings before saving again.',
      );
    const retained = new Set(presets.map((preset) => preset.id.toLowerCase()));
    const removed = new Set(
      current.presets.filter((preset) => !retained.has(preset.id)).map((p) => p.id),
    );
    if (removed.size) {
      const reading = this.scope(document, 'settings').value?.configuration;
      const ez = this.scope(document, 'configuration', 'ez').value;
      const calls = this.scope(document, 'calls').value;
      const references = [
        {
          app: 'Shared',
          recipes: current.actions
            ?.filter((a) => a.target.kind === 'model')
            .map((a) => ({ name: a.name, presetId: a.target.presetId })),
          key: 'presetId',
        },
        {
          app: 'Calls',
          recipes: [
            { name: 'Summarize', presetId: calls?.builtinPresetId },
            ...(Array.isArray(calls?.library) ? calls.library : []),
          ],
          key: 'presetId',
        },
        { app: 'Saul', recipes: isRecord(reading) ? reading.recipes : undefined, key: 'presetId' },
        { app: 'EZ', recipes: ez?.recipes, key: 'presetID' },
      ].flatMap(({ app, recipes, key }) =>
        (Array.isArray(recipes) ? recipes : []).flatMap((recipe: unknown) => {
          if (!isRecord(recipe)) return [];
          const id = recipe[key];
          return typeof id === 'string' && removed.has(id.toLowerCase())
            ? [`${typeof recipe.name === 'string' ? recipe.name : 'Action'} (${app})`]
            : [];
        }),
      );
      if (references.length)
        throw new Error(
          `Choose a replacement preset for ${references.join(', ')} before removing the shared preset.`,
        );
    }
    const definitions = connections ?? current.connections;
    validateConnections(definitions);
    validateConnectionChanges(current.connections, definitions);
    const deleted = new Set(
      current.connections
        .filter((item) => !definitions.some((next) => next.key === item.key))
        .map((item) => item.key),
    );
    if (presets.some((preset) => deleted.has(preset.connectionKey ?? 'gpt-plan')))
      throw new Error('Move the presets that use this connection before deleting it.');
    if (deleted.size) {
      const configuration = this.scope(document, 'settings').value?.configuration;
      if (
        isRecord(configuration) &&
        Array.isArray(configuration.presets) &&
        configuration.presets.some(
          (preset: unknown) =>
            isRecord(preset) &&
            typeof preset.connectionKey === 'string' &&
            deleted.has(preset.connectionKey),
        )
      )
        throw new Error('Move the browser-local presets in Saul before deleting this connection.');
    }
    const saved = {
      ...(isRecord(document.modelPresets) ? document.modelPresets : {}),
      revision: revision + 1,
      presets,
      connections: definitions,
    };
    document.modelPresets = saved;
    return this.library(document);
  }
  commit(
    section: string,
    revision: number,
    value: Record<string, unknown>,
    presetRevision: number,
    presets: SharedPreset[],
    connections?: ConnectionDefinition[],
    fence?: SetupFence,
    actions?: SharedAction[],
  ) {
    return this.update((document) => {
      if (actions) {
        const previous = this.library(document).actions ?? [];
        const section = actionSection.parse({ version: 1, actions });
        for (const a of section.actions)
          if (
            a.target.kind === 'model' &&
            !presets.some(
              (p) =>
                p.id.toLowerCase() === a.target.presetId && (p.capability ?? 'write') === 'write',
            ) &&
            !previous.some(
              (p) =>
                p.id === a.id &&
                p.target.kind === 'model' &&
                p.target.presetId === a.target.presetId,
            )
          )
            throw Error('Choose a shared Write Model Preset for ' + a.name + '.');
        document.sharedActions = section;
      }
      const config = this.setScope(document, section, revision, value);
      const library = this.setPresets(document, presetRevision, presets, connections);
      return { config, library };
    }, fence);
  }
  import(presets: SharedPreset[]): SharedPresets {
    return this.update((document) => {
      validateSharedPresets(presets);
      const current = this.library(document);
      const imported = [...current.presets];
      for (const item of presets) {
        if (imported.some((p) => p.id.toLowerCase() === item.id.toLowerCase())) continue;
        let name = item.name;
        for (
          let n = 2;
          imported.some((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
          n++
        )
          name = `${item.name.slice(0, 65)} (${n})`;
        imported.push({ ...item, id: item.id.toLowerCase(), name });
      }
      return imported.length === current.presets.length
        ? current
        : this.setPresets(document, current.revision, imported);
    });
  }
}
