import { ActionLabel } from '../../ui/ActionLabel';
import { ControlIcon } from '../../ui/ControlIcon';
import { ActionSettings } from './ActionSettings';
import { FormField } from '../../ui/FormField';
import { type ReadingConfiguration, type Configuration } from '../../configuration/definition';
import type { SettingsEdit, SettingsPreferences } from '../draft';
import { type DialogEditor } from './SettingsFeedback';

export function ActionsSection({
  editor,
  visible,
  configuration,
  recipeId,
  initialActionId,
  modalMode,
  openModal,
  onRemove,
  responseLanguage,
  contextPolicy,
  onEdit,
  onCommitEdit,
  update,
}: {
  editor: DialogEditor;
  visible: boolean;
  configuration: ReadingConfiguration;
  recipeId: string;
  initialActionId?: string;
  modalMode?: 'edit' | 'add';
  openModal: (mode: 'edit' | 'add', id?: string, addMode?: 'local') => void;
  onRemove: (recipe: ReadingConfiguration['recipes'][number]) => void;
  responseLanguage: Configuration['responseLanguage'];
  contextPolicy: Configuration['contextPolicy'];
  onEdit: (edit: SettingsEdit) => void;
  onCommitEdit: (edit: SettingsEdit | SettingsEdit[]) => Promise<boolean>;
  update: (patch: Partial<Pick<SettingsPreferences, 'responseLanguage' | 'contextPolicy'>>) => void;
}) {
  const { actions, draft } = editor;

  const add = actions['add-recipe'];
  const responseLanguageField = (
    <FormField
      label={<ActionLabel short="Response language" full="Response language for local Actions" />}
    >
      <select
        aria-label="Response language"
        disabled={draft.saving}
        value={responseLanguage || ''}
        onChange={(e) => update({ responseLanguage: e.target.value })}
      >
        <option value="">Match selected text</option>
        <option value="English">English</option>
        <option value="Chinese">中文</option>
        <option value="Spanish">Español</option>
        <option value="Japanese">日本語</option>
        <option value="French">Français</option>
        <option value="German">Deutsch</option>
      </select>
    </FormField>
  );
  return (
    <section hidden={!visible} className="settings-section" aria-label="Actions">
      <div className="row between settings-section-head">
        <h2 className="view-title">Selection</h2>
        <button
          type="button"
          className="btn icon"
          disabled={!add.enabled || draft.saving}
          onClick={() => openModal('add')}
          aria-label="Add action"
          title={add.reason ?? 'Add action'}
        >
          <ControlIcon symbol="add" />
        </button>
      </div>
      <div className="stack">
        <ActionSettings
          editor={editor}
          configuration={configuration}
          recipeId={recipeId}
          initialActionId={visible ? initialActionId : undefined}
          modalMode={visible ? modalMode : undefined}
          openModal={openModal}
          onRemove={onRemove}
          onEdit={onEdit}
          onCommitEdit={onCommitEdit}
        />
        <div className="stack settings-section-divider">
          {responseLanguageField}
          <details>
            <summary aria-label="Include with selected text" title="Include with selected text">
              <ActionLabel short="Context" full="Include with selected text" />
            </summary>
            <div className="stack settings-disclosure">
              <p className="small muted standard-only">
                Shared Actions include these fields only when you enable context for that Action.
              </p>
              {(
                [
                  ['includeContainingParagraph', 'Surrounding paragraph'],
                  ['includeContainingHeading', 'Section heading'],
                  ['includePageMetadata', 'Page title and URL'],
                ] as const
              ).map(([key, label]) => (
                <label className="toggle" key={key}>
                  {label}
                  <input
                    type="checkbox"
                    disabled={draft.saving}
                    checked={contextPolicy[key]}
                    onChange={(e) =>
                      update({
                        contextPolicy: { ...contextPolicy, [key]: e.target.checked },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
