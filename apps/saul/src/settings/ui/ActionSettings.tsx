import { ControlLabel } from '../../ui/ControlLabel';
import { sharedWrite } from '../../../shared/model/action.ts';
import { configurationNameLimit } from '../../../shared/model/presets.ts';
import { useEffect, useRef, useState } from 'react';
import { ControlIcon } from '../../ui/ControlIcon';
import { ActionLabel } from '../../ui/ActionLabel';
import type { Recipe } from '../../../shared/model/presets.ts';
import type { ReadingConfiguration } from '../../configuration/definition';
import type { SettingsOperations, SettingsEdit } from '../draft';
import { parseTemplate, recipePreset, TEMPLATE_FIELDS } from '../../configuration/definition';

export function ActionSettings({
  actions,
  configuration,
  recipeId,
  initialActionId,
  onEdit,
}: {
  actions: SettingsOperations;
  configuration: ReadingConfiguration;
  recipeId: string;
  initialActionId?: string;
  onEdit: (edit: SettingsEdit) => void;
}) {
  const recipe =
    configuration.recipes.find((item) => item.id === recipeId) || configuration.recipes[0]!;
  const add = actions['add-recipe'];
  const preset = recipePreset(configuration, recipe);
  const presetField = useRef<HTMLSelectElement>(null);
  const openedLink = useRef(false);
  const [focusPresetFor, setFocusPresetFor] = useState<string>();
  useEffect(() => {
    if (!initialActionId || openedLink.current) return;
    openedLink.current = true;
    if (!configuration.recipes.some((item) => item.id === initialActionId)) return;
    onEdit({ type: 'select-recipe', id: initialActionId });
    setFocusPresetFor(initialActionId);
  }, [initialActionId, configuration.recipes, onEdit]);
  useEffect(() => {
    if (focusPresetFor !== recipe.id) return;
    presetField.current?.focus();
    setFocusPresetFor(undefined);
  }, [focusPresetFor, recipe.id]);
  let templateError = '';
  try {
    const parsed = parseTemplate(recipe.template);
    if (recipe.sharedTarget && parsed.fields.length !== 1)
      templateError = 'Shared Actions accept {{text}} only. Edit the copy or keep it local.';
  } catch (error) {
    templateError = (error as Error).message;
  }
  function update(patch: Partial<Recipe>) {
    onEdit({ type: 'recipe', patch });
  }
  return (
    <div className="stack">
      <div>
        <div className="action-binding-columns small muted">
          <span className="row">
            Action
            <button
              className="btn icon quiet"
              disabled={!add.enabled}
              onClick={() => onEdit({ type: 'add-recipe', id: crypto.randomUUID() })}
              aria-label="Add action"
              title={add.reason ?? 'Add action'}
            >
              <ControlIcon symbol="add" />
            </button>
          </span>
          <span>Preset</span>
        </div>
        <ul aria-label="Reading actions" className="action-bindings">
          {configuration.recipes.map((item) => {
            const bound = recipePreset(configuration, item);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="settings-link"
                  aria-pressed={item.id === recipe.id}
                  onClick={() => {
                    onEdit({ type: 'select-recipe', id: item.id });
                    if (!bound) setFocusPresetFor(item.id);
                  }}
                >
                  <span>
                    {item.name}
                    {item.sharedTarget && <span className="badge">Shared</span>}
                    {item.id === configuration.selectedRecipeId && (
                      <span className="badge">Default</span>
                    )}
                  </span>
                  <span>{bound?.name ?? <strong>Choose preset</strong>}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <section className="stack" aria-label={`Edit ${recipe.name}`}>
        <div className="row between">
          <h3 className="view-title">{recipe.name}</h3>
          {preset && recipe.id !== configuration.selectedRecipeId && (
            <button
              type="button"
              className="btn"
              onClick={() => onEdit({ type: 'default-recipe', id: recipe.id })}
            >
              Make default
            </button>
          )}
        </div>
        {configuration.selectedRecipeId.startsWith('missing:') && (
          <p role="alert">The shared default was deleted. Choose a new default Action.</p>
        )}
        {recipe.sharedTarget === 'agent' && (
          <p role="alert">Agent execution is unavailable. Choose a model to repair this Action.</p>
        )}
        <label className="field">
          Default preset
          <select
            ref={presetField}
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
        <details key={recipe.id} open={!!recipe.sharedTarget}>
          <summary aria-label="Edit action">
            <ControlLabel symbol="edit" label="Edit action" />
          </summary>
          <div className="stack settings-disclosure">
            <label className="field">
              Action name
              <input
                maxLength={configurationNameLimit}
                value={recipe.name}
                onChange={(event) => update({ name: event.target.value })}
              />
            </label>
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
                Saul and EZ share instructions. Each app supplies its own text. Instructions control
                language. Only selections can include extra context.
              </p>
            )}
            <details open={!recipe.sharedTarget || !!templateError}>
              <summary>Prompt template</summary>
              <label className="field">
                Use {recipe.sharedTarget ? '{{text}} only' : 'enabled fields'}
                <textarea
                  aria-label="Prompt template"
                  rows={5}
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
                  Text is required. Other fields use enabled page context and must be available when
                  referenced. Values are inserted literally. Context already used in the template is
                  not repeated.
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
                  rows={8}
                  value={recipe.systemPrompt}
                  onChange={(event) => update({ systemPrompt: event.target.value })}
                />
              </label>
            </details>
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
              <button
                type="button"
                className="btn danger"
                disabled={!actions['remove-recipe'].enabled}
                onClick={() => onEdit({ type: 'remove-recipe' })}
                aria-label="Remove action"
                title={actions['remove-recipe'].reason ?? 'Remove action'}
              >
                <ActionLabel short="Remove" full="Remove action" />
              </button>
            </div>
          </div>
        </details>
      </section>
      <div className="row">
        {configuration.presets.some(sharedWrite) && (
          <button
            type="button"
            className="btn"
            disabled={!add.local.enabled}
            title={add.local.reason}
            onClick={() => onEdit({ type: 'add-recipe', mode: 'local', id: crypto.randomUUID() })}
          >
            Add local
          </button>
        )}
        {actions['add-illustrate'].visible && (
          <button
            className="btn"
            disabled={!actions['add-illustrate'].enabled}
            title={actions['add-illustrate'].reason}
            onClick={() => onEdit({ type: 'add-illustrate' })}
          >
            Add Illustrate
          </button>
        )}
      </div>
    </div>
  );
}
