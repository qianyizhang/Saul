import { useSyncExternalStore } from 'react';
import {
  annotateRange,
  getAnnotationCount,
  openAnnotationIndex,
  subscribeAnnotationCount,
} from '../../annotations/capture';
import { useReadingSession } from '../content-session';
import { FloatingTrigger } from './FloatingTrigger';
import { ExplanationCard } from './ExplanationCard';
import { runLabel } from './run-status';

export function SaulRoot({ isContextValid }: { isContextValid: () => boolean }) {
  const {
    active,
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
            'png'
          }
          onOutputFormat={setOutputFormat}
        />
      )}
      {active && (
        <ExplanationCard
          key={active.snapshot.id}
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
              runId: (active.completed || active.latest).id,
            });
            return !!result && 'reused' in result && !result.reused;
          }}
          loadRuns={() => loadRuns(active.snapshot.id)}
        />
      )}
      {(hasExplanations || hasAnnotations) && (
        <div
          className="fixed bottom-3 right-3 flex flex-col items-end gap-2 font-sans text-xs text-muted"
          style={{ zIndex: 2147483646 }}
        >
          {list && (
            <section
              aria-label="Page explanations"
              className="w-72 max-h-80 overflow-auto bg-surface border border-line rounded-panel saul-elevated p-3"
            >
              <h2 className="font-semibold mb-2">On this page</h2>
              {!passages.length && <p>No explanations yet.</p>}
              {passages.map((p) => (
                <button
                  className="block text-left w-full p-2 rounded hover:bg-subtle focus-visible:outline-2 focus-visible:outline-accent"
                  key={p.snapshot.id}
                  onClick={() => open(p.snapshot.id, true)}
                >
                  <span className="block truncate font-medium">{p.snapshot.text}</span>
                  <span>
                    {p.unread ? 'New · ' : ''}
                    {runLabel(p.latest.status)}
                    {attachmentState(p.snapshot.id) !== 'attached' ? ' · location unavailable' : ''}
                  </span>
                </button>
              ))}
            </section>
          )}
          <div
            role="group"
            aria-label="Corner dock"
            className="inline-flex items-center bg-surface border border-line rounded-full saul-elevated"
          >
            {hasExplanations && (
              <button
                type="button"
                className="min-h-8 px-3 py-1.5 font-medium tabular-nums text-ink hover:bg-subtle first:rounded-l-full last:rounded-r-full"
                aria-label="Page explanations"
                aria-expanded={list}
                onClick={toggleList}
              >
                Saul · {passages.length}
                {unread ? ` · ${unread} new` : ''}
              </button>
            )}
            {hasExplanations && hasAnnotations && (
              <span className="h-4 w-px bg-line shrink-0" aria-hidden="true" />
            )}
            {hasAnnotations && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 min-h-8 px-3 py-1.5 font-medium tabular-nums text-ink hover:bg-subtle first:rounded-l-full last:rounded-r-full"
                onClick={(event) => {
                  if (event.isTrusted) openAnnotationIndex();
                }}
              >
                <span className="w-2 h-2 rounded-full bg-accent shrink-0" aria-hidden="true" />
                <span>Annotations {annotationCount}</span>
              </button>
            )}
          </div>
        </div>
      )}
      {toast && !list && (!toast.error || errorsMuted === false) && (
        <div
          role={toast.error ? 'alert' : 'status'}
          className="fixed bottom-14 right-3 max-w-xs bg-surface text-ink font-sans text-sm border border-line rounded-control saul-elevated px-3 py-2"
          style={{ zIndex: 2147483647 }}
        >
          <span className={repairProfileId ? 'block pr-6' : undefined}>
            {repairProfileId ? 'API key is missing.' : toast.text}
          </span>
          {repairProfileId && (
            <button
              type="button"
              className="mt-1 min-h-6 text-accent underline"
              onClick={(event) => {
                if (event.isTrusted) void openApiProfile(repairProfileId);
              }}
            >
              Open API profile
            </button>
          )}
          {toast.error && (
            <button
              className="ml-3 text-accent underline"
              aria-label="Mute error notifications"
              title="Mute error toasts on all pages. Turn them back on in Saul Settings."
              disabled={muting}
              onClick={() => void muteErrors()}
            >
              {muting ? 'Muting…' : 'Mute'}
            </button>
          )}
          {toast.id && (
            <button className="ml-3 text-accent underline" onClick={() => open(toast.id!, true)}>
              View
            </button>
          )}
          <button
            className={
              repairProfileId
                ? 'absolute right-1 top-1 min-h-6 min-w-6 text-muted'
                : 'ml-3 text-muted'
            }
            aria-label="Dismiss notification"
            onClick={dismissToast}
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
