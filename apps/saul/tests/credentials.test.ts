import { afterEach, expect, it, vi } from 'vitest';
import { initCredentialBridge, nativeCredentialCall } from '../src/native/credentials';
import {
  validateCredentialEvent,
  validateCredentialRequest,
} from '../shared/protocol/credentials-contract.mts';
import { nativeCredentialAccess } from '../src/configuration/credentials';
import { DEFAULT_CONFIGURATION } from '../src/configuration/definition';
import { validImageOptions } from '../shared/protocol/shared-presets-contract.mts';

const imageRequest = {
  action: 'api-image',
  model: 'gpt-image-2.6-flare',
  prompt: 'A fixture image',
  size: '1024x1024',
  quality: 'low',
  outputFormat: 'png',
};

it('accepts supported scalar image options and speech voices at the credential boundary', () => {
  for (const size of ['1024x1024', '1536x1024', '1024x1536'])
    for (const quality of ['low', 'medium', 'high'])
      for (const outputFormat of ['png', 'gif'])
        expect(() =>
          validateCredentialRequest({ ...imageRequest, size, quality, outputFormat }),
        ).not.toThrow();
  for (const voice of [
    'alloy',
    'ash',
    'ballad',
    'coral',
    'echo',
    'sage',
    'shimmer',
    'verse',
    'marin',
    'cedar',
  ])
    expect(() =>
      validateCredentialRequest({ action: 'api-realtime', model: 'gpt-realtime', voice }),
    ).not.toThrow();
});

it('rejects arrays and other nonscalar options before forwarding a credential request', () => {
  for (const [field, scalar] of [
    ['size', '1024x1024'],
    ['quality', 'low'],
    ['outputFormat', 'gif'],
    ['voice', 'marin'],
  ] as const) {
    const request =
      field === 'voice' ? { action: 'api-realtime', model: 'gpt-realtime' } : imageRequest;
    for (const value of [
      [scalar],
      [[scalar]],
      [],
      null,
      undefined,
      true,
      1,
      {},
      { value: scalar },
      'unsupported',
    ])
      expect(() => validateCredentialRequest({ ...request, [field]: value })).toThrow();
  }
  const h = harness();
  const client = h.connect('chrome-extension://extension/popup.html');
  client.receive({ action: 'api-realtime', model: 'gpt-realtime', voice: ['marin'] });
  expect(h.connectNative).not.toHaveBeenCalled();
});

it('keeps stored-option and credential-request policies separate', () => {
  expect(validImageOptions({ size: '1024x1024', quality: 'low' })).toBe(true);
  const missingFormat: Partial<typeof imageRequest> = { ...imageRequest };
  delete missingFormat.outputFormat;
  expect(() => validateCredentialRequest(missingFormat)).toThrow();
  expect(() =>
    validateCredentialRequest({ ...imageRequest, model: 'gpt-image-2.5-flare' }),
  ).not.toThrow();
  expect(() =>
    validateCredentialRequest({
      ...imageRequest,
      model: 'gpt-image-2.5-flare',
      outputFormat: 'gif',
    }),
  ).toThrow('GIF requires');
  expect(() =>
    validateCredentialRequest({
      ...imageRequest,
      model: 'gpt-image-2.5-flare',
      outputFormat: ['gif'],
    }),
  ).toThrow();
  for (const patch of [
    { model: '' },
    { model: ['gpt-image-2.6-flare'] },
    { prompt: '' },
    { prompt: ['fixture'] },
    { extra: true },
  ])
    expect(() => validateCredentialRequest({ ...imageRequest, ...patch })).toThrow();
});
function harness() {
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
  initCredentialBridge();
  function connect(url: string, tab = false) {
    let receive = (_value: unknown) => {},
      disconnect = () => {};
    const port = {
      name: 'saul-credentials',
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
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each([
  ['Native host has exited.', 'Fully quit Chrome'],
  ['Specified native messaging host not found.', 'Install the signed Saul helper'],
  ['Unexpected fixture disconnect.', 'Reload Saul'],
])('reports the Chrome disconnect in credential requests (%s)', async (chromeError, recovery) => {
  const direct = harness();
  const result = nativeCredentialCall({ action: 'status' });
  direct.disconnectNative(chromeError);
  await expect(result).rejects.toMatchObject({
    message: expect.stringContaining(recovery),
    chromeError,
  });

  const bridged = harness();
  const client = bridged.connect('chrome-extension://extension/popup.html');
  client.receive({ action: 'connection-status', connectionKey: 'openai-api' });
  bridged.disconnectNative(chromeError);
  expect(client.port.postMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'error',
    message: expect.stringContaining(recovery),
    chromeError,
  });
});
it('checks a correlated credential reply against the requested operation', async () => {
  const h = harness();
  const confirmation = nativeCredentialCall({ action: 'connection-capabilities' });
  const [{ id }] = h.native.postMessage.mock.calls[0]!;
  h.emit({ id, event: { type: 'result', connectionCoordination: 1 } });
  await expect(confirmation).resolves.toMatchObject({ connectionCoordination: 1 });

  const next = harness();
  const mismatch = nativeCredentialCall({ action: 'connection-setups' });
  const [{ id: nextId }] = next.native.postMessage.mock.calls[0]!;
  next.emit({ id: nextId, event: { type: 'result', connectionCoordination: 1 } });
  await expect(mismatch).rejects.toThrow('invalid credential result for this operation');
});
it('keeps the control deadline and rejects streaming events on the control route', async () => {
  vi.useFakeTimers();
  const h = harness();
  const timedOut = expect(nativeCredentialCall({ action: 'status' })).rejects.toThrow(
    'credential operation timed out',
  );
  await vi.advanceTimersByTimeAsync(190_000);
  await timedOut;
  expect(h.native.disconnect).toHaveBeenCalledOnce();

  const next = harness();
  const unexpected = expect(nativeCredentialCall({ action: 'status' })).rejects.toThrow(
    'Unexpected credential control reply',
  );
  const [{ id }] = next.native.postMessage.mock.calls[0]!;
  next.emit({ id, event: { type: 'delta', text: 'unexpected' } });
  await unexpected;
});
it('denies page callers and credential operations from the offscreen runner', () => {
  const h = harness();
  expect(h.connect('https://example.test', true).port.disconnect).toHaveBeenCalled();
  h.connect('chrome-extension://extension/offscreen.html').receive({
    action: 'connection-key-save',
    connectionKey: 'openai-api',
    endpoint: 'https://api.openai.com/v1',
    key: 'fixture',
  });
  for (const fields of [{ intent: 'check' }, { intent: 'refresh' }, { force: true }]) {
    h.connect('chrome-extension://extension/offscreen.html').receive({
      action: 'connection-catalog',
      connectionKey: 'plan-alias',
      ...fields,
    });
  }
  expect(h.connectNative).not.toHaveBeenCalled();
});
it('rejects arbitrary endpoints and token-shaped results', () => {
  expect(() =>
    validateCredentialRequest({
      action: 'api-chat',
      model: 'm',
      systemPrompt: '',
      userPrompt: 'u',
      url: 'https://evil.test',
    }),
  ).toThrow();
  expect(() =>
    validateCredentialEvent({
      type: 'result',
      accounts: [
        { id: 'id', label: 'label', signedIn: true, planEnabled: true, refreshToken: 'secret' },
      ],
    }),
  ).toThrow();
  expect(() =>
    validateCredentialEvent({ type: 'delta', text: 'hello', accessToken: 'secret' }),
  ).toThrow();
  expect(() => validateCredentialEvent({ type: 'result', apiConnected: 'yes' })).toThrow();
});
it('does not replay or fall back when a native connection fails', () => {
  const h = harness();
  const ui = h.connect('chrome-extension://extension/library.html');
  ui.receive({ action: 'status' });
  const id = h.native.postMessage.mock.calls[0]![0].id;
  h.emit({ id, event: { type: 'error', message: 'Synthetic denial' } });
  expect(ui.port.postMessage).toHaveBeenCalledWith({ type: 'error', message: 'Synthetic denial' });
  expect(h.connectNative).toHaveBeenCalledTimes(1);
  expect(h.native.disconnect).toHaveBeenCalled();
});
it('cancels sign-in on Settings closure and ignores a late authorization event', () => {
  const h = harness();
  const ui = h.connect('chrome-extension://extension/library.html');
  ui.receive({ action: 'login' });
  const id = h.native.postMessage.mock.calls[0]![0].id;
  ui.disconnect();
  expect(h.native.postMessage).toHaveBeenLastCalledWith({ version: 2, id, cancel: true });
  expect(h.native.disconnect).toHaveBeenCalledTimes(1);
  h.emit({
    id,
    event: { type: 'authorize', url: 'https://auth.openai.com/api/accounts/authorize' },
  });
  expect(chrome.tabs.create).not.toHaveBeenCalled();
});
it('checks the authorization endpoint while sign-in is active', () => {
  const h = harness();
  const ui = h.connect('chrome-extension://extension/library.html');
  ui.receive({ action: 'login' });
  const id = h.native.postMessage.mock.calls[0]![0].id;
  const url = 'https://auth.openai.com/api/accounts/authorize';
  h.emit({ id, event: { type: 'authorize', url } });
  expect(chrome.tabs.create).toHaveBeenCalledWith({ url });
  h.emit({ id, event: { type: 'authorize', url: 'https://evil.test/authorize' } });
  expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
  expect(h.native.disconnect).toHaveBeenCalled();
});
it('cancels an ordinary operation on caller loss', () => {
  const h = harness();
  const ui = h.connect('chrome-extension://extension/library.html');
  ui.receive({ action: 'connection-status', connectionKey: 'openai-api' });
  ui.disconnect();
  expect(h.native.disconnect).toHaveBeenCalled();
  expect(h.connectNative).toHaveBeenCalledTimes(1);
});
it('connects only through the newer signed owner, without importing a key or rebinding an account', async () => {
  const h = harness();
  const legacy = structuredClone(DEFAULT_CONFIGURATION);
  legacy.openaiCompatible.apiKey = 'local-fixture-key';
  legacy.chatgptPlan = { accountId: 'legacy-account', model: 'old' };
  const optedIn = { ...legacy, sharedCredentials: 'saul' as const };
  let prepare = nativeCredentialAccess.prepare(optedIn, legacy);
  let sent = h.native.postMessage.mock.lastCall![0];
  expect(sent).toMatchObject({ version: 2, request: { action: 'status' } });
  h.emit({
    id: sent.id,
    event: { type: 'error', message: 'Unsupported or invalid Saul credential operation.' },
  });
  await expect(prepare).rejects.toThrow();
  prepare = nativeCredentialAccess.prepare(optedIn, legacy);
  sent = h.native.postMessage.mock.lastCall![0];
  h.emit({
    id: sent.id,
    event: {
      type: 'result',
      apiConnected: false,
      accounts: [{ id: 'shared-account', label: 'Fixture', signedIn: true, planEnabled: true }],
      selectedAccountId: 'shared-account',
    },
  });
  await expect(prepare).resolves.toEqual(optedIn);
  const disconnected = { ...optedIn, sharedCredentials: 'disconnected' as const };
  await expect(nativeCredentialAccess.prepare(disconnected, optedIn)).resolves.toEqual(
    disconnected,
  );
  expect(h.native.postMessage.mock.calls.map(([frame]) => frame.request)).toEqual([
    { action: 'status' },
    { action: 'status' },
  ]);
});

it('requires only the connection identity and endpoint for key status', () => {
  const request = {
    action: 'connection-key-status',
    connectionKey: 'new-connection',
    endpoint: 'https://api.example.test/v1',
  };
  expect(() => validateCredentialRequest(request)).not.toThrow();
  for (const patch of [
    { connectionKey: 'Other' },
    { connectionKey: undefined },
    { endpoint: undefined },
    { endpoint: 'http://api.example.test/v1' },
    { key: 'unexpected' },
  ]) {
    expect(() => validateCredentialRequest({ ...request, ...patch })).toThrow();
  }
});
