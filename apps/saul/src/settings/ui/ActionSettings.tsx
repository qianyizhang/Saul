import { sharedWrite } from '../../../shared/model/action.ts';
import { configurationNameLimit } from '../../../shared/model/presets.ts';
import { useEffect, useRef } from 'react';
import { ControlIcon } from '../../ui/ControlIcon';
import { ActionLabel } from '../../ui/ActionLabel';
import { SettingsDialog } from '../../ui/SettingsDialog';
import type { Recipe } from '../../../shared/model/presets.ts';
import type { ReadingConfiguration } from '../../configuration/definition';
import type { SettingsOperations, SettingsEdit } from '../draft';
import { parseTemplate, recipePreset, TEMPLATE_FIELDS } from '../../configuration/definition';
import { SettingsModalFooter, type SaveState } from './SettingsFeedback';
import { SettingsRecovery } from './SettingsRecovery';
import type { RecoveryChoice, SettingsReview } from '../recovery';

export function ActionSettings({
  actions,
  configuration,
  recipeId,
  initialActionId,
  modalMode,
  openModal,
  closeModal,
  onSave,
  onRemove,
  draft,
  error,
  chromeError,
  review,
  applyReview,
  cancelReview,
  onEdit,
  onCommitEdit,
}: {
  actions: SettingsOperations;
  configuration: ReadingConfiguration;
  recipeId: string;
  initialActionId?: string;
  modalMode?: 'edit' | 'add';
  openModal: (mode: 'edit' | 'add', id?: string, addMode?: 'local') => void;
  closeModal: () => void;
  onSave: () => Promise<void>;
  onRemove: (recipe: Recipe) => void;
  draft: SaveState;
  error: string;
  chromeError?: string;
  review?: Pick<SettingsReview, 'changes'>;
  applyReview: (choices: Record<string, RecoveryChoice | undefined>) => void;
  cancelReview: () => void;
  onEdit: (edit: SettingsEdit) => void;
  onCommitEdit: (edit: SettingsEdit | SettingsEdit[]) => Promise<boolean>;
}) {
  const recipe =
    configuration.recipes.find((item) => item.id === recipeId) || configuration.recipes[0]!;
  const add = actions['add-recipe'];
  const preset = recipePreset(configuration, recipe);
  const presetFields = useRef(new Map<string, HTMLSelectElement | null>());
  const openedLink = useRef(false);
  useEffect(() => {
    if (!initialActionId || openedLink.current) return;
    openedLink.current = true;
    if (!configuration.recipes.some((item) => item.id === initialActionId)) return;
    onEdit({ type: 'select-recipe', id: initialActionId });
    presetFields.current.get(initialActionId)?.focus();
  }, [initialActionId, configuration.recipes, onEdit]);

  let templateError = '';
  try {
    const parsed = parseTemplate(recipe.template);
    if (recipe.sharedTarget && parsed.fields.length !== 1)
      templateError = 'Shared Actions accept {{text}} only. Edit the copy or keep it local.';
  } catch (err) {
    templateError = (err as Error).message;
  }
  function update(patch: Partial<Recipe>) {
    onEdit({ type: 'recipe', patch });
  }
  const modalOpen = Boolean(modalMode);
  return (
    <div className="stack">
      {configuration.selectedRecipeId.startsWith('missing:') && (
        <p role="alert">The shared default was deleted. Choose a new default Action.</p>
      )}
      <ul aria-label="Reading actions" className="action-bindings">
        {configuration.recipes.map((item) => {
          const bound = recipePreset(configuration, item);
          const compatible = configuration.presets.filter(
            (p) =>
              (!item.sharedTarget || sharedWrite(p)) &&
              (p.capability ?? 'write') === (item.capability ?? 'write'),
          );
          return (
            <li key={item.id} className="action-row">
              <button
                type="button"
                className="action-row-main"
                title={`Edit ${item.name}`}
                onClick={() => openModal('edit', item.id)}
              >
                <span className="action-row-title">
                  <strong>{item.name}</strong>
                  {item.sharedTarget && <span className="badge">Shared</span>}
                  {item.id === configuration.selectedRecipeId && (
                    <span className="badge">Default</span>
                  )}
                </span>
                <ControlIcon symbol="next" />
                {item.sharedTarget === 'agent' && (
                  <span className="small settings-item-warn">Needs model</span>
                )}
              </button>
              <div className="action-row-controls">
                <select
                  ref={(node) => {
                    presetFields.current.set(item.id, node);
                  }}
                  className="action-preset-select"
                  aria-label={`Default Model Preset for ${item.name}`}
                  disabled={draft.saving}
                  value={bound?.id ?? ''}
                  onChange={(event) => {
                    void onCommitEdit([
                      { type: 'select-recipe', id: item.id },
                      {
                        type: 'recipe',
                        patch: {
                          presetId: event.target.value,
                          ...(item.sharedTarget && { sharedTarget: 'model' }),
                        },
                      },
                    ]);
                  }}
                >
                  {!bound && (
                    <option value="" disabled>
                      Choose preset
                    </option>
                  )}
                  {compatible.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          );
        })}
      </ul>
      {(configuration.presets.some(sharedWrite) || actions['add-illustrate'].visible) && (
        <div className="row">
          {configuration.presets.some(sharedWrite) && (
            <button
              type="button"
              className="btn"
              disabled={!add.local.enabled || draft.saving}
              title={add.local.reason}
              onClick={() => openModal('add', undefined, 'local')}
            >
              Add local
            </button>
          )}
          {actions['add-illustrate'].visible && (
            <button
              type="button"
              className="btn"
              disabled={!actions['add-illustrate'].enabled || draft.saving}
              title={actions['add-illustrate'].reason}
              onClick={() => void onCommitEdit({ type: 'add-illustrate' })}
            >
              Add Illustrate
            </button>
          )}
        </div>
      )}
      {modalOpen && (
        <SettingsDialog
          title={modalMode === 'add' ? 'New action' : `Edit ${recipe.name || 'action'}`}
          busy={draft.saving}
          onClose={closeModal}
          footer={
            !review ? (
              <SettingsModalFooter
                draft={draft}
                error={error}
                chromeError={chromeError}
                left={
                  modalMode === 'edit' && (
                    <button
                      type="button"
                      className="btn danger"
                      disabled={
                        draft.saving ||
                        draft.dirty ||
                        draft.blocked ||
                        !actions['remove-recipe'].enabled
                      }
                      onClick={() => onRemove(recipe)}
                      aria-label="Remove action"
                      title={
                        draft.dirty
                          ? 'Save or cancel your changes first.'
                          : (actions['remove-recipe'].reason ?? 'Remove action')
                      }
                    >
                      <ActionLabel short="Remove" full="Remove action" />
                    </button>
                  )
                }
                onCancel={closeModal}
                onSave={() => void onSave()}
              />
            ) : undefined
          }
        >
          {review ? (
            <SettingsRecovery
              review={review}
              error={error}
              apply={applyReview}
              cancel={cancelReview}
            />
          ) : (
            <fieldset className="stack settings-fields" disabled={draft.saving}>
              {recipe.sharedTarget === 'agent' && (
                <p role="alert">
                  Agent execution is unavailable. Choose a model to repair this Action.
                </p>
              )}
              <label className="field">
                Action name
                <input
                  maxLength={configurationNameLimit}
                  value={recipe.name}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </label>
              <label className="field">
                Default preset
                <select
                  aria-label={`Default Model Preset for ${recipe.name}`}
                  aria-describedby={!preset ? 'action-preset-required' : undefined}
                  value={preset?.id ?? ''}
                  onChange={(event) =>
                    update({
                      presetId: event.target.value,
                      ...(recipe.sharedTarget && { sharedTarget: 'model' }),
                    })
                  }
                >
                  {!preset && (
                    <option value="" disabled>
                      Choose preset
                    </option>
                  )}
                  {configuration.presets
                    .filter(
                      (item) =>
                        (!recipe.sharedTarget || sharedWrite(item)) &&
                        (item.capability ?? 'write') === (recipe.capability ?? 'write'),
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              {!preset && (
                <p id="action-preset-required" className="small">
                  Choose a model preset to use {recipe.name}.
                </p>
              )}
              {!recipe.sharedTarget && (
                <label className="field">
                  Capability
                  <select
                    aria-label="Action capability"
                    value={recipe.capability ?? 'write'}
                    onChange={(event) =>
                      update({ capability: event.target.value as 'write' | 'draw' })
                    }
                  >
                    <option value="write">Write</option>
                    <option value="draw">Draw</option>
                  </select>
                </label>
              )}
              {preset && recipe.id !== configuration.selectedRecipeId && (
                <div className="row">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onEdit({ type: 'default-recipe', id: recipe.id })}
                  >
                    Make default
                  </button>
                </div>
              )}
              {recipe.sharedTarget && (
                <label className="toggle">
                  Include permitted context in Saul
                  <input
                    type="checkbox"
                    checked={!!recipe.includeContext}
                    onChange={(e) => update({ includeContext: e.target.checked })}
                  />
                </label>
              )}
              {recipe.sharedTarget && (
                <p className="small muted">
                  Saul and EZ share instructions. Each app supplies its own text. Instructions
                  control language. Only selections can include extra context.
                </p>
              )}
              <details open={!recipe.sharedTarget || !!templateError}>
                <summary>Prompt template</summary>
                <label className="field">
                  Use {recipe.sharedTarget ? '{{text}} only' : 'enabled fields'}
                  <textarea
                    aria-label="Prompt template"
                    rows={4}
                    value={recipe.template}
                    onChange={(event) => update({ template: event.target.value })}
                  />
                </label>
                {templateError && (
                  <p className="notice error" role="alert">
                    {templateError}
                  </p>
                )}
              </details>
              {!recipe.sharedTarget && (
                <details className="standard-only">
                  <summary aria-label="Template syntax" title="Template syntax">
                    <ActionLabel short="Syntax" full="Template syntax" />
                  </summary>
                  <p className="small muted">
                    {TEMPLATE_FIELDS.map((field) => `{{${field}}}`).join(' · ')}
                  </p>
                  <p className="small muted">
                    Text is required. Other fields use enabled page context and must be available
                    when referenced. Values are inserted literally. Context already used in the
                    template is not repeated.
                  </p>
                </details>
              )}
              <details open={!!recipe.sharedTarget}>
                <summary aria-label="System instructions" title="System instructions">
                  <ActionLabel short="Instructions" full="System instructions" />
                </summary>
                <label className="field">
                  <span className="sr-only">Action system instructions</span>
                  <textarea
                    aria-label="Action system instructions"
                    rows={6}
                    value={recipe.systemPrompt}
                    onChange={(event) => update({ systemPrompt: event.target.value })}
                  />
                </label>
              </details>
              {modalMode === 'edit' && (
                <div className="row">
                  <button
                    type="button"
                    className="btn"
                    disabled={!add.duplicate.enabled}
                    title={add.duplicate.reason}
                    onClick={() =>
                      onEdit({ type: 'add-recipe', mode: 'duplicate', id: crypto.randomUUID() })
                    }
                  >
                    Duplicate
                  </button>
                  {!recipe.sharedTarget &&
                    recipe.capability !== 'draw' &&
                    configuration.presets.some(sharedWrite) && (
                      <button
                        type="button"
                        className="btn"
                        disabled={!add.copy.enabled}
                        title={add.copy.reason}
                        onClick={() =>
                          onEdit({ type: 'add-recipe', mode: 'copy', id: crypto.randomUUID() })
                        }
                      >
                        Copy to Shared
                      </button>
                    )}
                </div>
              )}
            </fieldset>
          )}
        </SettingsDialog>
      )}
    </div>
  );
}
