import { panelViewKey } from '../src/platform/chrome/panel-view';
import { afterEach, expect, it, vi } from 'vitest';
import {
  openSummaryPanel,
  pendingPanelCallKey,
  summaryPanelKey,
  summaryPanelRoute,
} from '../src/calls/panel-route';
import { workspaceSender } from '../src/platform/chrome/sender';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('dispatches panel opening in the gesture without waiting for storage, and scopes the route to the window', async () => {
  let finish!: () => void;
  const written = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const set = vi.fn((_values: Record<string, unknown>) => written);
  const open = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('chrome', { storage: { session: { set } }, sidePanel: { open } });
  const report = vi.fn(() => {
    throw Error('Trace store unavailable');
  });
  const result = openSummaryPanel(7, { tabIds: [42] }, report);
  expect(open).toHaveBeenCalledExactlyOnceWith({ windowId: 7 });
  expect(set).toHaveBeenCalledExactlyOnceWith({
    [summaryPanelKey(7)]: expect.stringMatching(/^#summary\/[^?]+\?tabs=42$/),
    [pendingPanelCallKey(7)]: null,
    [panelViewKey(7)]: { view: 'summary' },
  });
  finish();
  await expect(result).resolves.toHaveProperty('id');
});

it('reports a denied panel open without creating a fallback tab', async () => {
  const create = vi.fn();
  vi.stubGlobal('chrome', {
    storage: { session: { set: vi.fn().mockResolvedValue(undefined) } },
    sidePanel: { open: vi.fn().mockRejectedValue(new Error('User gesture required')) },
    tabs: { create },
  });
  await expect(openSummaryPanel(7, { id: 'saved-summary' })).rejects.toThrow(
    'User gesture required',
  );
  const report = vi.fn();
  await expect(openSummaryPanel(7, { tabIds: [42] }, report)).rejects.toThrow(
    'User gesture required',
  );
  const id = report.mock.calls[0]![0];
  expect(report.mock.calls).toEqual([
    [id, 'panel.requested'],
    [id, 'panel.failed'],
  ]);
  expect(create).not.toHaveBeenCalled();
});

it('validates requests and retained routes before mounting the reader', async () => {
  for (const value of [
    undefined,
    '#settings',
    '#summary/%',
    '#summary/',
    '#summary/ok?tabs=',
    '#summary/ok?tabs=-1',
    '#summary/ok?tabs=1,1',
  ])
    expect(summaryPanelRoute(value)).toBe('#summaries');
  for (const value of ['#summaries', '#summary/saved-id', '#summary/new-id?tabs=1,2'])
    expect(summaryPanelRoute(value)).toBe(value);
  await expect(openSummaryPanel(-1, { tabIds: [1] })).rejects.toThrow('window');
  await expect(openSummaryPanel(7, { tabIds: [1], id: 'saved-id' })).rejects.toThrow();
});

it('trusts the packaged panel through the same workspace boundary and rejects web pages and lookalikes', () => {
  vi.stubGlobal('chrome', {
    runtime: { id: 'saul', getURL: (path: string) => 'chrome-extension://saul/' + path },
  });
  expect(
    workspaceSender({ id: 'saul', url: 'chrome-extension://saul/summary-panel.html#summary/id' }),
  ).toBe(true);
  expect(workspaceSender({ id: 'saul', url: 'https://example.test/summary-panel.html' })).toBe(
    false,
  );
  expect(workspaceSender({ id: 'other', url: 'chrome-extension://saul/summary-panel.html' })).toBe(
    false,
  );
  expect(
    workspaceSender({ id: 'saul', url: 'chrome-extension://saul/summary-panel.html.extra' }),
  ).toBe(false);
});

it('closes only the selected window panel and reports unsupported browsers or failed closes', async () => {
  const { closeSummaryPanel } = await import('../src/calls/panel-route');
  const close = vi.fn().mockResolvedValue(undefined);
  const remove = vi.fn();
  vi.stubGlobal('chrome', { sidePanel: { close }, tabs: { remove } });
  await closeSummaryPanel(7);
  expect(close).toHaveBeenCalledExactlyOnceWith({ windowId: 7 });
  expect(remove).not.toHaveBeenCalled();
  await expect(closeSummaryPanel(-1)).rejects.toThrow('window');
  close.mockRejectedValue(new Error('Window closed'));
  await expect(closeSummaryPanel(7)).rejects.toThrow('Window closed');
  vi.stubGlobal('chrome', { sidePanel: {} });
  await expect(closeSummaryPanel(7)).rejects.toThrow('Chrome 141');
});
