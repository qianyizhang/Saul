#!/usr/bin/env node
import { isRecord } from '../../shared/model/value.mts';
import net from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import {
  encodeNative,
  chromeNativeHostId,
  listenForNativeMessages,
  lineDecoder,
  runtimeDirectory,
  secureDirectory,
  errorMessage,
} from '../transport.mts';
import { publicKey } from '../../shared/protocol/articles.mts';
import { isToolName, TOOL_OPERATIONS, validateCall } from '../../shared/protocol/protocol.mts';
import { MAX_MESSAGE } from '../../shared/protocol/native-messaging.mts';

const extensionId = chromeNativeHostId('This host must be launched by Chrome native messaging.');
const directory = runtimeDirectory();
secureDirectory(directory);
const session = randomBytes(8).toString('hex');
const boardPath = join(directory, session + '.board');
const board = randomUUID();
const socketPath = join(directory, `${session}.sock`);
if (Buffer.byteLength(socketPath) > 100)
  throw new Error('SAUL_RUNTIME_DIR is too long for a Unix socket');
const pending = new Map<
  string,
  { socket: net.Socket; clientId: string; timer: ReturnType<typeof setTimeout> }
>();
const sockets = new Set<net.Socket>();
const connectedAt = new Date().toISOString();
const send = (socket: net.Socket, value: Record<string, unknown>) => {
  const line = JSON.stringify(value) + '\n';
  if (Buffer.byteLength(line) > MAX_MESSAGE) {
    socket.end(
      JSON.stringify({
        id: value.id,
        error: { message: 'Response too large; query one window at a time' },
      }) + '\n',
    );
  } else socket.end(line);
};
const server = net.createServer((socket) => {
  sockets.add(socket);
  let requestId: string | undefined;
  let received = false;
  socket.setTimeout(35000, () => socket.destroy());
  socket.on('error', () => {});
  socket.on('close', () => {
    sockets.delete(socket);
    if (requestId && pending.has(requestId)) {
      clearTimeout(pending.get(requestId)!.timer);
      pending.delete(requestId!);
    }
  });
  const decode = lineDecoder((request) => {
    if (received) throw new Error('One request per connection');
    received = true;
    if (!isRecord(request) || typeof request.id !== 'string' || typeof request.method !== 'string')
      throw new Error('Invalid request');
    if (request.method === '__ping') {
      send(socket, {
        id: request.id,
        result: {
          session,
          extensionId,
          pid: process.pid,
          browserPid: process.ppid,
          connectedAt,
        },
      });
      return;
    }
    const internal = isToolName(request.method) && TOOL_OPERATIONS[request.method].command === null;
    if (internal && (request.board !== board || 'auth' in request))
      throw new Error('Board authorization required.');
    if (request.method === '__challenge') {
      if (!isRecord(request.params) || !publicKey.safeParse(request.params.clientId).success)
        throw new Error('Invalid challenge request.');
    } else validateCall(request.method, request.params);
    if (request.method === 'saul_sessions' || request.method === 'saul_status')
      throw new Error('Session discovery is a client operation');
    if (pending.size >= 32) throw new Error('Bridge busy; wait for outstanding requests');
    requestId = randomUUID();
    const timer = setTimeout(() => {
      pending.delete(requestId!);
      send(socket, {
        id: request.id,
        error: {
          message: 'Browser timed out. Outcome unknown; list tabs before retrying a mutation.',
        },
      });
    }, 30000);
    pending.set(requestId, { socket, clientId: request.id, timer });
    process.stdout.write(
      encodeNative({
        id: requestId,
        method: request.method,
        params: request.params ?? {},
        ...(internal && { board: true }),
        ...('auth' in request && { auth: request.auth, requestId: request.id }),
      }),
    );
  });
  socket.on('data', (chunk) => {
    try {
      decode(chunk);
    } catch (error) {
      send(socket, { error: { message: errorMessage(error) } });
    }
  });
});
let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const socket of sockets) socket.destroy();
  for (const item of pending.values()) clearTimeout(item.timer);
  server.close();
  rmSync(boardPath, { force: true });
  rmSync(socketPath, { force: true });
  process.exit(code);
}
listenForNativeMessages(
  (message) => {
    if (!isRecord(message) || typeof message.id !== 'string') return;
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    clearTimeout(item.timer);
    send(item.socket, { ...message, id: item.clientId });
  },
  () => shutdown(),
  () => shutdown(1),
  (error) => {
    console.error(errorMessage(error));
    shutdown(1);
  },
);
server.on('error', (error) => {
  console.error(errorMessage(error));
  shutdown(1);
});
server.listen(socketPath, () => {
  chmodSync(socketPath, 0o600);
  writeFileSync(boardPath, board, { mode: 0o600, flag: 'wx' });
  process.stdout.write(encodeNative({ type: 'ready', session }));
});
