import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { errorCode, isRecord } from '../shared/model/value.mts';
import {
  commonGrantFields,
  preflightFields,
  pairedTools,
} from '../shared/protocol/paired-tools.mts';
import { errorMessage, operationFailure } from './transport.mts';
import { MultipleBrowserSessionsError } from './client.mts';

const browserReport = pairedTools.saul_preflight.output;
const flag = z.boolean();
const nativeReport = z.strictObject({
  ...preflightFields,
  grants: z.strictObject({
    ...commonGrantFields,
    draft: flag,
    prepareDraft: flag,
    showWindow: flag,
  }),
  // EZ exposes LookupSession's view and Workspace.draftBlocker codes, never the reason text.
  lookupView: z.enum(['compose', 'read', 'editDraft']).optional(),
  blocker: z
    .enum([
      'settings_open',
      'busy',
      'unsupported_draft',
      'missing_inputs',
      'preset_unavailable',
      'connection',
      'invalid_request',
      'unavailable',
    ])
    .optional(),
  draft: z
    .strictObject({ occupied: flag, submitted: flag, ready: flag, busy: flag, settingsOpen: flag })
    .optional(),
});
const failure = z.object({
  code: z.enum([
    'app_not_running',
    'permission_denied',
    'busy',
    'version_mismatch',
    'invalid_input',
    'not_installed',
    'integration_required',
    'unavailable',
  ]),
});

// Only the CLI invokes the other installed client. Each app authenticates independently.
export async function ezPreflight(env: NodeJS.ProcessEnv): Promise<unknown> {
  try {
    const { stdout } = await promisify(execFile)(join(homedir(), '.local/bin/ez'), ['preflight'], {
      env,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { code: 'not_installed' };
    if (!isRecord(error) || typeof error.stderr !== 'string') throw error;
    return { code: errorCode(JSON.parse(error.stderr)) };
  }
}

export async function bothPreflight(
  env: NodeJS.ProcessEnv,
  browser: () => Promise<unknown>,
  native: () => Promise<unknown>,
) {
  const missing = { code: 'integration_required' };
  const [saul, ez] = await Promise.all([
    env.SAUL_INTEGRATION
      ? browser()
          .then((value) => browserReport.parse(value))
          .catch((error: unknown) => ({
            code:
              error instanceof MultipleBrowserSessionsError
                ? 'session_required'
                : operationFailure(errorMessage(error)).code,
          }))
      : missing,
    env.EZ_INTEGRATION
      ? native()
          .then((value) => nativeReport.or(failure).parse(value))
          .catch(() => ({ code: 'unavailable' }))
      : missing,
  ]);
  if (!('actions' in saul && saul.actions && 'actions' in ez && ez.actions)) return { saul, ez };
  const bindings = new Map(
    ez.actions
      .filter((action) => action.scope === 'shared' && action.presetAvailable)
      .map((action) => [action.id, action.presetId]),
  );
  const sharedActionIds = saul.actions
    .filter(
      (action) =>
        action.scope === 'shared' &&
        action.presetAvailable &&
        bindings.get(action.id) === action.presetId,
    )
    .map((action) => action.id);
  return { saul, ez, sharedActionIds };
}
