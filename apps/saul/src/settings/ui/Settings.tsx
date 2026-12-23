import { PresetSettings } from './PresetSettings';
import { SettingsShortcuts } from './SettingsShortcuts';
import { ActionsSection } from './ActionsSection';
import { OverviewSettings } from './OverviewSettings';
import { CommandCopy } from '../../ui/CommandCopy';
import { SettingsFeedback } from './SettingsFeedback';
import { SettingsError } from './SettingsError';
import { ConnectionSettings, ConnectionPresetWarnings } from './ConnectionSettings';
import { AgentAccess } from './AgentAccess';
import { NativeBridge } from './NativeBridge';
import { BrowserLocalConnections } from './BrowserLocalConnections';
import { SharedCredentialSettings, SharedAPIKeyStatus } from './SharedCredentialSettings';
import { ControlIcon } from '../../ui/ControlIcon';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSettingsEditor } from './useSettingsEditor';
import { useProviderTest } from './useProviderTest';
import { configurationFor, recipePreset } from '../../configuration/definition';
import { activePresetBinding, localProfile } from '../../configuration/connections';
import { CallSettings } from '../../calls/ui/CallSettings';
import type { SettingsSection } from './settings-sections';
import { SettingsRecovery } from './SettingsRecovery';
import type { SettingsPreferences } from '../draft';

export function Settings({
  onDirty,
  initialPresetId,
  initialActionId,
  initialProfileId,
  section = 'overview',
  onSectionChange = () => {},
}: {
  initialPresetId?: string;
  initialActionId?: string;
  initialProfileId?: string;
  onDirty?: (dirty: boolean) => void;
  section?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
}) {
  const [connectionDirty, setConnectionDirty] = useState(false);
  const [repairProfile, setRepairProfile] = useState(initialProfileId);
  const [returnError, setReturnError] = useState('');
  const draft = useSettingsEditor();
  const { configuration: settings, inspection, loaded, dirty, saved, saving, save } = draft;
  const integrations = useRef<HTMLDetailsElement>(null);
  function openIntegrations() {
    if (integrations.current) integrations.current.open = true;
    onSectionChange('preferences');
  }
  const reviewButton = useRef<HTMLButtonElement>(null),
    saveButton = useRef<HTMLButtonElement>(null);
  const wasReviewing = useRef(false);
  useEffect(() => {
    if (wasReviewing.current && !draft.review)
      (draft.blocked ? reviewButton : saveButton).current?.focus();
    wasReviewing.current = !!draft.review;
  }, [draft.review, draft.blocked]);
  const providerTest = useProviderTest();
  const { testing, notice } = providerTest;
  const [presetSearch, setPresetSearch] = useState('');
  const [connectionTarget, setConnectionTarget] = useState<{ key?: string; profileId?: string }>();
  const connectionFocused = useCallback(() => setConnectionTarget(undefined), []);
  const [speechBusy, setSpeechBusy] = useState(false);
  const [actionBuilding, setActionBuilding] = useState(false);
  const configuration = configurationFor(settings);
  const defaultAction = configuration.recipes.find(
    (action) => action.id === configuration.selectedRecipeId,
  );
  const defaultPreset = defaultAction && recipePreset(configuration, defaultAction);
  const defaultBinding = defaultPreset && activePresetBinding(settings, defaultPreset);
  const defaultConnection = defaultBinding?.connection;
  const defaultProfile = defaultBinding?.localProfile;
  const connectionName = defaultConnection
    ? defaultConnection.kind === 'openai-api' &&
      settings.sharedCredentials !== 'saul' &&
      !defaultProfile
      ? `${defaultConnection.name} · needs an endpoint profile`
      : defaultConnection.name
    : defaultPreset?.connectionKey
      ? 'Saved connection unavailable'
      : defaultPreset?.provider === 'openai-compatible'
        ? (defaultProfile?.name ?? 'Choose an endpoint profile')
        : defaultPreset?.provider === 'chatgpt-plan'
          ? 'ChatGPT plan'
          : defaultPreset?.provider === 'chrome-ai'
            ? 'Chrome on-device AI (retired)'
            : undefined;
  function openDefaultAction() {
    if (defaultAction) draft.edit({ type: 'select-recipe', id: defaultAction.id });
    onSectionChange('reading');
  }
  function openDefaultPreset() {
    if (defaultPreset) {
      draft.edit({ type: 'select-preset', id: defaultPreset.id });
      onSectionChange('models');
    } else {
      openDefaultAction();
    }
  }
  function openDefaultConnection() {
    if (
      !defaultPreset ||
      (defaultPreset.connectionKey && !defaultConnection) ||
      defaultPreset.provider === 'chrome-ai'
    ) {
      openDefaultPreset();
      return;
    }
    setRepairProfile(defaultConnection ? undefined : defaultProfile?.id);
    setConnectionTarget({ key: defaultConnection?.key, profileId: defaultProfile?.id });
    onSectionChange('connections');
  }
  const selectedPreset = draft.selectedPreset;
  const linkedProfile = localProfile(settings, repairProfile);
  const appliedPresetLink = useRef(false);
  const selectPreset = draft.edit;
  const linkedPreset = configuration.presets.find((preset) => preset.id === initialPresetId)?.id;
  useEffect(() => {
    if (!loaded || appliedPresetLink.current || !linkedPreset) return;
    appliedPresetLink.current = true;
    selectPreset({ type: 'select-preset', id: linkedPreset });
  }, [linkedPreset, loaded, selectPreset]);
  const error = draft.error || providerTest.error;
  function update(patch: Partial<SettingsPreferences>) {
    draft.edit({ type: 'settings', patch });
    providerTest.clear();
  }
  const test = (mode: 'endpoint' | 'generation') =>
    providerTest.test(mode, draft.configurationForProviderTest(), selectedPreset?.id);
  const locked = testing || speechBusy;
  useLayoutEffect(() => {
    onDirty?.(dirty || connectionDirty);
  }, [onDirty, dirty, connectionDirty]);
  async function returnToSelection() {
    try {
      const tab = await chrome.tabs.getCurrent();
      if (tab?.openerTabId === undefined) throw new Error('Source tab unavailable');
      await chrome.tabs.update(tab.openerTabId, { active: true });
      setReturnError('');
    } catch {
      setReturnError('The source tab is no longer available.');
    }
  }
  if (!loaded)
    return error ? (
      <div className="stack settings-layout">
        <SettingsError message={error} chromeError={draft.chromeError} />
        {draft.canResetInvalidSettings && (
          <button
            type="button"
            className="btn"
            aria-label="Back up and reset settings"
            title="Back up and reset settings"
            disabled={draft.resettingInvalidSettings || draft.blocked}
            onClick={draft.resetInvalidSettings}
          >
            {draft.resettingInvalidSettings ? 'Resetting…' : 'Reset'}
          </button>
        )}
        <button
          className="btn icon"
          disabled={saving}
          onClick={draft.reload}
          aria-label="Reload saved settings"
          title="Reload saved settings"
        >
          <ControlIcon symbol="reload" />
        </button>
      </div>
    ) : (
      <p role="status">Loading settings…</p>
    );
  return (
    <>
      {draft.review && (
        <SettingsRecovery
          review={draft.review}
          error={draft.error}
          apply={draft.applyReview}
          cancel={draft.cancelReview}
        />
      )}
      <fieldset
        className="stack settings-layout settings-fields"
        disabled={saving || !!draft.review}
        hidden={!!draft.review}
      >
        {loaded &&
          settings.sharedCredentials === 'saul' &&
          settings.connections.map((connection) => (
            <ConnectionPresetWarnings
              key={connection.key}
              connection={connection}
              omitPresetId={section === 'models' ? selectedPreset?.id : undefined}
              presets={configuration.presets}
              edit={(id) => {
                draft.edit({ type: 'select-preset', id });
                onSectionChange('models');
              }}
            />
          ))}
        {settings.sharedCredentials !== 'saul' || linkedProfile ? (
          <BrowserLocalConnections
            actions={draft.actions}
            settings={settings}
            initialProfileId={linkedProfile?.id}
            target={connectionTarget}
            onTargetReached={connectionFocused}
            allConnections={
              settings.sharedCredentials === 'saul' && linkedProfile
                ? () => setRepairProfile(undefined)
                : undefined
            }
            edit={draft.edit}
            disabled={locked}
            managementDisabled={locked || dirty || draft.blocked}
            manageConnection={draft.manageConnection}
            onDirty={setConnectionDirty}
            visible={section === 'connections'}
            integrations={openIntegrations}
          />
        ) : (
          <ConnectionSettings
            actions={draft.actions}
            settings={settings}
            disabled={locked || draft.blocked}
            visible={section === 'connections'}
            dirty={dirty}
            commit={draft.finishConnection}
            manageConnection={draft.manageConnection}
            focusConnection={connectionTarget?.key}
            onConnectionFocused={connectionFocused}
            onDirty={setConnectionDirty}
            integrations={openIntegrations}
          />
        )}
        {settings.sharedCredentials === 'saul' && section === 'connections' && (
          <SharedAPIKeyStatus disabled={locked || dirty} />
        )}
        <PresetSettings
          actions={draft.actions}
          presets={configuration.presets}
          selectedPresetId={draft.selectedPresetId}
          selectedPreset={selectedPreset}
          settings={{
            connections: settings.connections,
            profiles: settings.profiles,
            sharedCredentials: settings.sharedCredentials,
          }}
          inspection={inspection}
          visible={section === 'models'}
          saved={!dirty}
          locked={locked}
          testing={testing}
          edit={draft.edit}
          search={{ value: presetSearch, change: setPresetSearch }}
          clearTest={providerTest.clear}
          test={test}
          onSpeechBusy={setSpeechBusy}
          openConnections={(connectionKey) => {
            if (connectionKey) setConnectionTarget({ key: connectionKey });
            onSectionChange('connections');
          }}
        />
        <section hidden={section !== 'calls'} className="settings-section" aria-label="Calls">
          <h2 className="view-title">Calls</h2>
          <CallSettings
            sharedActions={configuration.recipes.filter((r) => r.sharedTarget)}
            presets={configuration.presets}
            visible={section === 'calls'}
            settingsDirty={dirty}
            onBuildingChange={setActionBuilding}
          >
            <label className="field">
              PDF processing
              <select
                aria-label="PDF processing"
                value={settings.summaryPdfProcessing ?? 'attachment'}
                onChange={(event) =>
                  update({ summaryPdfProcessing: event.target.value as 'attachment' | 'local' })
                }
              >
                <option value="attachment">PDF URL attachment (server)</option>
                <option value="local">Local parsing · send text</option>
              </select>
            </label>
            <details className="standard-only">
              <summary>About PDF processing</summary>
              <p className="small muted">
                PDF URL attachment requires a ChatGPT plan preset and a link OpenAI can open without
                your browser sign-in. Local parsing sends extracted text only. This setting applies
                to new calls and Run again; Retry keeps the saved method.
              </p>
            </details>
          </CallSettings>
        </section>
        <OverviewSettings
          visible={section === 'overview'}
          action={defaultAction?.name}
          preset={
            defaultPreset &&
            (defaultPreset.model.trim()
              ? defaultPreset.name
              : `${defaultPreset.name} · needs a model`)
          }
          connection={connectionName}
          openAction={openDefaultAction}
          openPreset={openDefaultPreset}
          openConnection={openDefaultConnection}
          onSectionChange={onSectionChange}
        />
        <ActionsSection
          actions={draft.actions}
          visible={section === 'reading'}
          configuration={configuration}
          recipeId={draft.selectedRecipeId}
          initialActionId={initialActionId}
          responseLanguage={settings.responseLanguage}
          contextPolicy={settings.contextPolicy}
          onEdit={draft.edit}
          update={update}
        />
        <details ref={integrations} hidden={section !== 'preferences'} className="panel">
          <summary>Integrations</summary>
          <section className="panel stack" aria-labelledby="provider-credentials">
            <strong id="provider-credentials">Provider credentials</strong>
            <SharedCredentialSettings
              owner={settings.sharedCredentials}
              disabled={locked || dirty}
              change={draft.setCredentialOwner}
            />
          </section>
          <NativeBridge />
          <AgentAccess />
          <details>
            <summary>History and configuration helper setup</summary>
            <CommandCopy
              command={`pnpm native:install --chatgpt --extension-id ${chrome.runtime.id}`}
              label="Copy history and configuration helper setup command"
            />
          </details>
        </details>
        <SettingsShortcuts visible={section === 'preferences'} />
        <SettingsFeedback
          draft={{
            dirty,
            saved,
            saving,
            save,
            blocked: draft.blocked,
            recoveryNotice: draft.recoveryNotice,
            reviewLatest: draft.reviewLatest,
            reload: draft.reload,
          }}
          providerTest={{ testing, notice, stop: providerTest.stop, clear: providerTest.clear }}
          error={error}
          chromeError={draft.chromeError}
          speechBusy={speechBusy}
          showSave={
            dirty ||
            section !== 'connections' ||
            settings.sharedCredentials !== 'saul' ||
            !!linkedProfile
          }
          actionBuilding={actionBuilding}
          section={section}
          onSectionChange={onSectionChange}
          saveButton={saveButton}
          reviewButton={reviewButton}
        />
        {((initialActionId && section === 'reading') ||
          (initialProfileId && section === 'connections')) &&
          saved &&
          !connectionDirty && (
            <div className="row">
              <button type="button" className="btn" onClick={() => void returnToSelection()}>
                Selection
              </button>
              {returnError && <span role="alert">{returnError}</span>}
            </div>
          )}
      </fieldset>
    </>
  );
}
