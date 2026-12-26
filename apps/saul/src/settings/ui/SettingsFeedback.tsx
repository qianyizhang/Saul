import { SettingsDialog } from '../../ui/SettingsDialog';
import { SettingsRecovery } from './SettingsRecovery';
import { ControlLabel } from '../../ui/ControlLabel';
import type { ReactNode, Ref } from 'react';
import { ControlIcon } from '../../ui/ControlIcon';
import type { useSettingsEditor } from './useSettingsEditor';
import type { useProviderTest } from './useProviderTest';
import type { SettingsSection } from './settings-sections';
import { SettingsError } from './SettingsError';

type Editor = ReturnType<typeof useSettingsEditor>;
type SaveState = Pick<
  Editor,
  'dirty' | 'saved' | 'saving' | 'blocked' | 'recoveryNotice' | 'save' | 'reviewLatest' | 'reload'
>;
export type ProviderTestState = Pick<
  ReturnType<typeof useProviderTest>,
  'testing' | 'notice' | 'stop' | 'clear'
>;

type FeedbackProps = {
  draft: SaveState;
  providerTest?: ProviderTestState;
  error: string;
  chromeError?: string;
  speechBusy?: boolean;
};

function feedback(
  { draft, providerTest, error, chromeError, speechBusy }: FeedbackProps,
  reviewButton?: Ref<HTMLButtonElement>,
) {
  const busy = draft.saving || !!providerTest?.testing || !!speechBusy;
  const testing = providerTest?.testing && (
    <>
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
    </>
  );
  const notices = (
    <>
      <SettingsError message={error} chromeError={chromeError} />
      {draft.recoveryNotice && (
        <p className="notice" role="status">
          {draft.recoveryNotice}
        </p>
      )}
      {providerTest?.notice && (
        <p className="notice" role="status">
          {providerTest.notice}
        </p>
      )}
    </>
  );
  const review = draft.blocked && (
    <button
      ref={reviewButton}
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
  );
  return { busy, testing, notices, review };
}

function SettingsModalFooter({
  left,
  onCancel,
  onSave,
  ...props
}: FeedbackProps & {
  left?: ReactNode;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { dirty, saving, blocked } = props.draft;
  const { busy, testing, notices, review } = feedback(props);
  return (
    <div className="stack settings-modal-footer">
      {testing && <div className="row between">{testing}</div>}
      {notices}
      <div className="row between">
        <div className="row">{left}</div>
        <div className="row">
          {review}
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

export type DialogEditor = Pick<
  Editor,
  'actions' | 'review' | 'applyReview' | 'cancelReview' | 'chromeError'
> & {
  draft: SaveState;
  error: string;
  close: (after?: () => void) => void;
  save: () => Promise<void>;
};

export function SettingsEditorDialog({
  title,
  editor,
  providerTest,
  speechBusy,
  disabled,
  left,
  children,
}: {
  title: string;
  editor: DialogEditor;
  providerTest?: ProviderTestState;
  speechBusy?: boolean;
  disabled?: boolean;
  left?: ReactNode;
  children: ReactNode;
}) {
  const { draft, error, chromeError, review, applyReview, cancelReview } = editor;
  const busy = draft.saving || !!providerTest?.testing;
  const close = () => editor.close();
  return (
    <SettingsDialog
      title={title}
      busy={busy}
      onClose={close}
      footer={
        !review && (
          <SettingsModalFooter
            draft={draft}
            providerTest={providerTest}
            error={error}
            chromeError={chromeError}
            speechBusy={speechBusy}
            left={left}
            onCancel={close}
            onSave={() => void editor.save()}
          />
        )
      }
    >
      {review ? (
        <SettingsRecovery review={review} error={error} apply={applyReview} cancel={cancelReview} />
      ) : (
        <fieldset className="stack settings-fields" disabled={busy || disabled}>
          {children}
        </fieldset>
      )}
    </SettingsDialog>
  );
}

/** Displays page-level operation errors, conflicts and background notices. */
export function SettingsFeedback({
  showSave,
  actionBuilding,
  section,
  onSectionChange,
  saveButton,
  reviewButton,
  ...props
}: FeedbackProps & {
  providerTest: ProviderTestState;
  showSave: boolean;
  actionBuilding: boolean;
  section: SettingsSection;
  onSectionChange: (section: SettingsSection) => void;
  saveButton: Ref<HTMLButtonElement>;
  reviewButton: Ref<HTMLButtonElement>;
}) {
  const { draft, providerTest, error } = props;
  const { dirty, saved, saving, save } = draft;
  const { busy, testing, notices, review } = feedback(props, reviewButton);
  const readOnlySection = section === 'preferences';
  const showDraftActions = dirty || saving || draft.blocked;
  const showActions =
    showDraftActions || (!readOnlySection && Boolean(error || draft.recoveryNotice));
  if (
    !showActions &&
    !testing &&
    !actionBuilding &&
    !error &&
    !draft.recoveryNotice &&
    !providerTest.notice
  )
    return null;
  const reloadLabel = dirty ? 'Discard settings draft…' : 'Reload saved settings';
  return (
    <div className="settings-save">
      {testing && <div className="row">{testing}</div>}
      {actionBuilding && section !== 'reading' && (
        <div className="row">
          <span role="status">Building call…</span>
          <button className="btn" onClick={() => onSectionChange('reading')}>
            Actions
          </button>
        </div>
      )}
      {notices}
      {showActions && (
        <div className="row between">
          <span className="small muted" role="status">
            {dirty && section === 'preferences' && 'Settings · '}
            {dirty ? <span>Unsaved changes</span> : saved ? 'Saved' : null}
          </span>
          <div className="row">
            {review}
            <button
              className={dirty ? 'btn' : 'btn icon'}
              disabled={busy}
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
                disabled={!dirty || busy || draft.blocked}
                onClick={() => void save()}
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
