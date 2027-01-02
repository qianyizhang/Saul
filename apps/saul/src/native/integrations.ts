import { SerialQueue } from '../async';
import { clearPairingRequest, pairingRequest } from './config-transport';
import type { PairingRequest } from '../../shared/protocol/storage-protocol.mts';
import {
  grantKeys,
  grantParents,
  grantRecord,
  pairedGrants,
} from '../../shared/protocol/paired-tools.mts';
import type { SettingsState } from '../settings/contract';
import { previewSettings, applySettings, type CommitSettings } from './settings-edit';
import { articleRun, controlRun, batchId } from './paired-actions';
import { changeLibrary } from './paired-library';
import { inspectSettings, preflightActions } from './settings-inspection';
import { z } from 'zod';
import { isRecord } from '../../shared/model/value.mts';
import {
  authSchema,
  pairing,
  publicKey,
  signedRequest,
  type Challenge,
} from '../../shared/protocol/articles.mts';
import {
  isToolName,
  TOOL_OPERATIONS,
  validateCall,
  type ToolResults,
} from '../../shared/protocol/protocol.mts';
import { workspaceSender } from '../platform/chrome/sender';
import { articleFromTab, currentDocument, articleInventory } from './article-source';
import { listShares, readArticle, saveArticle, sweep } from './article-cache';
import { readToolHistory } from './storage-bridge';
import { shareNotice } from './share-notice';

export const INTEGRATIONS = 'saul_integrations_v1';
const menuPrefix = 'saul-share-';
const sweepAlarm = 'saul-expire-shares';
const initialGrants = grantRecord();
const registration = pairing
  .extend({
    id: z.uuid(),
    revision: z.uuid(),
    enabled: z.boolean(),
    ...pairedGrants.partial().shape,
    articles: pairedGrants.shape.articles,
    last: z.object({ time: z.number(), operation: z.string() }).optional(),
  })
  .transform((entry) => ({ ...initialGrants, ...entry }));
const config = z.object({ profile: z.uuid(), entries: z.array(registration).max(12) });
type Registration = z.infer<typeof registration>;
const settingsAccess = {
  local: {
    create: ['createLocalActions', 'Create local Actions'],
    edit: ['editSettings', 'Edit Saul settings'],
  },
  shared: {
    create: ['createSharedActions', 'Create shared Actions'],
    edit: ['editSharedActions', 'Edit shared Actions'],
  },
} as const;
const action = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('list') }),
  z.strictObject({
    kind: z.literal('pair'),
    code: z.string().max(200),
    requested: z.boolean().optional(),
  }),
  z.strictObject({
    kind: z.literal('change'),
    id: z.uuid(),
    revision: z.uuid(),
    enabled: z.boolean(),
    ...pairedGrants.shape,
  }),
  z.strictObject({ kind: z.literal('remove'), id: z.uuid(), revision: z.uuid() }),
  z.strictObject({
    kind: z.literal('unshare'),
    id: z.uuid(),
    revision: z.uuid(),
    shareId: z.uuid(),
  }),
]);
function bytes(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
async function verificationKey(key: string) {
  const cryptoKey = await crypto.subtle.importKey(
    'spki',
    bytes(key),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  return cryptoKey;
}
async function settings() {
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  const stored = (await chrome.storage.local.get(INTEGRATIONS))[INTEGRATIONS];
  return config.parse(
    stored === undefined ? { profile: crypto.randomUUID(), entries: [] } : stored,
  );
}
const writes = new SerialQueue();
async function inspect() {
  const saved = await settings();
  return Promise.all(
    saved.entries.map(async (entry) => ({ ...entry, shares: await listShares(entry) })),
  );
}
export type IntegrationView = Awaited<ReturnType<typeof inspect>>[number];
export async function checkPairing(): Promise<PairingRequest | null> {
  const result = await chrome.runtime.sendMessage({
    type: INTEGRATIONS,
    request: { kind: 'invitation' },
  });
  if (!result?.success) throw Error('Pairing requests unavailable. Check the storage helper.');
  return result.invitation;
}
export async function manage(request: z.infer<typeof action>): Promise<IntegrationView[]> {
  const result = await chrome.runtime.sendMessage({ type: INTEGRATIONS, request });
  if (!result?.success) throw new Error(result?.error ?? 'Could not read integration settings.');
  return result.entries;
}
async function edit(input: unknown) {
  const command = action.parse(input);
  if (command.kind === 'list') return inspect();
  await writes.run(async () => {
    const state = await settings();
    if (command.kind === 'pair') {
      const [version, name, key, ...rest] = command.code.trim().split('.');
      const pair = pairing.safeParse({ name, key });
      if (version !== 'saul1' || rest.length || !pair.success)
        throw new Error('Paste the full public code from saul pair.');
      await verificationKey(pair.data.key);
      await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
      if (state.entries.some((entry) => entry.name === name || entry.key === key))
        throw new Error('Already paired. Choose another name or remove the existing pairing.');
      if (state.entries.length >= 12)
        throw new Error('Remove an integration before pairing another.');
      if (command.requested && (await pairingRequest())?.code !== command.code)
        throw Error('Pairing request expired or changed. Check again.');
      state.entries.push(
        registration.parse({
          ...pair.data,
          id: crypto.randomUUID(),
          revision: crypto.randomUUID(),
          enabled: true,
          articles: false,
        }),
      );
    } else {
      const entry = state.entries.find(
        (item) => item.id === command.id && item.revision === command.revision,
      );
      if (!entry) throw new Error('Integration changed. Refresh Settings.');
      if (command.kind === 'unshare') return sweep({ owner: entry.id, shareId: command.shareId });
      if (command.kind === 'remove') state.entries = state.entries.filter((item) => item !== entry);
      else {
        const grants = pairedGrants.parse(command);
        for (const key of grantKeys) {
          const parent = grantParents[key];
          if (parent && !grants[parent]) grants[key] = false;
        }
        Object.assign(entry, grants, { revision: crypto.randomUUID(), enabled: command.enabled });
      }
    }
    await chrome.storage.local.set({ [INTEGRATIONS]: state });
    if (command.kind === 'pair') {
      // The pairing is saved. A newer request or unavailable helper must not undo success.
      if (command.requested) await clearPairingRequest(command.code).catch(() => undefined);
    } else await sweep({ owner: command.id });
  });
  return inspect();
}
async function active(clientId: string, revision?: string) {
  const state = await settings();
  const entry = state.entries.find(
    (item) => item.enabled && item.key === clientId && (!revision || revision === item.revision),
  );
  if (!entry) throw new Error('Pair this integration and enable it in Saul Settings.');
  return { state, entry };
}
async function activity(user: Registration, operation: string) {
  await writes.run(async () => {
    const { state, entry } = await active(user.key, user.revision);
    // The grant check above must succeed. Last activity is informational.
    entry.last = { time: Date.now(), operation };
    await chrome.storage.local.set({ [INTEGRATIONS]: state }).catch(() => undefined);
  });
}
export function integrationChannel(
  readSettings?: () => Promise<SettingsState>,
  commit?: CommitSettings,
) {
  const read = async () => {
    const current = await readSettings?.().catch(() => undefined);
    if (current?.state !== 'ready')
      throw Error('Settings unavailable. Open Saul Settings to review setup.');
    return current;
  };
  const challenges = new Map<string, { expires: number; client: string; revision: string }>();
  return async (session: string, message: Record<string, unknown>) => {
    const { method, params } = message;
    if (method === '__challenge' && isRecord(params)) {
      const { state, entry } = await active(publicKey.parse(params.clientId));
      const nonce = crypto.randomUUID();
      if (challenges.size >= 64) challenges.delete(challenges.keys().next().value!);
      challenges.set(nonce, {
        expires: Date.now() + 30000,
        client: entry.key,
        revision: entry.revision,
      });
      return {
        session,
        profile: state.profile,
        revision: entry.revision,
        clientId: entry.key,
        nonce,
      } satisfies Challenge;
    }
    const { challenge: c, proof } = authSchema.parse(message.auth);
    const issued = challenges.get(c.nonce);
    challenges.delete(c.nonce);
    if (
      !issued ||
      issued.client !== c.clientId ||
      issued.revision !== c.revision ||
      issued.expires <= Date.now() ||
      c.session !== session ||
      typeof method !== 'string' ||
      typeof message.requestId !== 'string'
    )
      throw new Error('Expired integration challenge.');
    const { state, entry } = await active(c.clientId, c.revision);
    if (
      c.profile !== state.profile ||
      !(await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        await verificationKey(entry.key),
        bytes(proof),
        new TextEncoder().encode(signedRequest(c, message.requestId, method, params)),
      ))
    )
      throw new Error('Invalid integration proof.');
    const check = async () => {
      await active(entry.key, entry.revision);
    };
    const capture = async (tabId: number, url: string) => {
      if (!entry.articles) throw Error('Allow open articles in Saul Settings.');
      const doc = await currentDocument(tabId, url);
      const article = await articleFromTab(tabId, url, doc);
      return writes.run(async () => {
        await check();
        return saveArticle(entry, article, false);
      });
    };
    let result;
    let activityLabel: string;
    if (method === 'saul_capabilities') {
      activityLabel = 'Checked access';
      validateCall(method, params);
      const grants = pairedGrants.parse(entry);
      const canChangeSettings =
        grants.settings && grantKeys.some((k) => grantParents[k] === 'settings' && grants[k]);
      result = {
        integration: entry.name,
        grants,
        operations: [
          'saul_status',
          'saul_sessions',
          'saul_capabilities',
          'saul_preflight',
          'saul_shares_list',
          'saul_document_read',
          ...(grants.articles ? ['saul_tabs_list'] : []),
          ...(grants.annotations || grants.explanations ? ['saul_reading_context'] : []),
          ...(grants.settings ? ['saul_settings_read', 'saul_settings_preview'] : []),
          ...(canChangeSettings ? ['saul_settings_apply'] : []),
          ...(grants.library
            ? [
                'saul_library_list',
                'saul_library_traces',
                'saul_library_read',
                'saul_library_preview',
              ]
            : []),
          ...(grants.library && grants.organizeLibrary ? ['saul_library_apply'] : []),
          ...(grants.runActions
            ? [
                'saul_actions_preview',
                'saul_actions_run',
                'saul_actions_traces',
                'saul_actions_status',
                'saul_actions_stop',
              ]
            : []),
        ],
      } satisfies ToolResults['saul_capabilities'];
    } else if (method === 'saul_preflight') {
      validateCall(method, params);
      activityLabel = 'Checked readiness';
      result = {
        integration: entry.name,
        grants: pairedGrants.parse(entry),
        ...(entry.settings && { actions: preflightActions((await read()).settings) }),
      } satisfies ToolResults['saul_preflight'];
    } else if (method === 'saul_settings_read') {
      const { actionId } = validateCall(method, params);
      if (!entry.settings)
        throw new Error('Enable Read settings and prompts for this pairing in Saul Settings.');
      activityLabel = 'Read settings';
      result = await inspectSettings((await read()).settings, actionId);
    } else if (method === 'saul_settings_preview' || method === 'saul_settings_apply') {
      if (!entry.settings) throw Error('Enable Read settings and prompts for this pairing.');
      const args = validateCall(method, params);
      const current = await read();
      const plan = await previewSettings(current, args.edit, entry.revision);
      if ('review' in args) {
        const scope = plan.preview.scope;
        const create = args.edit.kind === 'createAction';
        const [grant, label] = settingsAccess[scope][create ? 'create' : 'edit'];
        if (!entry[grant] || !commit) throw Error('Enable ' + label + '.');
        await check();
        result = await applySettings(current, args.edit, plan, args.review, commit, read);
        activityLabel = create
          ? 'Created ' + scope + ' Action'
          : scope === 'shared'
            ? 'Edited shared Action'
            : 'Edited Saul settings';
      } else {
        result = plan.preview;
        activityLabel = 'Previewed settings';
      }
    } else if (method === 'saul_library_traces') {
      if (!entry.library) throw Error('Enable Read Library.');
      const { session, ...payload } = validateCall(method, params);
      void session;
      result = await readToolHistory({ type: 'DB_TOOL_TRACES', payload });
      activityLabel = 'Read Library traces';
    } else if (method === 'saul_actions_traces') {
      if (!entry.runActions) throw Error('Enable Run Actions.');
      const { session, runId, ...page } = validateCall(method, params);
      void session;
      await check();
      const id = await batchId(entry, runId);
      const traces = (await readToolHistory({
        type: 'DB_TOOL_TRACES',
        payload: { runId: id, ...page },
      })) as ToolResults['saul_actions_traces'];
      result = {
        ...traces,
        events: traces.events.map((event) => ({ ...event, traceId: runId, runId })),
      };
      activityLabel = 'Read Action traces';
    } else if (method === 'saul_library_list' || method === 'saul_library_read') {
      if (!entry.library) throw Error('Enable Read Library.');
      if (method === 'saul_library_list') {
        const { session, ...payload } = validateCall(method, params);
        void session;
        result = await readToolHistory({ type: 'DB_TOOL_LIBRARY_LIST', payload });
      } else {
        const { session, ...payload } = validateCall(method, params);
        void session;
        result = await readToolHistory({ type: 'DB_TOOL_HISTORY_READ', payload });
      }
      activityLabel = 'Read Library';
    } else if (method === 'saul_library_preview' || method === 'saul_library_apply') {
      if (!entry.library) throw Error('Enable Read Library.');
      const args = validateCall(method, params);
      if ('review' in args && !entry.organizeLibrary) throw Error('Enable Organize Library.');
      result = await changeLibrary(
        args.edit,
        entry.revision,
        'review' in args ? args.review : undefined,
        check,
      );
      activityLabel = 'review' in args ? 'Organized Library' : 'Previewed Library change';
    } else if (method === 'saul_actions_preview' || method === 'saul_actions_run') {
      if (!entry.runActions) throw Error('Enable Run Actions.');
      const args = validateCall(method, params);
      const captureId =
        'captureId' in args
          ? args.captureId
          : (args.shareId ?? (await capture(args.tabId!, args.expectedUrl!)).shareId);
      result = await articleRun(
        entry,
        args.actionId,
        captureId,
        'review' in args ? args.review : undefined,
        read,
        check,
      );
      activityLabel = 'review' in args ? 'Ran Action' : 'Previewed Action';
    } else if (method === 'saul_actions_status' || method === 'saul_actions_stop') {
      if (!entry.runActions) throw Error('Enable Run Actions.');
      const { runId } = validateCall(method, params);
      await check();
      result = await controlRun(entry, runId, method === 'saul_actions_stop');
      activityLabel = method === 'saul_actions_stop' ? 'Stopped Action' : 'Checked Action';
    } else if (method === 'saul_shares_list') {
      activityLabel = 'Checked shares';
      validateCall(method, params);
      result = {
        integration: entry.name,
        readOpenArticles: entry.articles,
        shares: await listShares(entry),
      };
    } else if (method === 'saul_reading_context') {
      activityLabel = 'Read saved context';
      const { url, include, cursor } = validateCall(method, params);
      if (!include.every((collection) => entry[collection]))
        throw new Error('Enable the requested reading permissions in Saul Settings.');
      result = await readToolHistory({
        type: 'DB_TOOL_READING_CONTEXT',
        payload: { url, include, ...(cursor && { cursor }), grantRevision: entry.revision },
      });
    } else if (method === 'saul_document_read') {
      activityLabel = 'Read article';
      const ref = validateCall(method, params);
      if (ref.tabId !== undefined) {
        result = (await capture(ref.tabId, ref.expectedUrl!)).first;
      } else result = await readArticle(entry, ref);
    } else if (method === 'saul_tabs_list' && entry.articles) {
      activityLabel = 'Listed web tabs';
      result = await articleInventory(validateCall(method, params));
    } else throw new Error('Operation not allowed for this integration.');
    try {
      await activity(entry, activityLabel);
    } catch (cause) {
      if (isToolName(method) && TOOL_OPERATIONS[method].access === 'paired-write')
        throw Error(
          'Access could not be confirmed after the operation. Check the result in Saul before retrying.',
          { cause },
        );
      throw cause;
    }
    return result;
  };
}

async function share(id: string, tab: chrome.tabs.Tab, url: string) {
  const tabId = tab.id;
  if (tabId === undefined) return;
  let doc: string | undefined;
  let user: Registration;
  let shareId: string;
  try {
    if (tab.incognito || tab.url !== url) throw new Error('Choose a regular article tab.');
    doc = await currentDocument(tabId, url);
    const entry = (await settings()).entries.find((item) => item.id === id && item.enabled);
    if (!entry) throw new Error('Integration disabled.');
    user = entry;
    const article = await articleFromTab(tabId, url, doc);
    const saved = await writes.run(async () => {
      await active(user.key, user.revision);
      return saveArticle(user, article, true);
    });
    shareId = saved.shareId;
  } catch {
    if (doc) await shareNotice(tabId, doc, url, 'failed');
    return;
  }
  // A failed activity write or missing page must not turn a committed share into a failure.
  void activity(user, 'Shared article').catch(() => undefined);
  if (!(await shareNotice(tabId, doc, url, 'shared', user.name))) return;
  try {
    await sweep({ owner: id, shareId });
  } catch {
    await shareNotice(tabId, doc, url, 'uncertain');
    return;
  }
  void activity(user, 'Stopped sharing').catch(() => undefined);
  await shareNotice(tabId, doc, url, 'stopped', user.name);
}
export function initIntegrations(setEnabled: (value: boolean) => void) {
  let menus: Promise<void> = Promise.resolve();
  let known: string[] = [];
  const refresh = () => {
    menus = menus
      .then(async () => {
        const enabled = (await settings()).entries.filter((entry) => entry.enabled);
        setEnabled(enabled.length > 0);
        if (enabled.length) void chrome.alarms.create(sweepAlarm, { periodInMinutes: 1 });
        else void chrome.alarms.clear(sweepAlarm);
        const ids = enabled.map((item) => menuPrefix + item.id);
        for (const id of known)
          if (!ids.includes(id)) await chrome.contextMenus.remove(id).catch(() => undefined);
        known = ids;
        for (const user of enabled) {
          const id = menuPrefix + user.id;
          const options: chrome.contextMenus.CreateProperties = {
            title: 'Share article with ' + user.name,
            contexts: ['page', 'selection'],
            documentUrlPatterns: ['https://*/*', 'http://*/*'],
          };
          await chrome.contextMenus
            .update(id, options)
            .catch(() => chrome.contextMenus.create({ id, ...options }));
        }
      })
      .catch(() => setEnabled(false));
  };
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    if (!isRecord(message) || message.type !== INTEGRATIONS) return false;
    if (!workspaceSender(sender)) {
      reply({ success: false, error: 'Extension pages only' });
      return false;
    }
    if (isRecord(message.request) && message.request.kind === 'invitation') {
      void pairingRequest().then(
        (invitation) => reply({ success: true, invitation }),
        () => reply({ success: false }),
      );
      return true;
    }
    void edit(message.request).then(
      (entries) => reply({ success: true, entries }),
      (error) => reply({ success: false, error: String(error) }),
    );
    return true;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[INTEGRATIONS];
    if (area !== 'local' || !change) return;
    const enabled = (value: unknown) =>
      config
        .safeParse(value)
        .data?.entries.filter((e) => e.enabled)
        .map((e) => e.id)
        .join();
    if (enabled(change.oldValue) !== enabled(change.newValue)) refresh();
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const menu = String(info.menuItemId);
    if (!menu.startsWith(menuPrefix) || !tab) return;
    void share(menu.slice(menuPrefix.length), tab, info.pageUrl ?? '').catch(() => undefined);
  });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === sweepAlarm) void sweep().catch(() => undefined);
  });
  void sweep().catch(() => undefined);
  refresh();
  return refresh;
}
