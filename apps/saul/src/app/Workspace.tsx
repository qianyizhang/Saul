import { ControlLabel } from '../ui/ControlLabel';
import { ConfirmationProvider, useConfirmation } from '../ui/ConfirmationProvider';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ControlIcon } from '../ui/ControlIcon';
import { Library } from './Library';
import { Settings } from '../settings/ui/Settings';
import { Tabs } from './Tabs';
import { SummaryHistory, SummaryReader } from '../calls/ui/Summaries';
import { useMinimumMode } from '../ui/useMinimumMode';
import { PresentationSettings } from '../settings/ui/PresentationSettings';
import { controlSymbols } from '../../browser/control-symbols';
import { SettingsShortcuts } from '../settings/ui/SettingsShortcuts';
import { NotificationSettings } from '../settings/ui/NotificationSettings';
import { SETTINGS_SECTIONS, type SettingsSection } from '../settings/ui/settings-sections';
import { DeepDiveHistory, DeepDiveSettings } from '../deep-dives/ui';

const historyViews = [
  { id: 'history', symbol: 'passages' },
  { id: 'summaries', symbol: 'summaries' },
  { id: 'deep-dives', symbol: 'deepDives' },
  { id: 'recently-deleted', symbol: 'deleted' },
] as const;

type View = (typeof historyViews)[number]['id'] | 'tabs' | 'settings' | 'summary';
function viewFromHash(): View {
  const hash = location.hash.slice(1);
  if (hash.startsWith('summary/')) return 'summary';
  return hash === 'tabs' ||
    hash === 'settings' ||
    hash === 'summaries' ||
    hash === 'deep-dives' ||
    hash === 'recently-deleted'
    ? hash
    : 'history';
}
export function Workspace({ popup = false }: { popup?: boolean }) {
  return (
    <ConfirmationProvider>
      <WorkspaceContent popup={popup} />
    </ConfirmationProvider>
  );
}

function WorkspaceContent({ popup }: { popup: boolean }) {
  const requestConfirmation = useConfirmation();
  const presentation = useMinimumMode();
  const [route, setRoute] = useState(location.hash);
  const [view, setView] = useState<View>(viewFromHash);
  const [settingsDirty, markSettingsDirty] = useState(false);
  const [deepDiveSettingsDirty, markDeepDiveSettingsDirty] = useState(false);
  const unsaved = settingsDirty || deepDiveSettingsDirty;
  useLayoutEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const [settingsLink] = useState(() => new URLSearchParams(location.search));
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(() => {
    const linkedSection = settingsLink.get('section');
    return viewFromHash() === 'settings' &&
      (linkedSection === 'models' ||
        linkedSection === 'calls' ||
        linkedSection === 'connections' ||
        linkedSection === 'reading')
      ? linkedSection
      : 'overview';
  });
  useEffect(() => {
    const labels: Record<View, string> = {
      history: 'History',
      tabs: 'Window',
      settings: 'Settings',
      summaries: 'Summaries',
      summary: 'Summary',
      'deep-dives': 'Deep dives',
      'recently-deleted': 'Recently deleted',
    };
    document.title = 'Saul · ' + labels[view];
  }, [view]);
  const [readingRevision, refreshReading] = useState(0);
  const navigate = useCallback(
    (next: View, nextRoute = `#${next}`) => {
      if (next === view) {
        if (next === 'summary') setRoute(nextRoute);
        return;
      }
      const apply = () => {
        markSettingsDirty(false);
        markDeepDiveSettingsDirty(false);
        setView(next);
        setRoute(nextRoute);
        if (location.hash !== nextRoute) location.hash = nextRoute;
        window.scrollTo(0, 0);
      };
      if (unsaved) {
        if (location.hash !== route)
          history.replaceState(null, '', route || location.pathname + location.search);
        requestConfirmation({
          title: 'Discard unsaved settings?',
          message: deepDiveSettingsDirty
            ? settingsDirty
              ? 'Discard the settings draft and the unsaved Deep dives instruction?'
              : 'Discard the unsaved Deep dives instruction?'
            : 'Leaving Settings will discard your unsaved changes.',
          action: 'Discard changes',
          onConfirm: apply,
        });
        return;
      }
      apply();
    },
    [requestConfirmation, route, view, unsaved, deepDiveSettingsDirty, settingsDirty],
  );
  useEffect(() => {
    const onHashChange = () => {
      navigate(viewFromHash(), location.hash);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.defaultPrevented &&
        !(event.target instanceof Element && event.target.closest('dialog')) &&
        !event.isComposing &&
        !event.repeat &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key === ','
      ) {
        event.preventDefault();
        navigate('settings');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [navigate]);
  return (
    <main
      className={`shell ${popup ? 'popup' : ''} ${view === 'settings' ? 'settings-shell' : ''}`}
      data-minimum={presentation.minimum}
    >
      <header className="masthead">
        <div className="brand">
          <h1>Saul</h1>
        </div>
        <nav className="nav" aria-label="Main navigation">
          {(
            [
              { id: 'history', symbol: 'history' },
              { id: 'tabs', symbol: 'tabs' },
              { id: 'settings', symbol: 'settings' },
            ] as const
          ).map(({ id, symbol }) => (
            <button
              key={id}
              aria-current={
                view === id ||
                (id === 'history' &&
                  (view === 'summary' || historyViews.some(({ id }) => id === view)))
                  ? 'page'
                  : undefined
              }
              onClick={() => {
                if (id === 'history') refreshReading((n) => n + 1);
                navigate(id);
              }}
            >
              <ControlLabel symbol={symbol} />
            </button>
          ))}
        </nav>
        {popup && (
          <a
            className="btn icon"
            aria-label="Open full workspace"
            title="Open full workspace"
            href={chrome.runtime.getURL(`/library.html#${view}`)}
            target="_blank"
          >
            <ControlIcon symbol="openWorkspace" />
          </a>
        )}
      </header>
      {historyViews.some(({ id }) => id === view) && (
        <nav className="history-kinds" aria-label="History type">
          {historyViews.map(({ id: kind, symbol }) => (
            <button key={kind} aria-pressed={view === kind} onClick={() => navigate(kind)}>
              <ControlLabel symbol={symbol} />
            </button>
          ))}
        </nav>
      )}
      {view === 'deep-dives' && <DeepDiveHistory />}
      {view === 'summaries' && <SummaryHistory />}
      {view === 'summary' && <SummaryReader key={route.split('?')[0]} route={route} />}
      {(view === 'history' || view === 'recently-deleted') && (
        <Library
          key={view}
          compact={popup}
          refreshKey={readingRevision}
          deleted={view === 'recently-deleted'}
        />
      )}
      {view === 'tabs' && <Tabs />}
      {view === 'settings' && (
        <div className="settings-workspace">
          <nav className="settings-navigation" aria-label="Settings sections">
            {SETTINGS_SECTIONS.map(({ id, symbol }) => (
              <button
                type="button"
                key={id}
                aria-current={settingsSection === id ? 'page' : undefined}
                onClick={() => setSettingsSection(id)}
              >
                <ControlLabel symbol={symbol} />
              </button>
            ))}
          </nav>
          <label className="field settings-section-picker">
            <span>Settings section</span>
            <select
              value={settingsSection}
              onChange={(event) => setSettingsSection(event.target.value as SettingsSection)}
            >
              {SETTINGS_SECTIONS.map(({ id, symbol }) => (
                <option key={id} value={id}>
                  {controlSymbols[symbol].label}
                </option>
              ))}
            </select>
          </label>
          <div className="settings-content">
            <section
              hidden={settingsSection !== 'preferences'}
              className="settings-section preferences"
              aria-label="Preferences"
            >
              <h2 className="view-title">Preferences</h2>
              <p className="small muted standard-only">
                Appearance and notifications save immediately.
              </p>
              <PresentationSettings preference={presentation} />
              <NotificationSettings />
              <DeepDiveSettings onDirty={markDeepDiveSettingsDirty} />
              <SettingsShortcuts visible={settingsSection === 'preferences'} />
            </section>
            <Settings
              initialPresetId={settingsLink.get('preset') ?? undefined}
              initialActionId={settingsLink.get('action') ?? undefined}
              initialProfileId={settingsLink.get('profile') ?? undefined}
              onDirty={markSettingsDirty}
              section={settingsSection}
              onSectionChange={setSettingsSection}
            />
          </div>
        </div>
      )}
    </main>
  );
}
