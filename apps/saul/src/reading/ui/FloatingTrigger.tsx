import type { ReadingOperations } from '../contract';
import React, { useId, useRef } from 'react';
import { useAnchoredPosition } from './useAnchoredPosition';
import { ChevronDown, Sparkles } from 'lucide-react';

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
      className="flex items-stretch bg-accent text-on-accent text-xs font-sans font-medium rounded-control saul-elevated border border-accent select-none"
    >
      <button
        type="button"
        onClick={onAnnotate}
        className="shrink-0 px-2.5 py-1.5 rounded-l-control border-r border-on-accent/25 hover:bg-accent-hover"
      >
        Annotate
      </button>
      {recipe?.presetAvailable ? (
        <>
          {recipe.capability === 'draw' && (
            <select
              aria-label="Output format"
              value={outputFormat}
              onChange={(event) => onOutputFormat(event.target.value as 'png' | 'gif')}
              className="bg-transparent text-inherit px-1.5 py-1.5 min-w-0"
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
            className="flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2.5 py-1.5 hover:bg-accent-hover"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{actionLabel}</span>
            {recipe.fast && <span id={speedLabel}>Fast</span>}
          </button>
        </>
      ) : recipe ? (
        <div className="min-w-0 flex-1 px-2.5 text-center">
          <div role="status" className="break-words pt-1">
            {recipe.name} needs a preset
          </div>
          <button
            type="button"
            className="rounded-control px-1 pb-1 underline hover:bg-accent-hover pointer-coarse:min-h-11"
            onClick={(event) => {
              event.stopPropagation();
              onChoosePreset(recipe.id);
            }}
          >
            Choose preset
          </button>
        </div>
      ) : (
        <span className="px-2.5 py-1.5">
          {recipes.length ? 'Action unavailable' : 'Loading actions…'}
        </span>
      )}
      <div className="relative shrink-0 w-8 rounded-r-control border-l border-on-accent/25 hover:bg-accent-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-3px] has-[:focus-visible]:outline-on-accent pointer-coarse:min-h-11 pointer-coarse:w-11">
        <select
          aria-label="Action"
          title="Choose action"
          disabled={!recipes.length}
          value={recipeId}
          onChange={(event) => onRecipe(event.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        >
          {!recipe && (
            <option value={recipeId} disabled>
              Choose action
            </option>
          )}
          {recipes.map((item) => (
            <option className="text-ink bg-surface" key={item.id} value={item.id}>
              {item.name}
              {item.presetAvailable ? (item.fast ? ' · Fast' : '') : ' · Needs preset'}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 m-auto h-4 w-4"
        />
      </div>
    </div>
  );
};
