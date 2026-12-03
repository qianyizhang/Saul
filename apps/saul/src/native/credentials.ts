import {
  CREDENTIALS_HOST,
  CREDENTIALS_VERSION,
  CREDENTIALS_PORT,
  validateCredentialEvent,
  validateCredentialResult,
  type CredentialResult,
  type CredentialResultRequest,
  type NativeCredentialEnvelope,
  validateCredentialRequest,
  type CredentialRequest,
  type CredentialEvent,
} from '../../shared/protocol/credentials-contract.mts';
import { Fragments } from '../../shared/protocol/fragments.mts';
import { offscreenSender, workspaceSender } from '../platform/chrome/sender';
import { isRecord } from '../../shared/model/value.mts';

type CredentialBridgeEvent =
  | CredentialEvent
  | {
      type: 'error';
      message: string;
      reason?: string;
      chromeError: string;
    };

export class CredentialRequestError extends Error {
  constructor(
    message: string,
    readonly reason?: string,
    readonly chromeError?: string,
  ) {
    super(message);
  }
}

export function credentialErrorDetails(error: unknown) {
  return error instanceof CredentialRequestError ? error.chromeError : undefined;
}

function credentialDisconnect(): Extract<CredentialBridgeEvent, { type: 'error' }> {
  const chromeError = chrome.runtime.lastError?.message?.slice(0, 512);
  const diagnostic = chromeError?.toLowerCase().replace(/\.$/, '');
  let message = 'Chrome lost its connection to Saul’s credential helper. Reload Saul and retry.';
  if (diagnostic === 'native host has exited')
    message = 'Saul’s credential helper exited. Fully quit Chrome with ⌘Q, reopen it, then retry.';
  else if (diagnostic === 'specified native messaging host not found')
    message =
      'Chrome couldn’t find Saul’s credential helper. Install the signed Saul helper, then retry.';
  else if (diagnostic === 'failed to start native messaging host')
    message =
      'Chrome couldn’t start Saul’s credential helper. Check the helper installation, then retry.';
  else if (diagnostic === 'access to the specified native messaging host is forbidden')
    message =
      'Chrome denied Saul access to its credential helper. Check that the helper is registered for this extension.';
  return chromeError ? { type: 'error', message, chromeError } : { type: 'error', message };
}

function bridgeEvent(packet: unknown): CredentialBridgeEvent {
  if (
    isRecord(packet) &&
    packet.type === 'error' &&
    typeof packet.chromeError === 'string' &&
    packet.chromeError.length <= 512
  ) {
    const { chromeError, ...event } = packet;
    validateCredentialEvent(event);
    if (event.type === 'error') return { ...event, chromeError };
  }
  validateCredentialEvent(packet);
  return packet;
}

function requestError(event: Extract<CredentialBridgeEvent, { type: 'error' }>) {
  return new CredentialRequestError(
    event.message,
    event.reason,
    'chromeError' in event ? event.chromeError : undefined,
  );
}

function openCredentialPort() {
  const id = crypto.randomUUID();
  const port = chrome.runtime.connectNative(CREDENTIALS_HOST);
  const fragments = new Fragments();
  return {
    port,
    send(request: CredentialRequest) {
      port.postMessage({
        version: CREDENTIALS_VERSION,
        id,
        request,
      } satisfies NativeCredentialEnvelope);
    },
    cancel() {
      port.postMessage({
        version: CREDENTIALS_VERSION,
        id,
        cancel: true,
      } satisfies NativeCredentialEnvelope);
    },
    read(packet: unknown): CredentialEvent | undefined {
      const reply = fragments.accept(packet);
      if (reply === undefined) return undefined;
      if (
        !reply ||
        typeof reply !== 'object' ||
        !('id' in reply) ||
        reply.id !== id ||
        !('event' in reply)
      )
        throw new Error('Invalid credential reply.');
      validateCredentialEvent(reply.event);
      return reply.event;
    },
  };
}

export async function* credentialEvents(
  request: CredentialRequest,
  signal?: AbortSignal,
  direct = false,
): AsyncGenerator<CredentialEvent> {
  validateCredentialRequest(request);
  signal?.throwIfAborted();
  const native = direct ? openCredentialPort() : undefined;
  const port = native?.port ?? chrome.runtime.connect({ name: CREDENTIALS_PORT });
  const queue: CredentialBridgeEvent[] = [];
  let ended = false,
    wake = () => {};
  const abort = () => {
    ended = true;
    wake();
    try {
      if (native) native.cancel();
      else port.postMessage({ cancel: true });
    } catch {
      /* Disconnected. */
    }
    port.disconnect();
  };
  port.onMessage.addListener((packet: unknown) => {
    try {
      if (native) {
        const event = native.read(packet);
        if (event === undefined) return;
        queue.push(event);
      } else queue.push(bridgeEvent(packet));
    } catch {
      queue.push({ type: 'error', message: 'Saul returned an invalid credential reply.' });
    }
    wake();
  });
  port.onDisconnect.addListener(() => {
    if (native) {
      const event = credentialDisconnect();
      if (!ended) queue.push(event);
    } else {
      void chrome.runtime.lastError;
      if (!ended)
        queue.push({
          type: 'error',
          message: 'Saul’s credential connection was interrupted. Reload Saul and retry.',
        });
    }
    wake();
  });
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (native) native.send(request);
    else port.postMessage(request);
    while (!ended) {
      if (!queue.length)
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      signal?.throwIfAborted();
      const event = queue.shift();
      if (!event) continue;
      if (event.type === 'error') throw requestError(event);
      if (event.type === 'complete' || event.type === 'result') ended = true;
      yield event;
    }
  } finally {
    ended = true;
    signal?.removeEventListener('abort', abort);
    port.disconnect();
  }
}
export async function credentialCall<T extends CredentialResultRequest>(
  request: T,
  signal?: AbortSignal,
): Promise<CredentialResult<T>> {
  for await (const event of credentialEvents(request, signal)) {
    if (event.type === 'result') {
      validateCredentialResult(request, event);
      return event;
    }
  }
  throw new Error('Saul returned no credential result.');
}

/** Background-only control route. It cannot start sign-in, generation or return a long-lived secret. */
type NativeCredentialRequest = Exclude<
  CredentialResultRequest,
  {
    action: 'login' | 'api-realtime' | 'api-image';
  }
>;
export async function nativeCredentialCall<T extends NativeCredentialRequest>(
  request: T,
): Promise<CredentialResult<T>> {
  validateCredentialRequest(request);
  const native = openCredentialPort();
  const { port } = native;
  return new Promise((resolve, reject) => {
    let ended = false;
    const finish = (error?: Error, value?: CredentialResult<T>) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      port.disconnect();
      if (error) reject(error);
      else if (value) resolve(value);
      else reject(new Error('Saul returned no credential result.'));
    };
    const timer = setTimeout(
      () => finish(new Error('Saul credential operation timed out. Reload before retrying.')),
      190_000,
    );
    port.onDisconnect.addListener(() => {
      finish(requestError(credentialDisconnect()));
    });
    port.onMessage.addListener((packet: unknown) => {
      try {
        const event = native.read(packet);
        if (event === undefined) return;
        if (event.type === 'error') finish(requestError(event));
        else if (event.type === 'result') {
          validateCredentialResult(request, event);
          finish(undefined, event);
        } else finish(new Error('Unexpected credential control reply.'));
      } catch (error) {
        finish(error instanceof Error ? error : new Error('Invalid credential reply.'));
      }
    });
    try {
      native.send(request);
    } catch (error) {
      finish(error instanceof Error ? error : new Error('Cannot connect to Saul credentials.'));
    }
  });
}

export function initCredentialBridge() {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== CREDENTIALS_PORT) return;
    const sender = port.sender;
    const workspace = !!sender && workspaceSender(sender);
    const offscreen = offscreenSender(sender);
    if (!workspace && !offscreen) {
      port.disconnect();
      return;
    }
    let native: ReturnType<typeof openCredentialPort> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let started = false,
      login = false,
      closed = false;
    const finish = (event?: CredentialBridgeEvent) => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (event) {
        try {
          port.postMessage(event);
        } catch {
          /* The settings view may have closed. */
        }
      }
      native?.port.disconnect();
    };
    const cancel = () => {
      if (closed) return;
      try {
        native?.cancel();
      } catch {
        /* Disconnected. */
      }
      finish();
    };
    port.onMessage.addListener((message: unknown) => {
      if (started) {
        if (
          message &&
          typeof message === 'object' &&
          'cancel' in message &&
          message.cancel === true
        )
          cancel();
        return;
      }
      started = true;
      try {
        validateCredentialRequest(message);
        if (
          offscreen &&
          !(
            ['generate', 'api-chat', 'api-image', 'connection-run-hold'].includes(message.action) ||
            (message.action === 'connection-catalog' &&
              (message.intent === 'display' || (message.intent === undefined && !message.force)))
          )
        )
          throw new Error('The runner may only generate text or images.');
        login = message.action === 'login';
        const channel = openCredentialPort();
        native = channel;
        channel.port.onMessage.addListener((packet: unknown) => {
          if (closed) return;
          try {
            const event = channel.read(packet);
            if (event === undefined) return;
            if (event.type === 'authorize') {
              const url = new URL(event.url);
              if (
                !login ||
                url.origin !== 'https://auth.openai.com' ||
                url.pathname !== '/api/accounts/authorize' ||
                url.username ||
                url.password
              )
                throw new Error();
              void chrome.tabs
                .create({ url: event.url })
                .catch(() => finish({ type: 'error', message: 'Could not open Saul sign-in.' }));
            } else if (['result', 'complete', 'error'].includes(event.type)) {
              finish(event);
            } else port.postMessage(event);
          } catch {
            finish({ type: 'error', message: 'Saul returned an invalid credential reply.' });
          }
        });
        channel.port.onDisconnect.addListener(() => {
          finish(credentialDisconnect());
        });
        if (
          message.action !== 'connection-run-hold' &&
          message.action !== 'connection-setup-hold'
        ) {
          timer = setTimeout(
            () => {
              try {
                channel.cancel();
              } catch {
                /* Disconnected. */
              }
              finish({
                type: 'error',
                message: 'Saul credential operation timed out. Retry explicitly.',
              });
            },
            login ? 320_000 : 190_000,
          );
        }
        channel.send(message);
      } catch (error) {
        finish({
          type: 'error',
          message: error instanceof Error ? error.message : 'Cannot connect to Saul credentials.',
        });
      }
    });
    port.onDisconnect.addListener(cancel);
  });
}
