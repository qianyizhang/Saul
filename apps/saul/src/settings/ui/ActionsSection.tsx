import { ActionLabel } from '../../ui/ActionLabel';
import { ActionSettings } from './ActionSettings';
import { SettingsSection } from '../../ui/SettingsSection';
import { FormField } from '../../ui/FormField';
import { type ReadingConfiguration, type Configuration } from '../../configuration/definition';
import type { SettingsEdit, SettingsPreferences, SettingsOperations } from '../draft';

export function ActionsSection({
  actions,
  visible,
  configuration,
  recipeId,
  initialActionId,
  responseLanguage,
  contextPolicy,
  onEdit,
  update,
}: {
  actions: SettingsOperations;
  visible: boolean;
  configuration: ReadingConfiguration;
  recipeId: string;
  initialActionId?: string;
  responseLanguage: Configuration['responseLanguage'];
  contextPolicy: Configuration['contextPolicy'];
  onEdit: (edit: SettingsEdit) => void;
  update: (patch: Partial<Pick<SettingsPreferences, 'responseLanguage' | 'contextPolicy'>>) => void;
}) {
  const responseLanguageField = (
    <FormField label="Response language for local Actions">
      <select
        aria-label="Response language"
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
    <SettingsSection label="Actions" visible={visible}>
      <div className="stack">
        <ActionSettings
          actions={actions}
          configuration={configuration}
          recipeId={recipeId}
          initialActionId={visible ? initialActionId : undefined}
          onEdit={onEdit}
        />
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
    </SettingsSection>
  );
}
