import { z } from 'zod';
import { panelViewKey } from '../platform/chrome/panel-view';
import { validateCall } from '../../shared/protocol/protocol.mts';
import { isCallBatchId } from './batch-messages';

export const summaryPanelKey = (windowId: number) => `saul-summary-panel-${windowId}`;
export const pendingPanelCallKey = (windowId: number) => `saul-summary-panel-setup-${windowId}`;
export const summarySelectionRoute = (id: string, tabIds?: number[]) =>
  '#summary/' + encodeURIComponent(id) + (tabIds ? '?tabs=' + tabIds.join(',') : '');

export async function closeSummaryPanel(windowId: number): Promise<void> {
  if (!Number.isSafeInteger(windowId) || windowId < 0)
    throw new Error('The browser window is unavailable.');
  const panel = chrome.sidePanel as typeof chrome.sidePanel & {
    close(options: { windowId: number }): Promise<void>;
  };
  if (typeof panel.close !== 'function')
    throw new Error(
      'Closing the summary panel requires Chrome 141 or later. Use Chrome’s panel close button.',
    );
  return panel.close({ windowId });
}

export function summaryPanelRoute(value: unknown): string {
  if (value === '#summaries') return value;
  if (typeof value !== 'string' || !value.startsWith('#summary/')) return '#summaries';
  try {
    const [path, query] = value.split('?');
    const id = decodeURIComponent(path!.slice('#summary/'.length));
    if (!isCallBatchId(id)) return '#summaries';
    const tabs = new URLSearchParams(query).get('tabs');
    if (tabs === '') return '#summaries';
    validateCall('saul_summary_open', tabs ? { tabIds: tabs.split(',').map(Number) } : { id });
    return value;
  } catch {
    return '#summaries';
  }
}

export const readerEvent = z.enum([
  'panel.requested',
  'panel.opened',
  'panel.failed',
  'setup.confirmed',
  'setup.dismissed',
  'reader.displayed',
  'reader.disconnected',
  'reader.reconnected',
]);
type PanelPhase = z.infer<typeof readerEvent>;
export const PANEL_EVENT = 'saul-panel-event';
export function reportPanel(traceId: string, kind: PanelPhase) {
  void chrome.runtime.sendMessage({ target: PANEL_EVENT, traceId, kind }).catch(() => undefined);
}

// Invoke directly in the browser gesture, before awaiting any other API.
export async function openSummaryPanel(
  windowId: number,
  args: { tabIds?: number[]; id?: string },
  report: typeof reportPanel = reportPanel,
) {
  validateCall('saul_summary_open', args);
  if (!Number.isSafeInteger(windowId) || windowId < 0)
    throw new Error('The browser window is unavailable.');
  if (Boolean(args.id) === Boolean(args.tabIds?.length))
    throw new Error('Choose a selection or a saved summary.');
  const id = args.id || crypto.randomUUID();
  const route = summarySelectionRoute(id, args.tabIds);
  // Both requests are dispatched while the gesture is live. A popup can close
  // as the panel opens; routing must not depend on its later promise callbacks.
  const notify = (kind: PanelPhase) => {
    if (args.id) return;
    try {
      report(id, kind);
    } catch {
      /* Diagnostics must never consume a browser gesture. */
    }
  };
  notify('panel.requested');
  try {
    const routeWritten = chrome.storage.session.set({
      [summaryPanelKey(windowId)]: route,
      [pendingPanelCallKey(windowId)]: null,
      [panelViewKey(windowId)]: { view: 'summary' },
    });
    const opened = chrome.sidePanel.open({ windowId });
    await Promise.all([routeWritten, opened]);
    notify('panel.opened');
    return { id };
  } catch (error) {
    notify('panel.failed');
    throw error;
  }
}
