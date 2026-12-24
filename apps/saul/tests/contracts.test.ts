import { readFileSync } from 'node:fs';
import { expect, it, vi, afterEach } from 'vitest';
import {
  CLI_COMMANDS,
  TOOLS,
  TRANSPORT_TOOLS,
  validateCall,
  type ToolArgs,
  type ToolName,
} from '../shared/protocol/protocol.mts';
import { validateReading } from '../src/reading/contract';
import { sourcePage, workspaceSender, backgroundSender } from '../src/platform/chrome/sender';
import { validateWorkspace } from '../src/contracts/workspace';
import { validateActionModule } from '../shared/protocol/action-protocol.mts';
import { validateCredentialEvent } from '../shared/protocol/credentials-contract.mts';
import { validConnectionCatalog } from '../shared/protocol/connections-contract.mts';
import { validateSharedPresets } from '../shared/protocol/shared-presets-contract.mts';

it('rejects coercible enum values at the action, preset, catalog and credential interfaces', () => {
  for (const invalid of [(text: string) => [text], () => ({}), () => null, () => 0]) {
    expect(() =>
      validateActionModule({
        contractVersion: 1,
        name: 'Example',
        description: '',
        language: invalid('typescript'),
        source: 'export default () => "reply";',
      }),
    ).toThrow();
    expect(() =>
      validateSharedPresets([
        {
          id: 'fceceeba-edcf-473d-a270-d88f36fabc00',
          name: 'Draw',
          model: 'image',
          effort: '',
          fast: false,
          capability: invalid('draw'),
        },
      ]),
    ).toThrow();
    expect(
      validConnectionCatalog({
        fetchedAt: 1,
        models: [
          { id: 'm', name: 'M', capabilities: [invalid('write')], efforts: [], defaultEffort: '' },
        ],
      }),
    ).toBe(false);
    expect(() =>
      validateCredentialEvent({
        type: 'activity',
        phase: invalid('thinking'),
      }),
    ).toThrow();
    expect(() =>
      validateCredentialEvent({
        type: 'result',
        models: [
          {
            slug: 'm',
            display_name: 'M',
            defaultReasoningEffort: '',
            isDefault: false,
            fastTier: invalid('fast'),
            supportedReasoningEfforts: [],
          },
        ],
      }),
    ).toThrow();
  }
});
it('accepts the shared settings, Library and run examples on both sibling CLIs', () => {
  const cases = JSON.parse(
    readFileSync(
      new URL('../../../contracts/fixtures/agent-operations.json', import.meta.url),
      'utf8',
    ),
  ) as { command: string; input: unknown; reject?: boolean }[];
  for (const example of cases) {
    const invoke = () => validateCall(CLI_COMMANDS[example.command]!, example.input);
    if (example.reject) expect(invoke).toThrow();
    else expect(invoke()).toEqual(example.input);
  }
});
const fields = {
  saul_reading_context: ['session', 'url', 'include', 'cursor'],
  saul_capabilities: ['session'],
  saul_preflight: ['session'],
  saul_settings_read: ['session', 'actionId'],
  saul_settings_preview: ['session', 'edit'],
  saul_settings_apply: ['session', 'edit', 'review'],
  saul_library_list: ['session', 'query', 'bookmarksOnly', 'deleted', 'id', 'limit', 'cursor'],
  saul_library_read: ['session', 'id', 'cursor', 'textCursor'],
  saul_library_preview: ['session', 'edit'],
  saul_library_apply: ['session', 'edit', 'review'],
  saul_actions_preview: ['session', 'actionId', 'shareId', 'tabId', 'expectedUrl'],
  saul_actions_run: ['session', 'actionId', 'captureId', 'review'],
  saul_actions_status: ['session', 'runId'],
  saul_actions_stop: ['session', 'runId'],
  saul_shares_list: ['session'],
  saul_document_read: ['session', 'shareId', 'cursor', 'tabId', 'expectedUrl'],
  saul_history_search: ['session', 'query', 'limit', 'cursor'],
  saul_history_read: ['session', 'id', 'cursor', 'textCursor'],
  saul_annotations: ['session', 'scope', 'author', 'operation'],
  saul_tabs_edit: [
    'session',
    'kind',
    'expected',
    'tabIds',
    'windowId',
    'beforeTabId',
    'groupId',
    'title',
  ],
  saul_tabs_undo: ['session', 'token'],
  saul_summary_open: ['session', 'tabIds', 'id'],
  saul_summary_status: ['session'],
  saul_windows_label: ['session', 'windows', 'dryRun'],
  saul_tabs_close_duplicates: ['session', 'duplicates', 'dryRun'],
  saul_windows_create: ['session', 'tabIds', 'focused', 'dryRun'],
  saul_page_read: ['session', 'tabId'],
  saul_page_act: [
    'session',
    'tabId',
    'documentId',
    'snapshotId',
    'elementId',
    'action',
    'value',
    'dryRun',
  ],
  saul_page_navigate: ['session', 'tabId', 'expectedUrl', 'url', 'dryRun'],
  saul_status: [],
  saul_sessions: [],
  saul_tabs_list: ['session', 'windowId'],
  saul_tabs_sort: ['session', 'windowId', 'by', 'descending', 'dryRun'],
  saul_tabs_group: ['session', 'tabIds', 'groupId', 'title', 'color', 'collapsed', 'dryRun'],
  saul_tabs_ungroup: ['session', 'tabIds', 'dryRun'],
  saul_tabs_move: ['session', 'tabIds', 'windowId', 'index', 'dryRun'],
  saul_groups_update: ['session', 'groupId', 'title', 'color', 'collapsed', 'dryRun'],
} as const satisfies { [K in ToolName]: readonly (keyof ToolArgs[K])[] };
const complete: {
  [K in ToolName]: K extends 'saul_sessions' | 'saul_status'
    ? true
    : Exclude<keyof ToolArgs[K], (typeof fields)[K][number]> extends never
      ? true
      : never;
} = {
  saul_reading_context: true,
  saul_capabilities: true,
  saul_preflight: true,
  saul_settings_read: true,
  saul_settings_preview: true,
  saul_settings_apply: true,
  saul_library_list: true,
  saul_library_read: true,
  saul_library_preview: true,
  saul_library_apply: true,
  saul_actions_preview: true,
  saul_actions_run: true,
  saul_actions_status: true,
  saul_actions_stop: true,
  saul_shares_list: true,
  saul_document_read: true,
  saul_history_search: true,
  saul_history_read: true,
  saul_annotations: true,
  saul_tabs_edit: true,
  saul_tabs_undo: true,
  saul_summary_open: true,
  saul_summary_status: true,
  saul_windows_label: true,
  saul_tabs_close_duplicates: true,
  saul_windows_create: true,
  saul_page_read: true,
  saul_page_act: true,
  saul_page_navigate: true,
  saul_status: true,
  saul_sessions: true,
  saul_tabs_list: true,
  saul_tabs_sort: true,
  saul_tabs_group: true,
  saul_tabs_ungroup: true,
  saul_tabs_move: true,
  saul_groups_update: true,
};
const samples = {
  saul_document_read: { tabId: 1, expectedUrl: 'https://example.com/' },
  saul_reading_context: { url: 'https://example.test/', include: ['annotations'] },
  saul_capabilities: {},
  saul_preflight: {},
  saul_settings_read: {},
  saul_settings_preview: { edit: { kind: 'responseLanguage', value: 'French' } },
  saul_settings_apply: {
    edit: { kind: 'responseLanguage', value: 'French' },
    review: 'a'.repeat(64),
  },
  saul_library_list: {},
  saul_library_read: { id: 'record' },
  saul_library_preview: { edit: { id: 'record', change: 'bookmark' } },
  saul_library_apply: { edit: { id: 'record', change: 'bookmark' }, review: 'a'.repeat(64) },
  saul_actions_preview: { actionId: 'test', tabId: 1, expectedUrl: 'https://example.com/' },
  saul_actions_run: { actionId: 'test', captureId: crypto.randomUUID(), review: 'a'.repeat(64) },
  saul_actions_status: { runId: 'a'.repeat(64) },
  saul_actions_stop: { runId: 'a'.repeat(64) },
  saul_shares_list: {},
  saul_history_search: { query: 'topic' },
  saul_history_read: { id: 'record' },
  saul_annotations: {
    scope: { urls: ['https://example.com/'], ids: [] },
    author: { kind: 'agent', name: 'Test' },
    operation: { action: 'list', url: 'https://example.com/', filter: 'open', offset: 0 },
  },
  saul_tabs_edit: { kind: 'move', expected: '{}', tabIds: [1], windowId: 2 },
  saul_tabs_undo: { token: 'undo' },
  saul_summary_open: { tabIds: [1] },
  saul_summary_status: {},
  saul_windows_label: { windows: [{ windowId: 1, title: 'Reading' }] },
  saul_tabs_close_duplicates: {
    duplicates: [{ tabId: 2, keepTabId: 1, url: 'https://example.com/' }],
  },
  saul_windows_create: { tabIds: [1] },
  saul_page_read: { tabId: 1 },
  saul_page_act: {
    tabId: 1,
    documentId: 'doc',
    snapshotId: 'snapshot',
    elementId: 0,
    action: 'click',
  },
  saul_page_navigate: {
    tabId: 1,
    expectedUrl: 'https://example.com/',
    url: 'https://example.com/next',
  },
  saul_status: {},
  saul_sessions: {},
  saul_tabs_list: {},
  saul_tabs_sort: { windowId: 1, by: 'title' },
  saul_tabs_group: { tabIds: [1] },
  saul_tabs_ungroup: { tabIds: [1] },
  saul_tabs_move: { tabIds: [1], windowId: 2, index: -1 },
  saul_groups_update: { groupId: 1, title: 'Hello' },
} satisfies ToolArgs;
it('native declarations and executable schema cover the same tool and argument names', () => {
  expect(TRANSPORT_TOOLS.map((t) => t.name).sort()).toEqual(Object.keys(complete).sort());
  expect(Object.values(CLI_COMMANDS).sort()).toEqual(TOOLS.map((tool) => tool.name).sort());
  expect(new Set(Object.keys(CLI_COMMANDS)).size).toBe(TOOLS.length);
  for (const tool of TRANSPORT_TOOLS) {
    expect(Object.keys(tool.inputSchema.properties || {}).sort()).toEqual(
      [...fields[tool.name]].sort(),
    );
    expect(validateCall(tool.name, samples[tool.name])).toEqual(samples[tool.name]);
    expect(() => validateCall(tool.name, { ...samples[tool.name], unknown: true })).toThrow();
  }
});
afterEach(() => vi.unstubAllGlobals());
it('separates source pages, workspace and background capabilities', () => {
  vi.stubGlobal('chrome', {
    runtime: { id: 'test', getURL: (path: string) => 'chrome-extension://test/' + path },
  });
  const page = {
    id: 'test',
    url: 'https://example.test/a?doc=1#route',
    tab: { id: 1, url: 'https://example.test/a?doc=1#route' },
    frameId: 0,
  } as chrome.runtime.MessageSender;
  expect(sourcePage(page)).toBe(page.url);
  expect(
    sourcePage({ ...page, tab: { ...page.tab!, url: 'https://example.test/new#route' } }),
  ).toBe('https://example.test/new#route');
  expect(() =>
    sourcePage({ ...page, tab: { ...page.tab!, url: 'https://other.test/' } }),
  ).toThrow();
  expect(workspaceSender(page)).toBe(false);
  expect(backgroundSender(page)).toBe(false);
  expect(() => sourcePage({ ...page, frameId: 1 })).toThrow();
  expect(() => sourcePage({ ...page, id: 'other' })).toThrow();
  expect(workspaceSender({ id: 'test', url: 'chrome-extension://test/library.html#history' })).toBe(
    true,
  );
  expect(workspaceSender({ id: 'test', url: 'chrome-extension://test/untrusted.html' })).toBe(
    false,
  );
  expect(backgroundSender({ id: 'test', url: 'chrome-extension://test/background.js' })).toBe(true);
  expect(backgroundSender({ id: 'test', url: 'chrome-extension://test/popup.html' })).toBe(false);
});
it('rejects malformed requests and raw job writes from the workspace', () => {
  expect(() => validateReading({ action: 'mute-errors', muted: true })).not.toThrow();
  expect(() => validateReading({ action: 'mute-errors', muted: 'true' })).toThrow();
  expect(() =>
    validateReading({ action: 'bookmark', selectionId: 'id', bookmarked: 'yes' }),
  ).toThrow();
  expect(() =>
    validateReading({ action: 'regenerate', submissionId: 's', selectionId: 'id' }),
  ).not.toThrow();
  expect(() => validateWorkspace({ type: 'DB_SUBMIT', payload: {} })).toThrow();
  expect(() =>
    validateWorkspace({ type: 'DB_HISTORY_PAGE', payload: { limit: Infinity } }),
  ).toThrow();
  expect(() =>
    validateWorkspace({ type: 'DB_HISTORY_PAGE', payload: { searchQuery: 'term' } }),
  ).not.toThrow();
});
