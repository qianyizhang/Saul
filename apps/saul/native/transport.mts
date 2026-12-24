import { endianness, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdirSync, lstatSync, chmodSync } from 'node:fs';
import { MAX_MESSAGE } from '../shared/protocol/native-messaging.mts';

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function runtimeDirectory() {
  return resolve(process.env.SAUL_RUNTIME_DIR || join(homedir(), '.saul', 'run'));
}
export function secureDirectory(directory: string) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || info.uid !== process.getuid!())
    throw new Error('Runtime directory must be owned by the current user and not be a symlink');
  chmodSync(directory, 0o700);
}
export function encodeNative(value: unknown) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  if (!body.length || body.length > MAX_MESSAGE) throw new Error('Native message exceeds 1 MiB');
  const header = Buffer.alloc(4);
  header[endianness() === 'LE' ? 'writeUInt32LE' : 'writeUInt32BE'](body.length);
  return Buffer.concat([header, body]);
}
export function nativeDecoder(onMessage: (message: unknown) => void) {
  let buffer = Buffer.alloc(0);
  return (chunk: Uint8Array) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const length = buffer[endianness() === 'LE' ? 'readUInt32LE' : 'readUInt32BE'](0);
      if (!length || length > MAX_MESSAGE) throw new Error('Invalid native message length');
      if (buffer.length < length + 4) return;
      const body = buffer.subarray(4, length + 4);
      buffer = buffer.subarray(length + 4);
      onMessage(JSON.parse(body.toString('utf8')));
    }
  };
}

export function chromeNativeHostId(invalidOriginMessage?: string) {
  const match = /^chrome-extension:\/\/([a-p]{32})\/$/.exec(process.argv[2] ?? '');
  if (!match) {
    if (invalidOriginMessage) console.error(invalidOriginMessage);
    process.exit(1);
  }
  process.umask(0o077);
  return match[1]!;
}

export function listenForNativeMessages(
  onMessage: (message: unknown) => void,
  shutdown: () => void,
  onIOError = shutdown,
  onDecodeError: (error: unknown) => void = shutdown,
) {
  const decode = nativeDecoder(onMessage);
  process.stdin.on('data', (chunk) => {
    try {
      decode(chunk);
    } catch (error) {
      onDecodeError(error);
    }
  });
  process.stdin.on('end', shutdown);
  process.stdin.on('error', onIOError);
  process.stdout.on('error', onIOError);
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
export function lineDecoder(onMessage: (message: unknown) => void) {
  let buffer = Buffer.alloc(0);
  return (chunk: Uint8Array) => {
    buffer = Buffer.concat([buffer, chunk]);
    let end;
    while ((end = buffer.indexOf(10)) !== -1) {
      if (end > MAX_MESSAGE) throw new Error('Message exceeds 1 MiB');
      const line = buffer.subarray(0, end).toString('utf8');
      buffer = buffer.subarray(end + 1);
      if (line.trim()) onMessage(JSON.parse(line));
    }
    if (buffer.length > MAX_MESSAGE) throw new Error('Message exceeds 1 MiB');
  };
}

// The CLI retains its original error text and exit status for existing callers.
export function operationFailure(error: string) {
  const cases = [
    [
      /No Saul browser connected|ENOENT.*sock/i,
      'app_not_running',
      'Open Chrome and check Saul’s integration status.',
    ],
    [
      /version mismatch|incompatible protocol/i,
      'version_mismatch',
      'Update the extension and helpers together.',
    ],
    [
      /multiple browsers|changed|preview again|conflict/i,
      'conflict',
      'Read the current state and review the selection again.',
    ],
    [
      /permission|not allowed|enable |allow open|pair this|integration key|paired integration|SAUL_INTEGRATION/i,
      'permission_denied',
      'Check the intended pairing and grants in Saul.',
    ],
    [/busy|work is active|already running/i, 'busy', 'Wait for active work to finish.'],
    [/^Bookmark already in the requested state\.$/, 'invalid_input', 'No change needed.'],
    [
      /unknown action|expired or unavailable|entry unavailable|run unavailable|not found/i,
      'not_found',
      'Refresh the authorized inventory or request a new share.',
    ],
    [
      /invalid|choose |unknown tool|^saul_\w+:/i,
      'invalid_input',
      'Inspect the command input schema with saul help.',
    ],
  ] as const;
  const [, code, recovery] = cases.find(([pattern]) => pattern.test(error)) ?? [
    null,
    'outcome_unknown',
    'Read back the affected state before retrying.',
  ];
  return { error, code, recovery };
}
