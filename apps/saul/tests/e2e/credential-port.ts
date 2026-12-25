import type {
  CredentialEvent,
  NativeCredentialEnvelope,
} from '../../shared/protocol/credentials-contract.mts';

type Reply = { id: string; event: CredentialEvent };
type Request = Extract<NativeCredentialEnvelope, { request: unknown }>;
declare global {
  function mockCredentialPort(
    respond: (message: Request, emit: (event: CredentialEvent) => void) => void,
    cancel?: (message: Request) => void,
  ): void;
}

// Playwright serializes this function into the disposable worker. Each port
// owns a single request, including its cancellation and any streamed replies.
export function installCredentialPort() {
  globalThis.mockCredentialPort = (respond, cancel) => {
    const original = chrome.runtime.connectNative.bind(chrome.runtime);
    chrome.runtime.connectNative = (host: string) => {
      if (host !== 'com.saul.credentials') return original(host);
      const listeners: ((reply: Reply) => void)[] = [];
      let initial: Request | undefined;
      return {
        onMessage: { addListener: (listener: (reply: Reply) => void) => listeners.push(listener) },
        onDisconnect: { addListener: () => {} },
        disconnect: () => {},
        postMessage(message: NativeCredentialEnvelope) {
          if (message.version !== 2 || !message.id) throw new Error('Invalid credential envelope');
          if ('cancel' in message) {
            if (!initial || initial.id !== message.id)
              throw new Error('Mismatched credential cancellation');
            cancel?.(initial);
            return;
          }
          if (initial) throw new Error('Credential port reused for another request');
          initial = message;
          respond(message, (event) => listeners.forEach((fn) => fn({ id: message.id, event })));
        },
      } as unknown as chrome.runtime.Port;
    };
  };
}
