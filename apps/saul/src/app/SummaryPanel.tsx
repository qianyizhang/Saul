import { ControlLabel } from '../ui/ControlLabel';
import { ControlIcon } from '../ui/ControlIcon';
import { AnnotationPanel } from '../annotations/AnnotationPanel';
import { panelViewKey } from '../platform/chrome/panel-view';
import { useCallback, useEffect, useState } from 'react';
import { useMinimumMode } from '../ui/useMinimumMode';
import { SummaryHistory, SummaryReader } from '../calls/ui/Summaries';
import {
  closeSummaryPanel,
  pendingPanelCallKey,
  summaryPanelKey,
  summaryPanelRoute,
  summarySelectionRoute,
} from '../calls/panel-route';

export function SummaryPanel() {
  const [windowId, setWindowId] = useState<number>();
  const { minimum } = useMinimumMode();
  const [annotationView, setAnnotationView] = useState(false);
  const [route, setRoute] = useState<string>();
  const [error, setError] = useState('');

  const selectView = (view: 'summary' | 'annotations') => {
    if (windowId === undefined) return;
    void chrome.storage.session
      .set({ [panelViewKey(windowId)]: { view } })
      .catch((e: Error) => setError(e.message));
  };

  const close = () => {
    if (windowId !== undefined)
      void closeSummaryPanel(windowId).catch((e: Error) => setError(e.message));
  };
  const resolved = useCallback(
    async (id: string) => {
      if (windowId === undefined) throw new Error('The summary window is unavailable.');
      await chrome.storage.session.set({
        [summaryPanelKey(windowId)]: summarySelectionRoute(id),
        [pendingPanelCallKey(windowId)]: null,
      });
    },
    [windowId],
  );
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.isComposing &&
        event.key.toLowerCase() === 'w'
      ) {
        event.preventDefault();
        if (windowId !== undefined)
          void closeSummaryPanel(windowId).catch((e: Error) => setError(e.message));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [windowId]);
  useEffect(() => {
    let disposed = false;
    let key: string | undefined;
    let viewKey: string | undefined;
    let pendingKey: string | undefined;
    let revision = 0;
    let viewRevision = 0;
    let displayed = false;
    const show = (value: unknown) => {
      const next = summaryPanelRoute(value);
      displayed = true;
      setError('');
      setRoute(next);
      if (location.hash !== next) history.replaceState(null, '', next);
    };
    const showView = (value: unknown) =>
      setAnnotationView(
        !!value && typeof value === 'object' && 'view' in value && value.view === 'annotations',
      );
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'session') return;
      if (viewKey && viewKey in changes) {
        viewRevision++;
        setError('');
        showView(changes[viewKey]!.newValue);
      }
      if (!key || !(key in changes)) return;
      revision++;
      // The reader already shows a resolved result. Persist its real ID without
      // remounting it and discarding the upfront reuse/comparison notice.
      if (displayed && changes[key]!.newValue === location.hash) return;
      show(changes[key]!.newValue);
    };
    const navigate = () => {
      revision++;
      show(location.hash);
      if (key && pendingKey)
        void chrome.storage.session
          .set({ [key]: summaryPanelRoute(location.hash), [pendingKey]: null })
          .catch((e: Error) => {
            if (!disposed) setError(e.message);
          });
    };
    chrome.storage.onChanged.addListener(changed);
    window.addEventListener('hashchange', navigate);
    void (async () => {
      const currentWindow = await chrome.windows.getCurrent();
      if (disposed) return;
      if (currentWindow.id === undefined) throw new Error('The summary window is unavailable.');
      setWindowId(currentWindow.id);
      key = summaryPanelKey(currentWindow.id);
      viewKey = panelViewKey(currentWindow.id);
      pendingKey = pendingPanelCallKey(currentWindow.id);
      const before = revision;
      const beforeView = viewRevision;
      const stored = await chrome.storage.session.get([key, viewKey]);
      if (disposed) return;
      if (before === revision) show(stored[key]);
      if (beforeView === viewRevision) showView(stored[viewKey]);
    })().catch((e: Error) => {
      if (!disposed) setError(e.message);
    });
    return () => {
      disposed = true;
      chrome.storage.onChanged.removeListener(changed);
      window.removeEventListener('hashchange', navigate);
    };
  }, []);
  return (
    <main className="shell summary-panel" data-minimum={minimum}>
      <nav className="nav summary-panel-nav" aria-label="Saul panel">
        <button
          type="button"
          aria-current={!annotationView ? 'page' : undefined}
          onClick={() => selectView('summary')}
        >
          <ControlLabel symbol="summaries" label="Summary" />
        </button>
        <button
          type="button"
          aria-current={annotationView ? 'page' : undefined}
          onClick={() => selectView('annotations')}
        >
          <ControlLabel symbol="annotations" />
        </button>
      </nav>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {annotationView && windowId !== undefined && <AnnotationPanel windowId={windowId} />}
      <div hidden={annotationView}>
        {!route && !error && <p role="status">Loading summary…</p>}
        {route?.startsWith('#summary/') && windowId !== undefined ? (
          <SummaryReader
            key={route.split('?')[0]}
            route={route}
            panelWindowId={windowId}
            visible={!annotationView}
            onClose={close}
            onResolved={resolved}
          />
        ) : route ? (
          <section className="stack">
            <div className="row between">
              <h2 className="view-title">Saved summaries</h2>
              <button
                className="btn icon quiet"
                onClick={close}
                aria-label="Close summary panel"
                title="Close summary panel"
              >
                <ControlIcon symbol="close" />
              </button>
            </div>
            <SummaryHistory
              onOpen={(id) => {
                location.hash = 'summary/' + encodeURIComponent(id);
              }}
            />
          </section>
        ) : null}
      </div>
    </main>
  );
}
