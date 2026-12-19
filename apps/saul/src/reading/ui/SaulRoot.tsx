import { DEFAULT_IMAGE_OPTIONS } from '../../../shared/model/presets.ts';
import { useState, useCallback, useSyncExternalStore } from 'react';
import {
  annotateRange,
  getAnnotationCount,
  openAnnotationIndex,
  subscribeAnnotationCount,
  setAnnotationDockClearance,
} from '../../annotations/capture';
import { useReadingSession } from '../content-session';
import { FloatingTrigger } from './FloatingTrigger';
import { ExplanationCard } from './ExplanationCard';
import { runLabel } from '../../ui/status';
import { Notice } from '../../ui/Notice';
import { ControlIcon } from '../../ui/ControlIcon';

export function SaulRoot({ isContextValid }: { isContextValid: () => boolean }) {
  const {
    active,
    cardKey,
    attachment,
    captured,
    dismissSelection,
    busy,
    recipes,
    recipeChoice,
    defaultRecipeId,
    outputFormat,
    setOutputFormat,
    chooseRecipe,
    choosePreset,
    openApiProfile,
    explain,
    pinned,
    minimum,
    reuse,
    togglePinned,
    close,
    action,
    followUpDrafts,
    setFollowUpDrafts,
    loadRuns,
    passages,
    list,
    open,
    toggleList,
    toast,
    dismissToast,
    errorsMuted,
    muting,
    muteErrors,
    unread,
    attachmentState,
  } = useReadingSession(isContextValid);
  const annotationCount = useSyncExternalStore(subscribeAnnotationCount, getAnnotationCount);
  const hasExplanations = passages.length > 0 || list;
  const hasAnnotations = annotationCount > 0;
  const repairProfileId = toast?.repairProfileId;
  const [dockClearance, setDockClearance] = useState<number>();
  // Only reserve the persistent controls. The expanded page list is transient.
  const measureDock = useCallback((group: HTMLDivElement | null) => {
    if (!group) return;
    const dock = group.parentElement!;
    const measure = () => {
      const style = getComputedStyle(dock);
      const clearance = Math.ceil(
        group.getBoundingClientRect().height +
          Number.parseFloat(style.bottom) +
          Number.parseFloat(style.rowGap),
      );
      setDockClearance(clearance);
      dock.parentElement?.style.setProperty('--saul-dock-clearance', `${clearance}px`);
      setAnnotationDockClearance(clearance);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(group, { box: 'border-box' });
    measure();
    return () => {
      observer.disconnect();
      dock.parentElement?.style.removeProperty('--saul-dock-clearance');
      setDockClearance(undefined);
      setAnnotationDockClearance(undefined);
    };
  }, []);
  return (
    <>
      {captured && !busy && (
        <FloatingTrigger
          range={captured.range}
          onAnnotate={() => {
            annotateRange(captured.range);
            dismissSelection();
          }}
          onTrigger={() => void explain(captured, false, 'open')}
          recipes={recipes}
          recipeId={recipeChoice || defaultRecipeId}
          onRecipe={chooseRecipe}
          onChoosePreset={(id) => void choosePreset(id)}
          outputFormat={
            outputFormat ??
            recipes.find((r) => r.id === (recipeChoice || defaultRecipeId))?.outputFormat ??
            DEFAULT_IMAGE_OPTIONS.outputFormat
          }
          onOutputFormat={setOutputFormat}
        />
      )}
      {active && (
        <ExplanationCard
          key={cardKey}
          dockClearance={dockClearance}
          range={attachment?.state === 'attached' ? attachment.range : null}
          passage={active}
          pinned={pinned}
          busy={busy}
          minimum={minimum}
          reuse={
            reuse?.id === active.snapshot.id
              ? reuse.comparison || { fields: [], error: 'Checking current input…' }
              : undefined
          }
          onRunCurrent={
            reuse?.id === active.snapshot.id
              ? () => void explain(reuse.selection, true, 'open')
              : undefined
          }
          onPin={togglePinned}
          onClose={close}
          onStop={() => void action({ action: 'stop', selectionId: active.snapshot.id })}
          onBookmark={() =>
            void action({
              action: 'bookmark',
              selectionId: active.snapshot.id,
              bookmarked: !active.bookmarked,
            })
          }
          followUpDraft={followUpDrafts[active.snapshot.id] || ''}
          onFollowUpDraft={(value) =>
            setFollowUpDrafts((drafts) => ({ ...drafts, [active.snapshot.id]: value }))
          }
          onRetry={async (instruction) => {
            const result = await action({
              action: 'regenerate',
              submissionId: crypto.randomUUID(),
              selectionId: active.snapshot.id,
              instruction,
              runId: instruction === undefined ? active.latest.id : active.completed?.id,
            });
            return !!result && 'reused' in result && !result.reused;
          }}
          loadRuns={() => loadRuns(active.snapshot.id)}
        />
      )}
      {(hasExplanations || hasAnnotations) && (
        <div className="reading-dock">
          {list && (
            <section aria-label="Page explanations" className="reading-dock-list saul-elevated">
              <h2 className="reading-dock-title">On this page</h2>
              {!passages.length && <p>No explanations yet.</p>}
              {passages.map((p) => (
                <button
                  className="reading-dock-entry"
                  key={p.snapshot.id}
                  onClick={() => open(p.snapshot.id, true)}
                >
                  <span className="reading-dock-subject truncate">{p.snapshot.text}</span>
                  <span className="reading-dock-status">
                    {p.unread ? 'New · ' : ''}
                    {runLabel(p.latest.status)}
                    {attachmentState(p.snapshot.id) !== 'attached' ? ' · location unavailable' : ''}
                  </span>
                </button>
              ))}
            </section>
          )}
          <div
            ref={measureDock}
            role="group"
            aria-label="Corner dock"
            className="reading-dock-group saul-elevated"
          >
            {hasExplanations && (
              <button
                type="button"
                className="reading-dock-action"
                aria-label="Page explanations"
                aria-expanded={list}
                onClick={toggleList}
              >
                Saul · {passages.length}
                {unread ? ` · ${unread} new` : ''}
              </button>
            )}
            {hasExplanations && hasAnnotations && (
              <span className="reading-dock-divider" aria-hidden="true" />
            )}
            {hasAnnotations && (
              <button
                type="button"
                className="reading-dock-action"
                onClick={(event) => {
                  if (event.isTrusted) openAnnotationIndex();
                }}
              >
                <span className="reading-dock-dot" aria-hidden="true" />
                <span>Annotations {annotationCount}</span>
              </button>
            )}
          </div>
        </div>
      )}
      {toast && !list && (!toast.error || errorsMuted === false) && (
        <Notice tone={toast.error ? 'danger' : 'info'} className="reading-toast saul-elevated">
          <span>{repairProfileId ? 'API key is missing.' : toast.text}</span>
          {repairProfileId && (
            <button
              type="button"
              className="reading-toast-action"
              aria-label="Add API key"
              onClick={(event) => {
                if (event.isTrusted) void openApiProfile(repairProfileId);
              }}
            >
              API key
            </button>
          )}
          {toast.error && (
            <button
              className="reading-toast-action"
              aria-label="Mute error notifications"
              title="Mute error toasts on all pages. Turn them back on in Saul Settings."
              disabled={muting}
              onClick={() => void muteErrors()}
            >
              {muting ? 'Muting…' : 'Mute'}
            </button>
          )}
          {toast.id && (
            <button className="reading-toast-action" onClick={() => open(toast.id!, true)}>
              View
            </button>
          )}
          <button
            className="btn icon reading-toast-close"
            aria-label="Dismiss notification"
            onClick={dismissToast}
          >
            <ControlIcon symbol="close" />
          </button>
        </Notice>
      )}
    </>
  );
}
