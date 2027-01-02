import { expect, expectTypeOf, it } from 'vitest';
import {
  TOOL_OPERATIONS,
  TOOLS,
  TRANSPORT_TOOLS,
  validateCall,
  type ToolArgs,
  type ToolResults,
} from '../shared/protocol/protocol.mts';
import { validateToolResult } from '../shared/protocol/results.mts';
import { appRequest } from '../shared/protocol/app-protocol.mts';

const review = 'a'.repeat(64);
const change = { subject: 'Action', scope: 'local' as const, changes: [] };
const entry = {
  id: 'one',
  source: 'saul',
  createdAt: 1,
  title: 'Page',
  excerpt: 'Quote',
  bookmarked: false,
  deleted: false,
  revision: 1,
} as const;
const run = { runId: review, status: 'queued' };
const group = { id: 2, windowId: 1, color: 'blue' as const, collapsed: false };
const snapshot = { windows: [{ id: 1, focused: true }], tabs: [], groups: [group] };
// Independent wire examples retained across the refactor, not generated from its schemas.
const grants = {
  articles: false,
  annotations: false,
  explanations: false,
  settings: false,
  createLocalActions: false,
  createSharedActions: false,
  editSettings: false,
  editSharedActions: false,
  library: false,
  organizeLibrary: false,
  runActions: false,
};
const replies = {
  saul_history_trace_overview: { traces: [], more: false },
  saul_history_call: { runId: review, page: 0, status: 'completed' },
  saul_library_traces: { events: [], more: false },
  saul_actions_traces: { events: [], more: false },
  saul_history_traces: { events: [], more: false },
  saul_history_search: { items: [] },
  saul_history_read: {
    id: 'r',
    source: 'saul',
    attemptId: 'a',
    createdAt: 1,
    status: 'completed',
    prompt: 'q',
    answer: 'a',
  },
  saul_annotations: { records: [] },
  saul_windows_label: { dryRun: true, windows: [{ windowId: 1, title: '' }] },
  saul_tabs_close_duplicates: { dryRun: true, tabIds: [] },
  saul_windows_create: { dryRun: true, tabIds: [] },
  saul_page_read: {
    url: '',
    title: '',
    text: '',
    snapshotId: '',
    documentId: '',
    truncated: false,
    elementsTruncated: false,
    elements: [{ elementId: 0, tag: '', label: '', type: '' }],
  },
  saul_page_act: { dryRun: true, action: 'click', elementId: 0, url: '' },
  saul_page_navigate: { dryRun: true, tabId: 1, url: '' },
  saul_status: { connected: true, sessionCount: 1 },
  saul_sessions: { sessions: [{ session: '', extensionId: '', pid: 1, connectedAt: '' }] },
  saul_tabs_list: snapshot,
  saul_tabs_sort: { dryRun: true, tabIds: [], windowId: 1 },
  saul_tabs_group: { dryRun: true, tabIds: [], windowId: 1 },
  saul_tabs_ungroup: { dryRun: true, tabIds: [] },
  saul_tabs_move: { dryRun: true, tabIds: [], windowId: 1, index: -1 },
  saul_groups_update: { dryRun: true, before: group, group },
  saul_reading_context: { url: 'https://example.test/', evidence: 'saved', annotations: [] },
  saul_preflight: { integration: 'test', grants },
  saul_capabilities: {
    integration: 'test',
    grants: { ...grants, settings: true },
    operations: ['saul_settings_read'],
  },
  saul_settings_preview: { ...change, review },
  saul_settings_apply: { ...change, saved: true },
  saul_library_list: { items: [entry] },
  saul_library_read: {
    id: 'one',
    source: 'ez',
    attemptId: 'one',
    createdAt: 1,
    status: 'completed',
    prompt: '',
    answer: '',
  },
  saul_library_preview: { item: entry, change: 'bookmark', review },
  saul_library_apply: entry,
  saul_actions_preview: {
    review,
    actionName: 'One',
    modelPreset: 'lite',
    model: 'model',
    source: { title: 'Page', url: '', capturedAt: 1, expiresAt: 2, coverage: '', truncated: false },
    destination: 'Calls',
    actionId: 'x',
    captureId: crypto.randomUUID(),
  },
  saul_actions_run: run,
  saul_actions_stop: run,
  saul_actions_status: run,
  saul_settings_read: {
    action: {
      id: 'one',
      name: 'One',
      scope: 'local',
      capability: 'write',
      target: { kind: 'model', presetId: 'preset' },
      presetAvailable: true,
      instructions: '',
      template: '{{text}}',
    },
  },
  saul_shares_list: { integration: 'test', readOpenArticles: false, shares: [] },
  saul_document_read: {
    url: '',
    title: '',
    text: '',
    capturedAt: 1,
    expiresAt: 2,
    truncated: false,
    coverage: '',
  },
  saul_tabs_edit: { snapshot, message: '' },
  saul_tabs_undo: { snapshot, message: '' },
  saul_summary_open: { id: '' },
  saul_summary_status: null,
} satisfies ToolResults;

it('checks every operation result without stripping browser extension metadata', () => {
  expectTypeOf<ToolArgs['saul_sessions']>().toEqualTypeOf<Record<string, never>>();
  expectTypeOf<ToolArgs['saul_status']>().toEqualTypeOf<Record<string, never>>();
  expect(Object.keys(TOOL_OPERATIONS).sort()).toEqual(Object.keys(replies).sort());
  for (const name of Object.keys(replies) as (keyof typeof replies)[]) {
    const value = replies[name];
    expect(validateToolResult(name, value)).toBe(value);
    expect(() => validateToolResult(name, { malformed: true })).toThrow('Invalid browser result');
    if (name !== 'saul_annotations' && value !== null) {
      const extended = { ...value, futureMetadata: { keep: true } };
      if (
        name.startsWith('saul_settings_') ||
        name.startsWith('saul_actions_') ||
        (name.startsWith('saul_library_') && name !== 'saul_library_read') ||
        name === 'saul_history_call' ||
        name === 'saul_history_trace_overview' ||
        name === 'saul_history_traces' ||
        name === 'saul_preflight' ||
        name === 'saul_capabilities'
      ) {
        // Traces and paired settings expose only their declared projections.
        expect(() => validateToolResult(name, extended)).toThrow('Invalid browser result');
      } else expect(validateToolResult(name, extended)).toBe(extended);
      for (const key of Object.keys(value))
        expect(() => validateToolResult(name, { ...value, [key]: null }), `${name}.${key}`).toThrow(
          'Invalid browser result',
        );
    }
  }
});

it('preserves optional, nullable and safe-integer result semantics', () => {
  expect(validateToolResult('saul_summary_status', null)).toBeNull();
  expect(() => validateToolResult('saul_summary_status', undefined)).toThrow();
  const optional = { dryRun: false, tabIds: [], windowId: undefined };
  expect(validateToolResult('saul_windows_create', optional)).toBe(optional);
  expect(() =>
    validateToolResult('saul_windows_create', { ...optional, windowId: null }),
  ).toThrow();
  expect(
    validateToolResult('saul_tabs_group', {
      dryRun: true,
      tabIds: [],
      windowId: 1,
      color: 'future-color',
    }).color,
  ).toBe('future-color');
  for (const id of [1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN])
    expect(() =>
      validateToolResult('saul_page_navigate', { dryRun: false, tabId: id, url: '' }),
    ).toThrow();
});

it('preserves argument bounds, duplicate checks and absence without injecting defaults', () => {
  expect(validateCall('saul_tabs_group', { tabIds: [0, Number.MAX_SAFE_INTEGER] })).toEqual({
    tabIds: [0, Number.MAX_SAFE_INTEGER],
  });
  expect(validateCall('saul_tabs_move', { tabIds: [1], windowId: 1, index: -1 })).toEqual({
    tabIds: [1],
    windowId: 1,
    index: -1,
  });
  for (const args of [
    { tabIds: [] },
    { tabIds: [1, 1] },
    { tabIds: [Number.MAX_SAFE_INTEGER + 1] },
    { tabIds: Array.from({ length: 1001 }, (_, i) => i) },
    { tabIds: [1], title: 'x'.repeat(201) },
    { tabIds: [1], color: 'unknown' },
    { tabIds: [1], dryRun: undefined },
    { tabIds: [1], dryRun: null },
    { tabIds: [1], session: 'wrong' },
    { tabIds: [1], extra: true },
  ])
    expect(() => validateCall('saul_tabs_group', args)).toThrow();
  const normalized = validateCall('saul_annotations', {
    session: undefined,
    scope: { ids: ['one'] },
    author: { kind: 'agent', name: 'Fixture' },
    operation: { action: 'read', id: 'one' },
  });
  expect(normalized).toEqual({
    scope: { ids: ['one'], urls: [] },
    author: { kind: 'agent', name: 'Fixture' },
    operation: { action: 'read', id: 'one', image: false },
  });
  expect(() => validateCall('saul_tabs_list', { windowId: -1 })).toThrow();
  expect(() =>
    validateCall('saul_tabs_sort', { windowId: 1, by: 'title', dryRun: 'false' }),
  ).toThrow();
  for (const name of ['saul_tabs_close', 'missing', 'constructor', '__proto__'])
    expect(() => validateCall(name)).toThrow('Unknown tool');
});

it('keeps transport commands private and derives advertised bounds from validators', () => {
  for (const name of [
    'saul_tabs_edit',
    'saul_tabs_undo',
    'saul_summary_open',
    'saul_summary_status',
  ]) {
    expect(TRANSPORT_TOOLS.some((tool) => tool.name === name)).toBe(true);
    expect(TOOLS.some((tool) => tool.name === name)).toBe(false);
  }
  const group = TOOLS.find((tool) => tool.name === 'saul_tabs_group')!;
  expect(group.inputSchema.additionalProperties).toBe(false);
  expect(group.inputSchema.properties?.tabIds).toMatchObject({
    minItems: 1,
    maxItems: 1000,
    uniqueItems: true,
  });
  expect(group.inputSchema.properties?.dryRun).toMatchObject({ type: 'boolean', default: true });
  expect(group.inputSchema.required).toEqual(['tabIds']);
});

it('requires the complete scope for workspace edits and preserves proposal defaults', () => {
  const session = 'a'.repeat(16);
  expect(appRequest('saul_workspace_show', {})).toEqual({ name: 'saul_workspace_show', args: {} });
  expect(
    appRequest('saul_workspace_propose', {
      session,
      revision: 'a'.repeat(64),
      summary: '',
      windows: [{ title: '', tabIds: [] }],
    }).args,
  ).not.toHaveProperty('deduplicate');
  for (const args of [
    { session, kind: 'group', revision: 'r' },
    { session, kind: 'group', interactionToken: 'token' },
    { session, kind: 'group', interactionToken: 'token', revision: 'r', tabIds: [1, 1] },
  ])
    expect(() => appRequest('saul_workspace_edit', args)).toThrow();
});
