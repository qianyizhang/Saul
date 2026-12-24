import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { pairedTools } from '../shared/protocol/paired-tools.mts';
import { errorMessage, operationFailure } from './transport.mts';
import { MultipleBrowserSessionsError } from './client.mts';

const browserReport = pairedTools.saul_preflight.output;
const flag = z.boolean();
const nativeReport = browserReport.extend({
  grants: browserReport.shape.grants
    .omit({ articles: true, annotations: true, explanations: true })
    .extend({ draft: flag, prepareDraft: flag, showWindow: flag }),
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
export function ezPreflight(env: NodeJS.ProcessEnv): Promise<unknown> {
  return new Promise((resolve) => {
    if (!env.EZ_INTEGRATION) return resolve({ code: 'integration_required' });
    execFile(
      join(homedir(), '.local/bin/ez'),
      ['preflight'],
      { env, timeout: 10000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error?.code === 'ENOENT') return resolve({ code: 'not_installed' });
        try {
          const reply: unknown = JSON.parse(error ? stderr : stdout);
          resolve(error ? failure.parse(reply) : reply);
        } catch {
          resolve({ code: 'unavailable' });
        }
      },
    );
  });
}

export async function bothPreflight(
  browser: () => Promise<unknown>,
  native: () => Promise<unknown>,
) {
  const [saul, ez] = await Promise.all([
    browser()
      .then((value) => browserReport.parse(value))
      .catch((error: unknown) => ({
        code:
          error instanceof MultipleBrowserSessionsError
            ? 'session_required'
            : operationFailure(errorMessage(error)).code,
      })),
    native()
      .then((value) => nativeReport.or(failure).parse(value))
      .catch(() => ({ code: 'unavailable' })),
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
