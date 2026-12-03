import { ActionLabel } from '../../ui/ActionLabel';
import { AppVersion } from './AppVersion';
import { RecipeSettings } from './RecipeSettings';
import {
  recipePreset,
  type ReadingConfiguration,
  type Configuration,
} from '../../configuration/definition';
import type { SettingsEdit, SettingsPreferences } from '../draft';
import type { SettingsSection } from './settings-sections';

export function ReadingSettings({
  section,
  configuration,
  recipeId,
  initialActionId,
  responseLanguage,
  contextPolicy,
  onEdit,
  update,
  onSectionChange,
}: {
  section: SettingsSection;
  configuration: ReadingConfiguration;
  recipeId: string;
  initialActionId?: string;
  responseLanguage: Configuration['responseLanguage'];
  contextPolicy: Configuration['contextPolicy'];
  onEdit: (edit: SettingsEdit) => void;
  update: (patch: Partial<Pick<SettingsPreferences, 'responseLanguage' | 'contextPolicy'>>) => void;
  onSectionChange: (section: SettingsSection) => void;
}) {
  const defaultAction = configuration.recipes.find(
    (recipe) => recipe.id === configuration.selectedRecipeId,
  );
  const missingCount = configuration.recipes.filter(
    (recipe) => !recipePreset(configuration, recipe),
  ).length;
  const responseLanguageField = (
    <label className="field">
      Response language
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
    </label>
  );
  return (
    <section
      hidden={section !== 'overview' && section !== 'reading'}
      className="settings-section"
      aria-label={section === 'overview' ? 'Overview' : 'Actions'}
    >
      <h2 className="view-title">{section === 'overview' ? 'Settings' : 'Actions'}</h2>
      <div hidden={section !== 'overview'} className="settings-overview">
        <AppVersion />
        {section === 'overview' && responseLanguageField}
        <button className="settings-link" onClick={() => onSectionChange('models')}>
          <span>Presets</span>
          <span>
            {configuration.presets.length}
            <span aria-hidden="true"> ›</span>
          </span>
        </button>
        <button className="settings-link" onClick={() => onSectionChange('reading')}>
          <span>Actions</span>
          <span>
            {missingCount
              ? `${missingCount} ${missingCount === 1 ? 'needs' : 'need'} a preset`
              : defaultAction?.name}
            <span aria-hidden="true"> ›</span>
          </span>
        </button>
        <button className="settings-link" onClick={() => onSectionChange('calls')}>
          <span>Calls</span>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <div hidden={section !== 'reading'} className="stack">
        <RecipeSettings
          configuration={configuration}
          recipeId={recipeId}
          initialActionId={section === 'reading' ? initialActionId : undefined}
          onEdit={onEdit}
        />
        {section === 'reading' && responseLanguageField}
        <details>
          <summary aria-label="Include with selected text" title="Include with selected text">
            <ActionLabel short="Context" full="Include with selected text" />
          </summary>
          <div className="stack settings-disclosure">
            <p className="small muted standard-only">
              Checked page information is sent to your model with the selection.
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
    </section>
  );
}
