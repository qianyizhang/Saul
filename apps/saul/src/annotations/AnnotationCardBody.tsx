import { ControlLabel } from '../ui/ControlLabel';
import { annotationTextLimit } from '../../shared/protocol/annotations.ts';
import { useId, type ReactNode, type Ref } from 'react';
import { Notice } from '../ui/Notice';

type DraftControls = {
  text: string;
  change: (value: string) => void;
  submit: () => void;
  cancel?: () => void;
  busy: boolean;
  disabled?: boolean;
  readOnlyWhileBusy?: boolean;
};

export function AnnotationTextForm({
  draft,
  id,
  label,
  placeholder,
  action,
  busyAction = 'Saving…',
  submitNote,
  fieldRef,
  rows = 3,
}: {
  draft: DraftControls;
  id?: string;
  label: string;
  placeholder: string;
  action: string;
  busyAction?: string;
  submitNote?: string;
  fieldRef?: Ref<HTMLTextAreaElement>;
  rows?: number;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const decisionId = generatedId + '-decision';
  const canSubmit = !draft.disabled && !draft.busy;
  return (
    <form
      className="annotation-text-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) draft.submit();
      }}
    >
      <label htmlFor={fieldId}>{label}</label>
      <textarea
        id={fieldId}
        ref={fieldRef}
        rows={rows}
        value={draft.text}
        readOnly={draft.busy && draft.readOnlyWhileBusy !== false}
        maxLength={annotationTextLimit}
        placeholder={placeholder}
        onChange={(event) => draft.change(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canSubmit) {
            event.preventDefault();
            draft.submit();
          }
        }}
      />
      {submitNote && (
        <p id={decisionId} className="small">
          {submitNote}
        </p>
      )}
      <div className="annotation-text-actions">
        {draft.cancel && (
          <button type="button" className="btn quiet" disabled={draft.busy} onClick={draft.cancel}>
            Cancel
          </button>
        )}
        <button
          type="submit"
          className="btn primary"
          disabled={!draft.busy && draft.disabled}
          aria-disabled={draft.busy || undefined}
          aria-describedby={submitNote ? decisionId : undefined}
        >
          {draft.busy ? busyAction : action}
        </button>
      </div>
    </form>
  );
}

export function AnnotationCardBody({
  comment,
  draft,
  action = 'Save',
  latestSavedComment,
  fieldId,
  fieldRef,
  children,
}: {
  comment: string;
  draft?: DraftControls;
  action?: string;
  latestSavedComment?: string;
  fieldId?: string;
  fieldRef?: Ref<HTMLTextAreaElement>;
  children?: ReactNode;
}) {
  const reviewingConflict = latestSavedComment !== undefined;
  return (
    <div className="annotation-comment-body">
      {reviewingConflict && (
        <Notice tone="warning">
          <strong>Latest saved comment</strong>
          <p className="annotation-comment">{latestSavedComment || 'Empty comment'}</p>
        </Notice>
      )}
      {draft ? (
        <AnnotationTextForm
          draft={draft}
          id={fieldId}
          label={reviewingConflict ? 'Your draft' : 'Comment'}
          placeholder="Write a comment…"
          action={reviewingConflict ? 'Replace comment' : action}
          submitNote={
            reviewingConflict ? 'Your draft replaces the saved comment above.' : undefined
          }
          fieldRef={fieldRef}
        />
      ) : (
        <p className={comment ? 'annotation-comment' : 'annotation-comment muted'}>
          {comment || 'Empty comment'}
        </p>
      )}
      {children}
    </div>
  );
}

export function AnnotationActions({
  done,
  edit,
  locate,
  reply,
  toggleDone,
  busy,
  editRef,
}: {
  done: boolean;
  edit: () => void;
  locate?: () => void;
  reply?: () => void;
  toggleDone: () => void;
  busy?: boolean;
  editRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="row annotation-card-actions">
      {reply && (
        <button type="button" className="btn primary" disabled={busy} onClick={reply}>
          <ControlLabel symbol="reply" />
        </button>
      )}
      <button ref={editRef} type="button" className="btn quiet" disabled={busy} onClick={edit}>
        <ControlLabel symbol="edit" />
      </button>
      <button type="button" className="btn quiet" disabled={busy || !locate} onClick={locate}>
        <ControlLabel symbol="locate" />
      </button>
      <button type="button" className="btn quiet" disabled={busy} onClick={toggleDone}>
        <ControlLabel
          symbol={done ? 'openNotes' : 'doneNotes'}
          label={done ? 'Reopen' : 'Mark done'}
        />
      </button>
    </div>
  );
}
