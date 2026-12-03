import type { ReadingOperations } from '../contract';
import React, { useId, useRef } from 'react';
import { useAnchoredPosition } from '../../ui/useAnchoredPosition';
import { ControlIcon } from '../../ui/ControlIcon';

interface FloatingTriggerProps {
  range: Range;
  onTrigger: () => void;
  onAnnotate: () => void;
  recipes: ReadingOperations['policy']['result']['recipes'];
  outputFormat: 'png' | 'gif';
  onOutputFormat: (value: 'png' | 'gif') => void;
  recipeId: string;
  onRecipe: (id: string) => void;
  onChoosePreset: (id: string) => void;
}

export const FloatingTrigger: React.FC<FloatingTriggerProps> = ({
  range,
  onTrigger,
  onAnnotate,
  recipes,
  recipeId,
  onRecipe,
  onChoosePreset,
  outputFormat,
  onOutputFormat,
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const speedLabel = useId();
  const style = useAnchoredPosition(range, triggerRef, 'bottom-end');
  const recipe = recipes.find((item) => item.id === recipeId);
  const actionLabel = recipe && `${recipe.name} & open`;

  return (
    <div
      ref={triggerRef}
      role="group"
      aria-label="Selection actions"
      style={{ ...style, maxWidth: 'min(calc(100vw - 24px), 24rem)' }}
      className="selection-trigger saul-elevated"
    >
      <button type="button" onClick={onAnnotate} className="selection-annotate">
        Annotate
      </button>
      {recipe?.presetAvailable ? (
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
            aria-describedby={recipe.fast ? speedLabel : undefined}
            title={actionLabel}
            className="selection-run"
          >
            <ControlIcon symbol="regenerate" />
            <span className="truncate">{actionLabel}</span>
            {recipe.fast && <span id={speedLabel}>Fast</span>}
          </button>
        </>
      ) : recipe ? (
        <div className="selection-unavailable">
          <div role="status" className="selection-reason">
            {recipe.name} needs a preset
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
