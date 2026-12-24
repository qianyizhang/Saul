import { ControlLabel } from '../../ui/ControlLabel';
import type { Ref } from 'react';
import { ControlIcon } from '../../ui/ControlIcon';
import type { useSettingsEditor } from './useSettingsEditor';
import type { useProviderTest } from './useProviderTest';
import type { SettingsSection } from './settings-sections';
import { SettingsError } from './SettingsError';

type SaveState = Pick<
  ReturnType<typeof useSettingsEditor>,
  'dirty' | 'saved' | 'saving' | 'blocked' | 'recoveryNotice' | 'save' | 'reviewLatest' | 'reload'
>;
type ProviderTestState = Pick<
  ReturnType<typeof useProviderTest>,
  'testing' | 'notice' | 'stop' | 'clear'
>;

/** Displays shared operation state; the coordinator owns lifetimes and focus recovery. */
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
  const readOnlySection = section === 'overview' || section === 'preferences';
  const showActions = !readOnlySection || dirty || draft.blocked;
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
      {actionBuilding && section !== 'calls' && (
        <div className="row">
          <span role="status">Building call…</span>
          <button className="btn" onClick={() => onSectionChange('calls')}>
            Calls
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
            {showSave && !(readOnlySection && draft.blocked) && (
              <button
                ref={saveButton}
                className="btn primary"
                disabled={!dirty || testing || saving || speechBusy || draft.blocked}
                onClick={save}
              >
                {saving ? (
                  'Saving…'
                ) : (
                  <ControlLabel symbol="save" label={readOnlySection ? 'Save settings' : 'Save'} />
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
