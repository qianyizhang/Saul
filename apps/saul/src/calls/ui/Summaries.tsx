import { ControlLabel } from '../../ui/ControlLabel';
import { ControlIcon } from '../../ui/ControlIcon';
import { AttemptReader } from '../../ui/AttemptReader';
import { CopyButton } from '../../ui/CopyButton';
import { Disclosure } from '../../ui/Disclosure';
import { OverflowMenu } from '../../ui/OverflowMenu';
import { Notice } from '../../ui/Notice';
import { MetadataList } from '../../ui/MetadataList';
import { useConfirmation } from '../../ui/ConfirmationProvider';
import { attemptStatus } from '../../ui/status';
import { formatOption, formatProvider, requestedSpeed } from '../../ui/format';
import { ActionLabel } from '../../ui/ActionLabel';
import { useEffect, useId, useState } from 'react';
import type { SummaryProgress } from '../../../shared/protocol/protocol.mts';
import { sendDigestMessage } from '../client';
import { sendWorkspaceMessage } from '../../native/workspace-client';
import {
  activeItem,
  summaryTitle,
  type DigestOverview,
  type DigestBatch,
  type DigestItem,
} from '../../../shared/model/call-batch.ts';
import { digestHtml, sourceUrl } from './summary-html';
import { openSummaryPanel } from '../panel-route';
import { ComparisonNote, SummaryInspection } from './SummaryInspection';
import { CallActivity, launchLabels, pageStatus } from './CallActivity';
import { CallResults } from './CallResults';
import { createStatusObserver } from '../../observation/status-observer';
import { useSummarySession } from '../summary-session';

export function openSummary(tabIds: number[], windowId: number) {
  return openSummaryPanel(windowId, { tabIds });
}
function useSummaryWindow() {
  const [windowId, setWindowId] = useState<number>();
  useEffect(() => {
    let disposed = false;
    void chrome.windows
      .getCurrent()
      .then((window) => {
        if (!disposed) setWindowId(window.id);
      })
      .catch((error) => console.warn('[Saul] Could not identify the summary window', error));
    return () => {
      disposed = true;
    };
  }, []);
  return windowId;
}
export function ActiveSummary() {
  const windowId = useSummaryWindow();
  const [active, setActive] = useState<SummaryProgress | null>(null);
  useEffect(() => {
    const observer = createStatusObserver({
      read: () =>
        sendWorkspaceMessage({
          action: 'command',
          method: 'saul_summary_status',
          args: {},
        }),
      // This indicator discovers new work while Window is open. The reader owns
      // the lifecycle and error display for an individual summary.
      shouldPoll: () => true,
      onSnapshot: ({ value }) => {
        if (value !== undefined) setActive(value);
      },
      intervalMs: 2000,
    });
    void observer.refresh();
    return () => observer.dispose();
  }, []);
  return (
    active && (
      <a
        className="small summary-progress"
        href={chrome.runtime.getURL('/library.html#summary/' + active.id)}
        target="_blank"
        onClick={(event) => {
          event.preventDefault();
          if (windowId !== undefined)
            void openSummaryPanel(windowId, { id: active.id }).catch(console.warn);
        }}
      >
        Summarizing {active.completed} of {active.total} · Open
      </a>
    )
  );
}
export function SummaryHistory({ onOpen }: { onOpen?: (id: string) => void } = {}) {
  const windowId = useSummaryWindow();
  const [entries, setEntries] = useState<DigestOverview[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void sendDigestMessage({ action: 'list' })
      .then(setEntries, (e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  return (
    <section aria-label="Saved summaries" className="stack">
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {!loading && !entries.length && (
        <p className="empty">
          No saved summaries. Choose Run Action… on a page or selected tabs in Window.
        </p>
      )}
      {loading && <p role="status">Loading…</p>}
      <ul className="summary-history">
        {entries.map((entry) => (
          <li key={entry.id}>
            <button
              className="summary-entry"
              disabled={!onOpen && windowId === undefined}
              onClick={() => {
                if (onOpen) onOpen(entry.id);
                else if (windowId !== undefined)
                  void openSummaryPanel(windowId, { id: entry.id }).catch((e: Error) =>
                    setError(e.message),
                  );
              }}
            >
              <strong>{entry.title || entry.windowTitle}</strong>
              <span className="small muted standard-only">
                {new Date(entry.createdAt).toLocaleString()}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
export function SummaryReader({
  route,
  panelWindowId,
  visible = true,
  onClose,
  onResolved,
}: {
  route: string;
  panelWindowId?: number;
  visible?: boolean;
  onClose?: () => void;
  onResolved?: (id: string) => Promise<void>;
}) {
  const {
    batch,
    reused,
    comparisons,
    source,
    setup,
    setupTabId,
    preset,
    selectPreset,
    chooseAction,
    confirmSetup,
    cancelSetup,
    error,
    readError,
    busy,
    tabIds,
    runAgain,
    running,
    launching,
    startedAt,
    control,
    refresh,
  } = useSummarySession({ route, panelWindowId, visible, onResolved });
  function download() {
    if (!batch) return;
    const url = URL.createObjectURL(
      new Blob([digestHtml(batch)], { type: 'text/html;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'saul-summary-' + batch.id + '.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const done = batch?.items.filter((i) => i.status === 'completed').length || 0;
  const settled = batch?.items.filter((i) => !activeItem(i)).length || 0;
  const singleItem = batch?.items.length === 1 ? batch.items[0] : undefined;
  const single = batch ? Boolean(singleItem) : tabIds?.length === 1;
  const page = setup?.source || singleItem || source;
  const pageUrl = page && sourceUrl(page.url);
  const title = batch
    ? summaryTitle(batch.items[0], batch.items.length)
    : single
      ? summaryTitle(page, 1)
      : tabIds && tabIds.length > 1
        ? `${tabIds.length} selected pages`
        : 'Summary';
  const custom = Boolean(batch?.action || batch?.sharedAction);
  const completion = custom ? 'complete' : 'summarized';
  const outcomes = (['skipped', 'failed', 'interrupted', 'cancelled'] as const).flatMap(
    (status) => {
      const count = batch?.items.filter((item) => item.status === status).length ?? 0;
      return count ? [`${count} ${status}`] : [];
    },
  );
  const pickPreset = Boolean(
    setup?.perRun || setup?.reason === 'choose' || (setup?.reason === 'changed' && !setup.presetId),
  );
  const showPicker = Boolean(pickPreset && setup?.presets.length);
  const changedSetup = setup?.reason === 'changed';
  const reviewCount =
    setup?.reviewSources?.filter(({ error }) => !error).length ?? tabIds?.length ?? 0;
  const canConfirmSetup = changedSetup
    ? !setup?.picker?.blocked && reviewCount > 0 && (!pickPreset || showPicker)
    : showPicker;
  const pageScope = reviewCount === 1 ? '1 page' : `${reviewCount} pages`;
  const reviewedRoute = showPicker
    ? setup?.presets.find((option) => option.id === preset)?.routeLabel
    : setup?.routeLabel;
  const routeDescription = useId();
  const confirmTitle = changedSetup
    ? setup?.operationName
      ? `Run ${setup.operationName} on ${pageScope}`
      : showPicker
        ? `Save preset and summarize ${pageScope}`
        : `Summarize ${pageScope}`
    : 'Save and start';
  const confirmLabel = !changedSetup ? 'Start' : setup?.operationName ? 'Run' : 'Summarize';
  const reviewScope =
    changedSetup && canConfirmSetup
      ? setup.picker
        ? pageScope
        : `${setup.operationName ?? 'Summarize'} · ${pageScope}`
      : '';
  const savesPreset = showPicker && canConfirmSetup && !setup?.perRun;
  const brokenPreset = setup?.reason === 'repair';
  const editPreset = brokenPreset && setup.presetName ? setup.presetId : undefined;
  const presetSettings = chrome.runtime.getURL(
    '/library.html?section=' +
      (brokenPreset && !editPreset ? 'calls' : 'models') +
      (editPreset ? '&preset=' + encodeURIComponent(editPreset) : '') +
      '#settings',
  );
  const [sourceError, setSourceError] = useState('');
  const returnToSource = async () => {
    if (setupTabId === undefined || !pageUrl) return;
    try {
      const tab = await chrome.tabs.get(setupTabId);
      if (tab.url !== pageUrl)
        throw new Error('The source tab has changed. Open the source to try again.');
      await chrome.tabs.update(setupTabId, { active: true });
      onClose?.();
      setSourceError('');
    } catch (cause) {
      setSourceError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const requestConfirmation = useConfirmation();
  const statusLabel =
    singleItem && batch
      ? pageStatus(batch, singleItem)
      : batch && done === batch.items.length
        ? `${done} pages ${completion}`
        : [
            `${done} of ${batch?.items.length ?? 0} ${completion}`,
            ...outcomes,
            ...(running
              ? [...new Set(batch?.items.filter(activeItem).map((item) => pageStatus(batch, item)))]
              : []),
          ].join(' · ');
  const issue = [batch?.error, singleItem?.error].filter(
    (message) =>
      message && message.trim().replace(/[.!]$/, '').toLowerCase() !== statusLabel.toLowerCase(),
  );
  return (
    <article className="summary-reader stack" aria-label="Summary reader">
      <div className="row between">
        <a
          className="small"
          href="#summaries"
          aria-label="← Saved summaries"
          title="← Saved summaries"
        >
          <ActionLabel symbol="previous" short="← Summaries" full="← Saved summaries" />
        </a>
        {onClose && (
          <button
            className="btn icon quiet"
            onClick={onClose}
            aria-label="Close summary panel"
            title="Close summary panel"
          >
            <ControlIcon symbol="close" />
          </button>
        )}
      </div>
      <header className="row between">
        <div>
          <h2>{title}</h2>
          {single && pageUrl && (!setup || sourceError) ? (
            <a
              className="small"
              href={pageUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open source · ${new URL(pageUrl).hostname}`}
              title="Open source"
            >
              {new URL(pageUrl).hostname} <ControlIcon symbol="externalLink" />
            </a>
          ) : batch && !single ? (
            <p className="small muted">{new Date(batch.createdAt).toLocaleString()}</p>
          ) : null}
        </div>
      </header>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {readError && (
        <div className="row between notice error">
          <span role="alert">Could not read summary status: {readError}</span>
          <button type="button" className="btn" onClick={() => void refresh()}>
            Refresh status
          </button>
        </div>
      )}
      {setup && (
        <section className="panel stack call-setup" aria-label="Call setup">
          <p
            className={setup.reason === 'repair' ? 'notice error' : undefined}
            role={brokenPreset ? 'alert' : batch || launching ? undefined : 'status'}
            aria-live={batch && !brokenPreset ? 'polite' : undefined}
          >
            {brokenPreset && setup.presetName && (
              <>
                <strong>{setup.presetName}</strong>
                <br />
              </>
            )}
            {setup.message}
          </p>
          {setup.picker && (
            <label className="field">
              Action
              <select
                name="action"
                disabled={busy}
                value={setup.picker.key}
                onChange={(e) => void chooseAction(e.target.value)}
              >
                {!setup.picker.options.some((o) => o.key === setup.picker!.key) && (
                  <option value={setup.picker.key} disabled>
                    Unavailable Action
                  </option>
                )}
                <option value="summary">Summarize</option>
                {(['shared', 'script'] as const).map((kind) => {
                  const options = setup.picker!.options.filter((o) => o.kind === kind);
                  return (
                    options.length > 0 && (
                      <optgroup key={kind} label={kind === 'shared' ? 'Shared Actions' : 'Scripts'}>
                        {options.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
            </label>
          )}
          {changedSetup && setup.reviewSources?.length ? (
            <ol className="call-setup-sources" aria-label="Sources in run order">
              {setup.reviewSources.map((item, index) => {
                const url = sourceUrl(item.url);
                return (
                  <li key={index}>
                    {(batch || !single || item.error) && <strong>{item.title}</strong>}
                    {url && (
                      <a className="small" href={url} target="_blank" rel="noreferrer">
                        {url}
                      </a>
                    )}
                    {item.error && <p className="small muted">{item.error}</p>}
                  </li>
                );
              })}
            </ol>
          ) : null}
          {changedSetup && reviewCount === 0 && (
            <Notice tone="warning">No selected pages can run this Call.</Notice>
          )}
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy && canConfirmSetup && (!showPicker || preset)) void confirmSetup();
            }}
          >
            {showPicker && (
              <label className="field">
                {setup.perRun ? 'Run with' : 'Write preset'}
                <select
                  name="preset"
                  value={preset}
                  disabled={busy}
                  required
                  onChange={(event) => selectPreset(event.target.value)}
                >
                  <option value="">Choose preset…</option>
                  {setup.presets.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(reviewScope || reviewedRoute || savesPreset) && (
              <p className="small">
                {reviewScope}
                {reviewedRoute && (
                  <>
                    {reviewScope && ' · '}
                    <span id={routeDescription}>{reviewedRoute}</span>
                  </>
                )}
                {savesPreset && (reviewScope || reviewedRoute ? ' · Saves preset' : 'Saves preset')}
              </p>
            )}
            {launching && (
              <CallActivity label={launchLabels[launching.stage]} start={launching.startedAt} />
            )}
            <div className="row">
              {canConfirmSetup && (
                <button
                  className="btn primary"
                  type="submit"
                  disabled={busy || (showPicker && !preset)}
                  aria-label={confirmTitle}
                  aria-describedby={reviewedRoute ? routeDescription : undefined}
                  title={confirmTitle}
                >
                  {confirmLabel}
                </button>
              )}
              {(brokenPreset || (pickPreset && !showPicker)) && (
                <a className="btn" href={presetSettings} target="_blank" rel="noreferrer">
                  {editPreset ? 'Edit preset' : brokenPreset ? 'Page actions' : 'Open presets'}
                </a>
              )}
              {batch && (
                <button className="btn quiet" type="button" disabled={busy} onClick={cancelSetup}>
                  Cancel
                </button>
              )}
              {setupTabId !== undefined && pageUrl && (
                <button
                  className="btn quiet"
                  type="button"
                  disabled={busy}
                  onClick={() => void returnToSource()}
                  aria-label="Return to source"
                  title="Return to source"
                >
                  Source
                </button>
              )}
            </div>
          </form>
          {sourceError && (
            <p role="alert" className="notice error">
              {sourceError}
            </p>
          )}
        </section>
      )}
      {!setup && launching && (
        <CallActivity label={launchLabels[launching.stage]} start={launching.startedAt} />
      )}
      {!batch && !setup && error && (
        <a href={chrome.runtime.getURL('/library.html#settings')} target="_blank" rel="noreferrer">
          Open Settings
        </a>
      )}
      {batch && (
        <>
          {reused && (
            <aside className="notice summary-reuse" aria-label="Saved summary reused">
              <strong>
                {running
                  ? 'Existing summary reopened'
                  : batch.items.every((item) => item.status === 'completed')
                    ? 'Saved summary reused'
                    : 'Saved attempt reopened'}
              </strong>
              <p className="small">
                {new Date(batch.createdAt).toLocaleString()} · No new model request.
              </p>
              {comparisons.map((comparison) => (
                <div key={comparison.index}>
                  {!single && (
                    <p className="small">
                      {batch.items.find((item) => item.index === comparison.index)?.title}
                    </p>
                  )}
                  <ComparisonNote comparison={comparison} />
                </div>
              ))}
              {!comparisons.length && (
                <p className="small">Current page input has not been compared.</p>
              )}
            </aside>
          )}
          <div className="row between summary-state">
            {running ? (
              <CallActivity label={statusLabel} start={startedAt} batch={batch} />
            ) : (
              <p role={launching ? undefined : 'status'}>{statusLabel}</p>
            )}
            {running && (
              <button className="btn" disabled={busy} onClick={() => void control('stop')}>
                <ControlLabel symbol="stop" />
              </button>
            )}
            {!running &&
              batch.items.some((i) =>
                ['failed', 'interrupted', 'cancelled'].includes(i.status),
              ) && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => void control('retry')}
                  aria-label="Retry unfinished"
                  title="Retry unfinished"
                >
                  <ActionLabel symbol="retry" short="Retry" full="Retry unfinished" />
                </button>
              )}
          </div>
          {running && !single && (
            <progress aria-label="Summary progress" value={settled} max={batch.items.length} />
          )}
          {[...new Set(issue)].map((message) => (
            <Notice
              key={message}
              tone={
                singleItem?.status === 'skipped' ? attemptStatus(singleItem.status).tone : 'danger'
              }
            >
              {message}
            </Notice>
          ))}
          <AttemptReader
            key={batch.id}
            details={<SummaryDetails batch={batch} />}
            inspection={
              singleItem ? (
                <SummaryInspection
                  batch={batch}
                  item={singleItem}
                  tabId={tabIds?.[0] ?? singleItem.tabId}
                />
              ) : (
                <div className="stack">
                  {batch.items.map((item) => (
                    <SourceInspection
                      key={item.index}
                      batch={batch}
                      item={item}
                      tabId={tabIds?.[item.index] ?? item.tabId}
                    />
                  ))}
                </div>
              )
            }
            answerActions={
              <div className="row">
                {!!answerText(batch) && (
                  <CopyButton label="Copy summary" text={answerText(batch)} />
                )}
                {!running && (
                  <button
                    className="btn quiet"
                    disabled={busy || Boolean(setup)}
                    onClick={() => void runAgain()}
                  >
                    {busy ? 'Starting…' : <ControlLabel symbol="run" label="Run again" />}
                  </button>
                )}
              </div>
            }
            moreActions={
              <OverflowMenu className="summary-tools">
                <button type="button" className="btn" onClick={download}>
                  Export HTML
                </button>
                {!running && (
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() =>
                      requestConfirmation({
                        title: 'Delete summary?',
                        message: 'This deletes the saved summary and captured source text.',
                        action: 'Delete summary',
                        onConfirm: () => void control('delete'),
                      })
                    }
                  >
                    Delete summary
                  </button>
                )}
              </OverflowMenu>
            }
          >
            <CallResults batch={batch} />
          </AttemptReader>
        </>
      )}
    </article>
  );
}

function SourceInspection({
  batch,
  item,
  tabId,
}: {
  batch: DigestBatch;
  item: DigestItem;
  tabId?: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Disclosure label={item.title} defer={setOpen}>
      {open && <SummaryInspection batch={batch} item={item} tabId={tabId} />}
    </Disclosure>
  );
}

function SummaryDetails({ batch }: { batch: DigestBatch }) {
  const input = batch.action?.input ?? batch.summaryInput;
  const plan = input?.provider === 'chatgpt-plan' ? input.plan : undefined;
  const model =
    input?.provider === 'openai-compatible' ? input.remote.model : (plan?.model ?? batch.model);
  const provider = input?.provider ?? (batch.accountId ? 'chatgpt-plan' : undefined);
  const effort = plan?.effort ?? batch.effort;
  const rows: [string, string | undefined][] = [
    ['Action', batch.sharedAction?.name ?? batch.action?.revision.name ?? 'Summarize'],
    ['Model Preset', input?.preset?.name],
    ['Provider', provider && formatProvider(provider)],
    ['Capability', 'Write'],
    ['Model', model],
    ['Effort', effort && formatOption(effort, 'effort')],
    ['Requested speed', plan && requestedSpeed(plan.fast ? 'fast' : 'standard')],
    ['Created', new Date(batch.createdAt).toLocaleString()],
    ['Run ID', batch.id],
  ];
  return (
    <>
      <MetadataList fields={rows.filter((row): row is [string, string] => !!row[1])} />
      <p className="small muted standard-only">
        Summaries and prepared input are saved locally. Closing the reader leaves running work
        active.
      </p>
    </>
  );
}

function answerText(batch: DigestBatch): string {
  return batch.items
    .map((item) => {
      if (item.status !== 'completed') return '';
      if (item.finalText) return item.finalText;
      if (!item.summary) return '';
      const { lead, points, caution, flow, terms, question } = item.summary;
      return [lead, ...points, caution, ...flow, ...terms, question]
        .flatMap((pair) => (pair ? [pair.en, pair.zh] : []))
        .join('\n\n');
    })
    .filter(Boolean)
    .join('\n\n');
}
