import { readFileSync } from 'node:fs';
import { challengeSchema, pairedOperation } from '../shared/protocol/articles.mts';
import { pairedIdentity } from './integration.mts';
import { TOOL_OPERATIONS } from '../shared/protocol/protocol.mts';
import { isRecord } from '../shared/model/value.mts';
import { validateToolResult } from '../shared/protocol/results.mts';
import { isSession } from '../shared/protocol/tool-values.mts';
import type { ToolName, ToolCaller, ToolResults } from '../shared/protocol/protocol.mts';
import type { WindowNames } from './window-names.mts';
import { errorCode } from '../shared/model/value.mts';
import net from 'node:net';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { runtimeDirectory, lineDecoder } from './transport.mts';
import { isToolName, validateCall } from '../shared/protocol/protocol.mts';
import { MAX_MESSAGE } from '../shared/protocol/native-messaging.mts';
import { createWindowNames, withWindowNames } from './window-names.mts';

const nativeNames = new Map<string, WindowNames>();

export class MultipleBrowserSessionsError extends Error {
  constructor() {
    super('Multiple browsers/profiles connected. Call saul_sessions and supply a session ID.');
  }
}

function request(
  session: string,
  method: string,
  params: Record<string, unknown> = {},
  timeout = 35000,
  extra: Record<string, unknown> = {},
  id: string = randomUUID(),
) {
  if (!/^[a-f0-9]{16}$/.test(session)) throw new Error('Invalid session ID');
  return new Promise<unknown>((resolve, reject) => {
    const socket = net.createConnection(join(runtimeDirectory(), `${session}.sock`));
    let settled = false;
    const finish = (error: unknown, value?: unknown) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error);
      else resolve(value);
    };
    const decode = lineDecoder((message) => {
      if (!isRecord(message)) {
        finish(new Error('Invalid bridge response'));
        return;
      }
      const remoteError =
        isRecord(message.error) && typeof message.error.message === 'string'
          ? message.error.message
          : undefined;
      if (message.id !== id) {
        finish(new Error(remoteError || 'Unexpected response ID'));
        return;
      }
      finish(
        message.error ? new Error(remoteError ?? 'Invalid bridge error') : null,
        message.result,
      );
    });
    socket.setTimeout(timeout, () =>
      finish(new Error('Bridge timed out. Outcome unknown; list tabs before retrying a mutation.')),
    );
    socket.on('connect', () => {
      const line = JSON.stringify({ id, method, params, ...extra }) + '\n';
      if (Buffer.byteLength(line) > MAX_MESSAGE) finish(new Error('Request too large'));
      else socket.write(line);
    });
    socket.on('data', (chunk) => {
      try {
        decode(chunk);
      } catch (error) {
        finish(error);
      }
    });
    socket.on('error', (error) => finish(error));
    socket.on('close', () =>
      finish(
        new Error('Bridge disconnected. Outcome unknown; list tabs before retrying a mutation.'),
      ),
    );
  });
}
export async function sessions() {
  let files;
  try {
    files = await readdir(runtimeDirectory());
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return [];
    throw error;
  }
  const results = await Promise.all(
    files
      .filter((name) => /^[a-f0-9]{16}\.sock$/.test(name))
      .map(async (name) => {
        try {
          const value = await request(name.slice(0, -5), '__ping', {}, 1000);
          if (!isSession(value)) throw new Error('Invalid bridge session');
          return value;
        } catch {
          return null;
        } // Ignore stale sockets left by a killed browser.
      }),
  );
  return results.filter((value) => value !== null);
}
export const callTool: ToolCaller = invokeTool;

export async function callToolFromInput(name: string, args?: unknown) {
  if (!isToolName(name)) throw new Error(`Unknown tool: ${name}`);
  return invokeTool(name, args);
}

async function invokeTool<K extends ToolName>(
  name: K,
  input: unknown = {},
): Promise<ToolResults[K]> {
  const args = validateCall(name, input);
  if (name === 'saul_status') {
    const sessionCount = (await sessions()).length;
    return validateToolResult(name, { connected: sessionCount > 0, sessionCount }, args);
  }
  if (name === 'saul_sessions')
    return validateToolResult(name, { sessions: await sessions() }, args);
  let session = 'session' in args ? args.session : undefined;
  if (!session) {
    const active = await sessions();
    if (!active.length)
      throw new Error(
        'No Saul browser connected. Install the native host and enable a paired integration or Local tool access in Saul → Settings → Preferences → Integrations.',
      );
    if (active.length > 1) throw new MultipleBrowserSessionsError();
    session = active[0]!.session;
  }
  const params: Record<string, unknown> = { ...args };
  delete params.session;
  const identity = pairedIdentity();
  if (identity) {
    if (!pairedOperation(name))
      throw new Error(
        'This operation is unavailable to paired integrations. Run saul capabilities to see granted operations.',
      );
    const clientId = identity.registration.key;
    const challenge = challengeSchema.parse(await request(session, '__challenge', { clientId }));
    if (challenge.session !== session || challenge.clientId !== clientId)
      throw new Error('Wrong integration challenge.');
    const id = randomUUID();
    const proof = identity.proof(challenge, id, name, params);
    return validateToolResult(
      name,
      await request(session, name, params, 35000, { auth: { challenge, proof } }, id),
      args,
    );
  }
  if (
    TOOL_OPERATIONS[name].access === 'paired-read' ||
    TOOL_OPERATIONS[name].access === 'paired-write'
  )
    throw new Error('Set SAUL_INTEGRATION to a paired integration name.');
  if (TOOL_OPERATIONS[name].command === null) {
    const board = readFileSync(join(runtimeDirectory(), session + '.board'), 'utf8');
    return validateToolResult(name, await request(session, name, params, 35000, { board }), args);
  }
  if (!['saul_tabs_list', 'saul_windows_label'].includes(name))
    return validateToolResult(name, await request(session, name, params), args);
  const connected = await request(session, '__ping');
  if (!isSession(connected)) throw new Error('Invalid bridge session');
  let names = nativeNames.get(session);
  if (!names) {
    if (nativeNames.size >= 32) nativeNames.delete(nativeNames.keys().next().value!);
    names = createWindowNames({ browserPid: connected.browserPid });
    nativeNames.set(session, names);
  }
  const value = await withWindowNames((method, input) => request(session!, method, input), names)(
    name,
    params,
  );
  return validateToolResult(name, value);
}
