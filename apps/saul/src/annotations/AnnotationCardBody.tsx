import { useId, type ReactNode, type Ref } from 'react';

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
  fieldRef,
  rows = 3,
}: {
  draft: DraftControls;
  id?: string;
  label: string;
  placeholder: string;
  action: string;
  busyAction?: string;
  fieldRef?: Ref<HTMLTextAreaElement>;
  rows?: number;
}) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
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
        maxLength={16000}
        placeholder={placeholder}
        onChange={(event) => draft.change(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && canSubmit) {
            event.preventDefault();
            draft.submit();
          }
        }}
      />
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
  fieldId,
  fieldRef,
  children,
}: {
  comment: string;
  draft?: DraftControls;
  action?: string;
  fieldId?: string;
  fieldRef?: Ref<HTMLTextAreaElement>;
  children?: ReactNode;
}) {
  return (
    <div className="annotation-comment-body">
      {draft ? (
        <AnnotationTextForm
          draft={draft}
          id={fieldId}
          label="Comment"
          placeholder="Write a comment…"
          action={action}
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
          Reply
        </button>
      )}
      <button ref={editRef} type="button" className="btn quiet" disabled={busy} onClick={edit}>
        Edit
      </button>
      <button type="button" className="btn quiet" disabled={busy || !locate} onClick={locate}>
        Locate
      </button>
      <button type="button" className="btn quiet" disabled={busy} onClick={toggleDone}>
        {done ? 'Reopen' : 'Mark done'}
      </button>
    </div>
  );
}
