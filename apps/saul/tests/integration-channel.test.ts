import { DEFAULT_CONFIGURATION } from '../src/configuration/definition';
import { asRecipe } from '../shared/model/action.ts';
import { sample } from './helpers/shared-action';
import { afterEach, expect, it, vi } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { INTEGRATIONS, integrationChannel } from '../src/native/integrations';
import { challengeSchema, signedRequest, pairedOperation } from '../shared/protocol/articles.mts';
import { handleLocalToolCall } from '../src/native/local-tool-call';
import { saveArticle } from '../src/native/article-cache';
import { TOOLS, validateCall } from '../shared/protocol/protocol.mts';

function fixture(...settings: Parameters<typeof integrationChannel>) {
  const make = () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    return {
      privateKey,
      user: {
        key: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
        name: 'test',
        id: crypto.randomUUID(),
        revision: crypto.randomUUID(),
        enabled: true,
        articles: false,
        settings: false,
      },
    };
  };
  const a = make(),
    b = make();
  const config = { profile: crypto.randomUUID(), entries: [a.user, b.user] };
  const sessionData: Record<string, unknown> = {};
  const local = {
    get: async () => ({
      [INTEGRATIONS]: structuredClone(config),
      saul_local_tools_enabled: true,
      saul_local_tools_organize: true,
    }),
    setAccessLevel: vi.fn(async () => {}),
    set: vi.fn(async () => {}),
  };
  vi.stubGlobal('chrome', {
    storage: {
      local,
      session: {
        get: async () => sessionData,
        set: async (data: object) => Object.assign(sessionData, data),
        remove: async (key: string) => {
          delete sessionData[key];
        },
        setAccessLevel: async () => {},
      },
    },
  });
  let host = integrationChannel(...settings);
  let session = 'aaaaaaaaaaaaaaaa';
  const call = (request: Record<string, unknown>) => host(session, request);
  const request = async (method = 'saul_shares_list', params = {}, client = a, signer = client) => {
    const challenge = challengeSchema.parse(
      await call({ method: '__challenge', params: { clientId: client.user.key } }),
    );
    const requestId = crypto.randomUUID();
    const proof = sign('sha256', Buffer.from(signedRequest(challenge, requestId, method, params)), {
      key: signer.privateKey,
      dsaEncoding: 'ieee-p1363',
    }).toString('base64');
    return { method, params, requestId, auth: { challenge, proof } };
  };
  return {
    call,
    request,
    a,
    b,
    local,
    config,
    reconnect: () => {
      session = 'bbbbbbbbbbbbbbbb';
      host = integrationChannel(...settings);
    },
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('binds the caller, method, request and profile, rejecting forgeries and replay before dispatch', async () => {
  const { call, request, a, b, config, local } = fixture();
  const valid = await request();
  await expect(call(valid)).resolves.toEqual({
    integration: 'test',
    readOpenArticles: false,
    shares: [],
  });
  await expect(call(valid)).rejects.toThrow(/Expired/);
  await expect(call(await request('saul_shares_list', {}, a, b))).rejects.toThrow(/proof/);
  for (const replacement of [
    { requestId: 'other' },
    { method: 'saul_tabs_list' },
    { params: { forged: true } },
  ])
    await expect(call({ ...(await request()), ...replacement })).rejects.toThrow(/proof/);
  const previous = await request();
  config.profile = crypto.randomUUID();
  await expect(call(previous)).rejects.toThrow(/proof/);
  const queued = await request();
  a.user.enabled = false;
  await expect(call(queued)).rejects.toThrow(/enable/);
  a.user.enabled = true;
  const revoked = await request();
  a.user.revision = crypto.randomUUID();
  await expect(call(revoked)).rejects.toThrow(/enable/);
  local.setAccessLevel.mockRejectedValueOnce(new Error('trusted storage unavailable'));
  await expect(request()).rejects.toThrow(/trusted storage/);
});
it('expires challenges and accepts an existing cursor only with fresh proof on a new session', async () => {
  vi.useFakeTimers();
  const { call, request, a, reconnect } = fixture();
  const { first } = await saveArticle(
    a.user,
    {
      url: 'https://example.org',
      title: 'example',
      text: 'a'.repeat(40000),
      capturedAt: Date.now(),
      coverage: 'test',
      truncated: false,
    },
    true,
  );
  const continuation = () => request('saul_document_read', { cursor: first.cursor });
  const stale = await continuation();
  vi.advanceTimersByTime(30001);
  await expect(call(stale)).rejects.toThrow(/Expired/);
  const oldSession = await continuation();
  reconnect();
  await expect(call(oldSession)).rejects.toThrow(/Expired/);
  await expect(call(await continuation())).resolves.toMatchObject({
    text: 'a'.repeat(40000 - 32768),
  });
});
it('cannot downgrade a paired request or claim board access using a tool name', async () => {
  const { call, request } = fixture();
  for (const [method, params] of [
    ['saul_summary_open', { id: 'saved' }],
    ['saul_summary_status', {}],
    ['saul_tabs_edit', { kind: 'move', tabIds: [1], expected: 'x' }],
    ['saul_tabs_undo', { token: 'undo' }],
  ] as const) {
    await expect(call(await request(method, params))).rejects.toThrow(/not allowed/);
    await expect(handleLocalToolCall(method, params)).rejects.toThrow(/Board authorization/);
  }
  await expect(handleLocalToolCall('saul_shares_list', {})).rejects.toThrow(/Paired/);
  await expect(call(await request('saul_tabs_list'))).rejects.toThrow(/not allowed/);
  await expect(call(await request('saul_page_read', { tabId: 1 }))).rejects.toThrow(/not allowed/);
  for (const params of [
    {},
    { tabId: 3 },
    { tabId: 3, expectedUrl: 'https://fixture.invalid/', documentId: 'old' },
    { cursor: crypto.randomUUID(), shareId: crypto.randomUUID() },
    { shareId: crypto.randomUUID(), tabId: 1 },
  ]) {
    expect(() => validateCall('saul_document_read', params)).toThrow();
  }
});

it('allows a failed activity write but still checks the grant before returning cached text', async () => {
  const { a, local, request, call } = fixture();
  const { shareId } = await saveArticle(
    a.user,
    {
      title: 'article',
      text: 'content',
      url: 'https://example.org/',
      capturedAt: Date.now(),
      truncated: false,
      coverage: 'fixture',
    },
    true,
  );
  const read = () => request('saul_document_read', { shareId });
  local.set.mockRejectedValueOnce(new Error('activity unavailable'));
  await expect(call(await read())).resolves.toMatchObject({ text: 'content' });
  const pending = await read();
  const get = chrome.storage.session.get;
  vi.spyOn(chrome.storage.session, 'get').mockImplementationOnce(async () => {
    a.user.enabled = false;
    return get();
  });
  await expect(call(pending)).rejects.toThrow(/enable/);
});

it('keeps older registrations, local tools, shares and untrusted URLs out of Reading Context', async () => {
  const { call, request } = fixture();
  const query = { url: 'https://example.test/a#b', include: ['annotations'] };
  await expect(call(await request('saul_reading_context', query))).rejects.toThrow(
    /reading permissions/,
  );
  await expect(handleLocalToolCall('saul_reading_context', query)).rejects.toThrow(/Paired/);
  for (const change of [
    { url: 'chrome://settings' },
    { url: 'https://user:pass@example.test/' },
    { include: [] },
    { include: ['calls'] },
    { include: ['annotations', 'annotations'] },
    { shareId: crypto.randomUUID() },
    { grantRevision: crypto.randomUUID() },
  ])
    expect(() => validateCall('saul_reading_context', { ...query, ...change })).toThrow();
});

it('keeps settings separate from article grants and drops results revoked during a read', async () => {
  const settings = structuredClone(DEFAULT_CONFIGURATION);
  settings.openaiCompatible.apiKey = 'forbidden-secret';
  settings.openaiCompatible.baseUrl = 'https://private.invalid';
  settings.chatgptPlan = { accountId: 'private-account', model: 'other' };
  settings.configuration!.recipes.push(asRecipe(sample.action));
  const load = vi.fn(async () => ({ state: 'ready' as const, settings, revision: 'test' }));
  const { call, request, a } = fixture(load);
  a.user.articles = true;
  const read = async (params = {}) => call(await request('saul_settings_read', params));
  await expect(read()).rejects.toThrow(/Read settings/);
  await expect(handleLocalToolCall('saul_settings_read', {})).rejects.toThrow(/Paired/);
  expect(load).not.toHaveBeenCalled();
  a.user.settings = true;
  const inventory = await read();
  expect(inventory).toMatchObject({
    actions: expect.arrayContaining([
      expect.objectContaining({ id: sample.action.id, scope: 'shared' }),
    ]),
    preferences: { minimumMode: true },
  });
  expect(JSON.stringify(inventory)).not.toMatch(
    /forbidden-secret|private.invalid|private-account|apiKey|accountId|baseUrl|List the claims/,
  );
  await expect(read({ actionId: sample.action.id })).resolves.toMatchObject({
    action: { template: sample.action.template, instructions: sample.action.instructions },
  });
  await expect(read({ actionId: 'missing' })).rejects.toThrow(/Unknown Action/);
  load.mockImplementationOnce(async () => {
    a.user.revision = crypto.randomUUID();
    a.user.settings = false;
    return { state: 'ready', settings, revision: 'test' };
  });
  await expect(read()).rejects.toThrow(/enable/);
});

it('requires reviewed edits per pairing and never admits a local write through legacy access', async () => {
  const settings = structuredClone(DEFAULT_CONFIGURATION);
  const load = vi.fn(async () => ({ state: 'ready' as const, settings, revision: 'v1' }));
  const { a, b, call, request } = fixture(load);
  const edit = { kind: 'responseLanguage', value: 'Japanese' };
  const caps = (await call(await request('saul_capabilities'))) as {
    grants: Record<string, boolean>;
  };
  expect(caps.grants).toMatchObject({
    editSharedActions: false,
    editSettings: false,
    library: false,
    organizeLibrary: false,
    runActions: false,
  });
  a.user.settings = b.user.settings = true;
  const { review } = (await call(await request('saul_settings_preview', { edit }))) as {
    review: string;
  };
  expect(settings.responseLanguage).toBeUndefined();
  await expect(call(await request('saul_settings_apply', { edit, review }, b))).rejects.toThrow(
    /Edit Saul settings/,
  );
  await expect(handleLocalToolCall('saul_settings_apply', { edit, review })).rejects.toThrow(
    /Paired/,
  );
  await expect(call(await request('saul_actions_status', { runId: review }))).rejects.toThrow(
    /Run Actions/,
  );
  await expect(call(await request('saul_actions_traces', { runId: review }))).rejects.toThrow(
    /Run Actions/,
  );
  await expect(call(await request('saul_library_traces', { scope: 'reading' }))).rejects.toThrow(
    /Read Library/,
  );
  expect(() => validateCall('saul_library_traces', { scope: 'calls' })).toThrow();
  expect(() => validateCall('saul_actions_traces', { runId: crypto.randomUUID() })).toThrow();
  expect(() =>
    validateCall('saul_library_preview', { edit: { id: 'one', change: 'purge' } }),
  ).toThrow();
  expect(() =>
    validateCall('saul_settings_preview', {
      edit: { kind: 'action', actionId: 'one', patch: { apiKey: 'no' } },
    }),
  ).toThrow();
  expect(() =>
    validateCall('saul_actions_preview', {
      actionId: 'one',
      shareId: crypto.randomUUID(),
      tabId: 1,
      expectedUrl: 'https://example.org',
    }),
  ).toThrow();
});

it('matches all paired operations to grants and rejects a copied or revoked preview before commit', async () => {
  const settings = structuredClone(DEFAULT_CONFIGURATION);
  const state = { state: 'ready' as const, settings, revision: 'v1' };
  const read = vi.fn(async () => state);
  const commit = vi.fn(async () => state);
  const { a, b, call, request } = fixture(read, commit);
  Object.assign(a.user, {
    articles: true,
    settings: true,
    annotations: true,
    explanations: true,
    library: true,
    organizeLibrary: true,
    editSettings: true,
    editSharedActions: true,
    runActions: true,
  });
  Object.assign(b.user, { settings: true, editSettings: true });
  const capabilities = (await call(await request('saul_capabilities'))) as { operations: string[] };
  expect(capabilities.operations.sort()).toEqual(
    TOOLS.map((t) => t.name)
      .filter(pairedOperation)
      .sort(),
  );
  const edit = { kind: 'context', field: 'includePageMetadata', value: false };
  const { review } = (await call(await request('saul_settings_preview', { edit }))) as {
    review: string;
  };
  await expect(call(await request('saul_settings_apply', { edit, review }, b))).rejects.toThrow(
    /changed/,
  );
  read.mockImplementationOnce(async () => {
    a.user.revision = crypto.randomUUID();
    return state;
  });
  await expect(call(await request('saul_settings_apply', { edit, review }))).rejects.toThrow(
    /enable/,
  );
  expect(commit).not.toHaveBeenCalled();
});

it('withholds a saved edit after revocation without suggesting the write was denied', async () => {
  const state = {
    state: 'ready' as const,
    settings: structuredClone(DEFAULT_CONFIGURATION),
    revision: 'v1',
  };
  const commit = vi.fn(async (_revision: string, settings: typeof state.settings) => {
    state.settings = settings;
    a.user.enabled = false;
    return state;
  });
  const { a, call, request } = fixture(async () => state, commit);
  Object.assign(a.user, { settings: true, editSettings: true });
  const edit = { kind: 'responseLanguage', value: 'Japanese' };
  const { review } = (await call(await request('saul_settings_preview', { edit }))) as {
    review: string;
  };
  await expect(call(await request('saul_settings_apply', { edit, review }))).rejects.toThrow(
    /before retrying/,
  );
  expect(state.settings.responseLanguage).toBe('Japanese');
  expect(commit).toHaveBeenCalledTimes(1);
});

it('checks the saved edit after a success reply and never replays an uncertain commit', async () => {
  const settings = structuredClone(DEFAULT_CONFIGURATION);
  const state = { state: 'ready' as const, settings, revision: 'v1' };
  const commit = vi.fn(async () => state);
  const { a, call, request } = fixture(async () => state, commit);
  Object.assign(a.user, { settings: true, editSettings: true });
  const edit = {
    kind: 'action',
    actionId: settings.configuration!.selectedRecipeId,
    patch: { name: 'A local edit' },
  };
  const { review } = (await call(await request('saul_settings_preview', { edit }))) as {
    review: string;
  };
  const apply = async () => call(await request('saul_settings_apply', { edit, review }));
  await expect(apply()).rejects.toThrow(/verify saved settings/);
  commit.mockRejectedValueOnce(new Error('Shared configuration may already be saved'));
  await expect(apply()).rejects.toThrow(/Inspect both/);
  commit.mockRejectedValueOnce(new Error('sensitive endpoint'));
  await expect(apply()).rejects.toThrow(/save not confirmed/);
  expect(commit).toHaveBeenCalledTimes(3);
});
