import { ControlLabel } from '../../ui/ControlLabel';
import type { ReadingOperations } from '../contract';
import React, { useId } from 'react';
import { useOverlay } from '../../ui/useOverlay';
import { ControlIcon } from '../../ui/ControlIcon';

interface FloatingTriggerProps {
  minimum: boolean;
  range: Range;
  onTrigger: () => void;
  onAnnotate: () => void;
  recipes: ReadingOperations['policy']['result']['recipes'];
  outputFormat: 'png' | 'gif';
  onOutputFormat: (value: 'png' | 'gif') => void;
  recipeId: string;
  override?: string;
  onOverride: (value?: string) => void;
  onRecipe: (id: string) => void;
  onChoosePreset: (id: string) => void;
}

export const FloatingTrigger: React.FC<FloatingTriggerProps> = ({
  range,
  minimum,
  onTrigger,
  onAnnotate,
  recipes,
  override,
  onOverride,
  recipeId,
  onRecipe,
  onChoosePreset,
  outputFormat,
  onOutputFormat,
}) => {
  const { ref } = useOverlay(range, 'bottom-end');
  const speedLabel = useId();
  const recipe = recipes.find((item) => item.id === recipeId);
  const fast = recipe?.runWith?.find((p) => p.id === override)?.fast ?? recipe?.fast;
  const actionLabel = recipe && `${recipe.name} & open`;

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Selection actions"
      data-minimum={minimum}
      className="selection-trigger saul-elevated"
    >
      <button type="button" onClick={onAnnotate} className="selection-annotate">
        <ControlLabel symbol="annotations" label="Annotate" />
      </button>
      {recipe?.runWith && recipe.runWith.length > 0 && (
        <select
          aria-label="Run with"
          title="Run with"
          className="selection-format"
          value={override ?? recipe.presetId ?? ''}
          onChange={(e) =>
            onOverride(e.target.value === recipe.presetId ? undefined : e.target.value)
          }
        >
          {!recipe.presetId && (
            <option value="" disabled>
              Choose model
            </option>
          )}
          {recipe.runWith.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      {recipe && (recipe.presetAvailable || override) ? (
        <>
          {recipe.capability === 'draw' && (
            <select
              aria-label="Output format"
              value={outputFormat}
              onChange={(event) => onOutputFormat(event.target.value as 'png' | 'gif')}
              className="selection-format"
            >
              <option value="png">PNG</option>
              <option value="gif">GIF</option>
            </select>
          )}
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onTrigger();
            }}
            aria-label={actionLabel}
            aria-describedby={fast ? speedLabel : undefined}
            title={actionLabel}
            className="selection-run"
          >
            <ControlIcon symbol="regenerate" />
            <span className="truncate">{actionLabel}</span>
            {fast && <span id={speedLabel}>Fast</span>}
          </button>
        </>
      ) : recipe ? (
        <div className="selection-unavailable">
          <div role="status" className="selection-reason">
            {recipe.sharedTarget === 'agent'
              ? 'Agent unavailable'
              : recipe.name + ' needs a preset'}
          </div>
          <button
            type="button"
            className="selection-repair"
            onClick={(event) => {
              event.stopPropagation();
              onChoosePreset(recipe.id);
            }}
          >
            Choose preset
          </button>
        </div>
      ) : (
        <span className="selection-placeholder">
          {recipes.length ? 'Action unavailable' : 'Loading actions…'}
        </span>
      )}
      <div className="selection-picker">
        <select
          aria-label="Action"
          title="Choose action"
          disabled={!recipes.length}
          value={recipeId}
          onChange={(event) => onRecipe(event.target.value)}
          className="selection-action"
        >
          {!recipe && (
            <option value={recipeId} disabled>
              Choose action
            </option>
          )}
          {recipes.map((item) => (
            <option className="selection-option" key={item.id} value={item.id}>
              {item.name}
              {item.sharedTarget ? ' · Shared' : ''}
              {item.presetAvailable ? (item.fast ? ' · Fast' : '') : ' · Needs preset'}
            </option>
          ))}
        </select>
        <span className="selection-caret">
          <ControlIcon symbol="chevronDown" />
        </span>
      </div>
    </div>
  );
};
