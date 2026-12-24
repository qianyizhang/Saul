import { PresetSettings } from './PresetSettings';
import { ActionsSection } from './ActionsSection';
import { AppVersion } from './AppVersion';
import { SettingsFeedback } from './SettingsFeedback';
import { SettingsError } from './SettingsError';
import { ConnectionSettings, ConnectionPresetWarnings } from './ConnectionSettings';
import { AgentAccess } from './AgentAccess';
import { NativeBridge } from './NativeBridge';
import { BrowserLocalConnections } from './BrowserLocalConnections';
import { SharedCredentialSettings, SharedAPIKeyStatus } from './SharedCredentialSettings';
import { ControlIcon } from '../../ui/ControlIcon';
import { useConfirmation } from '../../ui/ConfirmationProvider';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSettingsEditor } from './useSettingsEditor';
import { useProviderTest } from './useProviderTest';
import { configurationFor, recipePreset } from '../../configuration/definition';
import { activePresetBinding, localProfile } from '../../configuration/connections';
import { CallSettings } from '../../calls/ui/CallSettings';
import type { SettingsSection } from './settings-sections';
import { SettingsRecovery } from './SettingsRecovery';
import { isSharedPreset, type SettingsPreferences } from '../draft';

type SettingsModal =
  | { kind: 'preset'; mode: 'edit' | 'add' }
  | { kind: 'action'; mode: 'edit' | 'add' }
  | { kind: 'profile'; mode: 'edit' | 'add'; id: string }
  | { kind: 'library-connection'; key: string };

export function Settings({
  onDirty,
  initialPresetId,
  initialActionId,
  initialProfileId,
  initialPageActions,
  section = 'reading',
  onSectionChange = () => {},
}: {
  initialPageActions?: boolean;
  initialPresetId?: string;
  initialActionId?: string;
  initialProfileId?: string;
  onDirty?: (dirty: boolean) => void;
  section?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
}) {
  const requestConfirmation = useConfirmation();
  const [connectionDirty, setConnectionDirty] = useState(false);
  const [repairProfile, setRepairProfile] = useState(initialProfileId);
  const [returnError, setReturnError] = useState('');
  const [modal, setModal] = useState<SettingsModal>();
  const draft = useSettingsEditor();
  const { configuration: settings, inspection, loaded, dirty, saved, saving, save } = draft;
  const helper = useRef<HTMLElement>(null);
  function showHelper() {
    helper.current?.focus();
    helper.current?.scrollIntoView({ block: 'nearest' });
  }
  const reviewButton = useRef<HTMLButtonElement>(null),
    saveButton = useRef<HTMLButtonElement>(null);
  const wasReviewing = useRef(false);
  useEffect(() => {
    if (wasReviewing.current && !draft.review && !modal)
      (draft.blocked ? reviewButton : saveButton).current?.focus();
    wasReviewing.current = !!draft.review;
  }, [draft.review, draft.blocked, modal]);
  const providerTest = useProviderTest();
  const { testing, notice } = providerTest;
  const [presetSearch, setPresetSearch] = useState('');
  const [connectionTarget, setConnectionTarget] = useState<{
    key: string;
    chooseProfile?: boolean;
  }>();
  const connectionFocused = useCallback(() => setConnectionTarget(undefined), []);
  const [speechBusy, setSpeechBusy] = useState(false);
  const [actionBuilding, setActionBuilding] = useState(false);
  const configuration = configurationFor(settings);
  const defaultAction = configuration.recipes.find(
    (action) => action.id === configuration.selectedRecipeId,
  );
  const defaultPreset = defaultAction && recipePreset(configuration, defaultAction);
  const defaultBinding = defaultPreset && activePresetBinding(settings, defaultPreset);
  const missingConnection = defaultPreset?.connectionKey && !defaultBinding?.connection;
  const needsProfile =
    defaultBinding?.connection?.kind === 'openai-api' &&
    settings.sharedCredentials !== 'saul' &&
    !defaultBinding.localProfile;
  const pageSection = useRef<HTMLElement>(null);
  const linkedPage = useRef(initialPageActions);
  useEffect(() => {
    if (!loaded || !linkedPage.current || section !== 'reading') return;
    linkedPage.current = false;
    pageSection.current?.focus();
    pageSection.current?.scrollIntoView({ block: 'start' });
  }, [loaded, section]);
  const selectedPreset = draft.selectedPreset;
  const linkedProfile = localProfile(settings, repairProfile);
  const appliedPresetLink = useRef(false);
  const selectPreset = draft.edit;
  const linkedPreset = configuration.presets.find((preset) => preset.id === initialPresetId)?.id;
  useEffect(() => {
    if (!loaded || appliedPresetLink.current || !linkedPreset) return;
    appliedPresetLink.current = true;
    selectPreset({ type: 'select-preset', id: linkedPreset });
    setModal({ kind: 'preset', mode: 'edit' });
  }, [linkedPreset, loaded, selectPreset]);
  const error = draft.error || providerTest.error;

  function update(patch: Partial<SettingsPreferences>) {
    providerTest.clear();
    void draft.commitEdit({ type: 'settings', patch });
  }
  const test = (mode: 'endpoint' | 'generation') =>
    providerTest.test(mode, draft.configurationForProviderTest(), selectedPreset?.id);
  const locked = testing || speechBusy;
  useLayoutEffect(() => {
    onDirty?.(dirty || connectionDirty);
  }, [onDirty, dirty, connectionDirty]);

  const closeModalNow = useCallback(
    async (after?: () => void) => {
      if (!(await draft.discard())) return;
      providerTest.clear();
      setModal(undefined);
      after?.();
    },
    [draft, providerTest],
  );
  const closeModal = useCallback(
    (after?: () => void) => {
      if (!dirty) {
        void closeModalNow(after);
        return;
      }
      requestConfirmation({
        title: 'Discard unsaved changes?',
        message: draft.blocked
          ? 'Reload saved settings and discard local edits. A change that already reached storage will remain saved.'
          : 'This discards the edits in this dialog.',
        action: 'Discard',
        onConfirm: () => void closeModalNow(after),
      });
    },
    [dirty, draft.blocked, closeModalNow, requestConfirmation],
  );
  const saveModal = useCallback(async () => {
    providerTest.clear();
    const ok = await save();
    if (ok) setModal(undefined);
  }, [providerTest, save]);

  const openPresetModal = useCallback(
    (mode: 'edit' | 'add', id?: string) => {
      providerTest.clear();
      if (mode === 'add') draft.edit({ type: 'add-preset', id: crypto.randomUUID() });
      else if (id) draft.edit({ type: 'select-preset', id });
      setModal({ kind: 'preset', mode });
    },
    [draft, providerTest],
  );
  function confirmRemoval(type: 'remove-preset' | 'remove-recipe', name: string, shared: boolean) {
    requestConfirmation({
      title: type === 'remove-preset' ? 'Remove preset?' : 'Remove action?',
      message: `Remove “${name}” from ${shared ? 'Saul and EZ' : 'Saul'}?`,
      action: 'Remove',
      onConfirm: () => {
        // Removal changes the selection. Recover a failed write on the list,
        // never in an editor that now points to a different item.
        providerTest.clear();
        setModal(undefined);
        void draft.commitEdit({ type });
      },
    });
  }

  const openActionModal = useCallback(
    (mode: 'edit' | 'add', id?: string, addMode?: 'local') => {
      providerTest.clear();
      if (mode === 'add')
        draft.edit({ type: 'add-recipe', id: crypto.randomUUID(), mode: addMode });
      else if (id) draft.edit({ type: 'select-recipe', id });
      setModal({ kind: 'action', mode });
    },
    [draft, providerTest],
  );
  const openProfileModal = useCallback(
    (mode: 'edit' | 'add', id?: string) => {
      providerTest.clear();
      if (mode === 'add') {
        const nextId = crypto.randomUUID();
        draft.edit({ type: 'add-connection', id: nextId });
        setModal({ kind: 'profile', mode: 'add', id: nextId });
      } else if (id) {
        setModal({ kind: 'profile', mode: 'edit', id });
      }
    },
    [draft, providerTest],
  );
  const openConnectionModal = useCallback(
    (key: string) => {
      providerTest.clear();
      setModal({ kind: 'library-connection', key });
    },
    [providerTest],
  );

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
  const saveState = {
    dirty,
    saved,
    saving,
    save,
    blocked: draft.blocked,
    recoveryNotice: draft.recoveryNotice,
    reviewLatest: draft.reviewLatest,
    reload: draft.reload,
  };
  const providerTestState = {
    testing,
    notice,
    stop: providerTest.stop,
    clear: providerTest.clear,
  };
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
      {draft.review && !modal && (
        <SettingsRecovery
          review={draft.review}
          error={draft.error}
          apply={draft.applyReview}
          cancel={draft.cancelReview}
        />
      )}
      <fieldset
        className="stack settings-layout settings-fields"
        disabled={saving || (!!draft.review && !modal)}
        hidden={!!draft.review && !modal}
      >
        <fieldset
          className="stack settings-fields"
          disabled={!modal && !connectionDirty && (dirty || draft.blocked)}
        >
          {loaded &&
            settings.sharedCredentials === 'saul' &&
            settings.connections.map((connection) => (
              <ConnectionPresetWarnings
                key={connection.key}
                connection={connection}
                omitPresetId={
                  section === 'models' && modal?.kind === 'preset' ? selectedPreset?.id : undefined
                }
                presets={configuration.presets}
                edit={(id) => {
                  onSectionChange('models');
                  openPresetModal('edit', id);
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
              modal={
                modal?.kind === 'profile' || modal?.kind === 'library-connection'
                  ? modal
                  : undefined
              }
              openProfileModal={openProfileModal}
              openConnectionModal={openConnectionModal}
              closeModal={closeModal}
              onSave={saveModal}
              draft={saveState}
              error={error}
              chromeError={draft.chromeError}
              review={draft.review}
              applyReview={draft.applyReview}
              cancelReview={draft.cancelReview}
              edit={draft.edit}
              commitEdit={draft.commitEdit}
              disabled={locked}
              managementDisabled={locked || dirty || draft.blocked}
              manageConnection={draft.manageConnection}
              onDirty={setConnectionDirty}
              visible={section === 'connections'}
              showHelper={showHelper}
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
              showHelper={showHelper}
            />
          )}
          <section
            ref={helper}
            tabIndex={-1}
            aria-label="Credential helper"
            hidden={section !== 'connections'}
            className="credential-helper"
          >
            <SharedCredentialSettings
              owner={settings.sharedCredentials}
              disabled={locked || dirty || connectionDirty}
              change={draft.setCredentialOwner}
            />
          </section>
          {settings.sharedCredentials === 'saul' && section === 'connections' && (
            <SharedAPIKeyStatus disabled={locked || dirty} />
          )}
          <PresetSettings
            actions={draft.actions}
            presets={configuration.presets}
            defaultPresetId={defaultPreset?.id}
            selectedPresetId={draft.selectedPresetId}
            selectedPreset={selectedPreset}
            settings={{
              connections: settings.connections,
              profiles: settings.profiles,
              sharedCredentials: settings.sharedCredentials,
            }}
            inspection={inspection}
            visible={section === 'models'}
            modalMode={modal?.kind === 'preset' ? modal.mode : undefined}
            openModal={openPresetModal}
            closeModal={closeModal}
            onSave={saveModal}
            onRemove={() =>
              selectedPreset &&
              confirmRemoval(
                'remove-preset',
                selectedPreset.name,
                isSharedPreset(selectedPreset, settings.sharedPresetRevision),
              )
            }
            draft={saveState}
            providerTest={providerTestState}
            error={error}
            chromeError={draft.chromeError}
            review={draft.review}
            applyReview={draft.applyReview}
            cancelReview={draft.cancelReview}
            locked={locked}
            speechBusy={speechBusy}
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
          <ActionsSection
            actions={draft.actions}
            visible={section === 'reading'}
            configuration={configuration}
            recipeId={draft.selectedRecipeId}
            initialActionId={initialActionId}
            modalMode={modal?.kind === 'action' ? modal.mode : undefined}
            openModal={openActionModal}
            closeModal={() => closeModal()}
            onSave={saveModal}
            onRemove={(recipe) =>
              confirmRemoval('remove-recipe', recipe.name, !!recipe.sharedTarget)
            }
            draft={saveState}
            error={error}
            chromeError={draft.chromeError}
            review={draft.review}
            applyReview={draft.applyReview}
            cancelReview={draft.cancelReview}
            responseLanguage={settings.responseLanguage}
            contextPolicy={settings.contextPolicy}
            onEdit={draft.edit}
            onCommitEdit={draft.commitEdit}
            update={update}
          />
          {section === 'reading' &&
            defaultPreset &&
            (!defaultPreset.model.trim() ||
            defaultPreset.provider === 'chrome-ai' ||
            missingConnection ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onSectionChange('models');
                  openPresetModal('edit', defaultPreset.id);
                }}
              >
                {defaultPreset.name} · {missingConnection ? 'Choose connection' : 'Choose model'}
              </button>
            ) : (
              needsProfile &&
              defaultPreset.connectionKey && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    if (defaultPreset.connectionKey)
                      setConnectionTarget({
                        key: defaultPreset.connectionKey,
                        chooseProfile: true,
                      });
                    onSectionChange('connections');
                  }}
                >
                  Choose endpoint profile
                </button>
              )
            ))}
          <section
            hidden={section !== 'reading'}
            ref={pageSection}
            tabIndex={-1}
            className="settings-section settings-section-divider page-actions"
            aria-label="Page"
          >
            <h2 className="view-title">Page</h2>
            <CallSettings
              sharedActions={configuration.recipes.filter((r) => r.sharedTarget)}
              presets={configuration.presets}
              visible={section === 'reading'}
              settingsDirty={dirty}
              onBuildingChange={setActionBuilding}
            >
              <label className="field">
                PDF processing
                <select
                  aria-label="PDF processing"
                  disabled={saving}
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
                  PDF URL attachment requires a ChatGPT plan preset and a link OpenAI can open
                  without your browser sign-in. Local parsing sends extracted text only. This
                  setting applies to new calls and Run again; Retry keeps the saved method.
                </p>
              </details>
            </CallSettings>
          </section>
          <section
            className="access-settings"
            hidden={section !== 'preferences'}
            aria-label="Access"
          >
            <h2 className="view-title">Access</h2>
            <AgentAccess />
            <NativeBridge />
            <AppVersion />
          </section>
        </fieldset>
        {!modal && (
          <SettingsFeedback
            draft={saveState}
            providerTest={providerTestState}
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
        )}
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
