import { ControlLabel } from '../../ui/ControlLabel';
import type { ReactNode, Ref } from 'react';
import { ControlIcon } from '../../ui/ControlIcon';
import type { useSettingsEditor } from './useSettingsEditor';
import type { useProviderTest } from './useProviderTest';
import type { SettingsSection } from './settings-sections';
import { SettingsError } from './SettingsError';

export type SaveState = Pick<
  ReturnType<typeof useSettingsEditor>,
  'dirty' | 'saved' | 'saving' | 'blocked' | 'recoveryNotice' | 'save' | 'reviewLatest' | 'reload'
>;
export type ProviderTestState = Pick<
  ReturnType<typeof useProviderTest>,
  'testing' | 'notice' | 'stop' | 'clear'
>;

export function SettingsModalFooter({
  draft,
  providerTest,
  error,
  chromeError,
  speechBusy = false,
  left,
  onCancel,
  onSave,
}: {
  draft: SaveState;
  providerTest?: ProviderTestState;
  error: string;
  chromeError?: string;
  speechBusy?: boolean;
  left?: ReactNode;
  onCancel: () => void;
  onSave: () => void;
}) {
  const testing = providerTest?.testing ?? false;
  const notice = providerTest?.notice ?? '';
  const { dirty, saving, blocked } = draft;
  const busy = testing || saving || speechBusy;
  return (
    <div className="stack settings-modal-footer">
      {testing && providerTest && (
        <div className="row between">
          <span role="status" className="small muted">
            Testing provider…
          </span>
          <button
            type="button"
            className="btn"
            onClick={providerTest.stop}
            aria-label="Stop test"
            title="Stop test"
          >
            <ControlLabel symbol="stop" />
          </button>
        </div>
      )}
      <SettingsError message={error} chromeError={chromeError} />
      {draft.recoveryNotice && (
        <p className="notice" role="status">
          {draft.recoveryNotice}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="row between">
        <div className="row">{left}</div>
        <div className="row">
          {blocked && (
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => {
                providerTest?.clear();
                void draft.reviewLatest();
              }}
            >
              Review latest
            </button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!dirty || busy || blocked}
            onClick={onSave}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Displays page-level operation errors, conflicts and background notices. */
export function SettingsFeedback({
  draft,
  providerTest,
  error,
  chromeError,
  speechBusy,
  showSave,
  actionBuilding,
  section,
  onSectionChange,
  saveButton,
  reviewButton,
}: {
  draft: SaveState;
  providerTest: ProviderTestState;
  error: string;
  chromeError?: string;
  speechBusy: boolean;
  showSave: boolean;
  actionBuilding: boolean;
  section: SettingsSection;
  onSectionChange: (section: SettingsSection) => void;
  saveButton: Ref<HTMLButtonElement>;
  reviewButton: Ref<HTMLButtonElement>;
}) {
  const { dirty, saved, saving, save } = draft;
  const { testing, notice } = providerTest;
  const readOnlySection = section === 'preferences';
  const showDraftActions = dirty || saving || draft.blocked;
  const showReloadOnly =
    !showDraftActions && !readOnlySection && (Boolean(error) || Boolean(draft.recoveryNotice));
  const showActions = showDraftActions || showReloadOnly;
  if (!showActions && !testing && !actionBuilding && !error && !draft.recoveryNotice && !notice)
    return null;
  const reloadLabel = dirty ? 'Discard settings draft…' : 'Reload saved settings';
  return (
    <div className="settings-save">
      {testing && (
        <div className="row">
          <span role="status" className="small muted">
            Testing provider…
          </span>
          <button
            className="btn"
            onClick={providerTest.stop}
            aria-label="Stop test"
            title="Stop test"
          >
            <ControlLabel symbol="stop" />
          </button>
        </div>
      )}
      {actionBuilding && section !== 'reading' && (
        <div className="row">
          <span role="status">Building call…</span>
          <button className="btn" onClick={() => onSectionChange('reading')}>
            Actions
          </button>
        </div>
      )}
      <SettingsError message={error} chromeError={chromeError} />
      {draft.recoveryNotice && (
        <p className="notice" role="status">
          {draft.recoveryNotice}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {showActions && (
        <div className="row between">
          <span className="small muted" role="status">
            {dirty && section === 'preferences' && 'Settings · '}
            {dirty ? <span>Unsaved changes</span> : saved ? 'Saved' : null}
          </span>
          {(showDraftActions || showReloadOnly) && (
            <div className="row">
              {draft.blocked && (
                <button
                  ref={reviewButton}
                  className="btn primary"
                  disabled={testing || saving || speechBusy}
                  onClick={() => {
                    providerTest.clear();
                    void draft.reviewLatest();
                  }}
                >
                  Review latest
                </button>
              )}
              <button
                className={dirty ? 'btn' : 'btn icon'}
                disabled={testing || saving || speechBusy}
                onClick={() => {
                  providerTest.clear();
                  void draft.reload();
                }}
                aria-label={reloadLabel}
                title={reloadLabel}
              >
                {dirty ? (
                  <ControlLabel symbol="discard" label="Discard…" />
                ) : (
                  <ControlIcon symbol="reload" />
                )}
              </button>
              {showDraftActions && showSave && !(readOnlySection && draft.blocked) && (
                <button
                  ref={saveButton}
                  className="btn primary"
                  disabled={!dirty || testing || saving || speechBusy || draft.blocked}
                  onClick={() => void save()}
                >
                  {saving ? (
                    'Saving…'
                  ) : (
                    <ControlLabel
                      symbol="save"
                      label={readOnlySection ? 'Save settings' : 'Save'}
                    />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
