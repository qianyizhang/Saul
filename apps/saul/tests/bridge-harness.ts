import { vi } from 'vitest';

export function bridgeHarness(name: string, initialize: () => void) {
  let accept: (port: chrome.runtime.Port) => void = () => {};
  const nativeListeners: ((value: unknown) => void)[] = [];
  const nativeDisconnectListeners: (() => void)[] = [];
  const native = {
    postMessage: vi.fn(),
    disconnect: vi.fn(),
    onMessage: { addListener: (fn: (v: unknown) => void) => nativeListeners.push(fn) },
    onDisconnect: { addListener: (fn: () => void) => nativeDisconnectListeners.push(fn) },
  };
  const connectNative = vi.fn(() => native);
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'extension',
      getURL: (path: string) => `chrome-extension://extension/${path}`,
      onMessage: { addListener: vi.fn() },
      onConnect: {
        addListener: (fn: typeof accept) => {
          accept = fn;
        },
      },
      connectNative,
      sendMessage: vi.fn().mockResolvedValue(undefined),
    },
    tabs: { create: vi.fn().mockResolvedValue({}) },
  });
  initialize();
  function connect(url: string, tab = false) {
    let receive = (_value: unknown) => {},
      disconnect = () => {};
    const port = {
      name,
      sender: { id: 'extension', url, ...(tab ? { tab: { id: 1 } } : {}) },
      postMessage: vi.fn(),
      disconnect: vi.fn(),
      onMessage: {
        addListener: (fn: typeof receive) => {
          receive = fn;
        },
      },
      onDisconnect: {
        addListener: (fn: typeof disconnect) => {
          disconnect = fn;
        },
      },
    };
    accept(port as unknown as chrome.runtime.Port);
    return { port, receive, disconnect };
  }
  return {
    native,
    connectNative,
    connect,
    emit: (value: unknown) => nativeListeners.forEach((fn) => fn(value)),
    disconnectNative(message: string) {
      Object.defineProperty(chrome.runtime, 'lastError', {
        configurable: true,
        value: { message },
      });
      try {
        nativeDisconnectListeners.forEach((fn) => fn());
      } finally {
        Reflect.deleteProperty(chrome.runtime, 'lastError');
      }
    },
  };
}
