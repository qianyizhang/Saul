import { useEffect, useId, useRef } from 'react';

export function ConfirmDialog({
  title,
  message,
  action,
  onResolve,
}: {
  title: string;
  message: string;
  action: string;
  onResolve: (confirmed: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const label = useId();
  const description = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="confirmation-dialog"
      aria-labelledby={label}
      aria-describedby={description}
      onClose={(event) => {
        const confirmed = event.currentTarget.returnValue === 'confirm';
        event.currentTarget.returnValue = '';
        onResolve(confirmed);
      }}
    >
      <h2 id={label}>{title}</h2>
      <p id={description}>{message}</p>
      <form method="dialog" className="row wrap">
        <button ref={cancel} value="cancel" className="btn">
          Cancel
        </button>
        <button value="confirm" className="btn danger">
          {action}
        </button>
      </form>
    </dialog>
  );
}
