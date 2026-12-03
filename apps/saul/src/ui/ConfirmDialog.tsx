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
    const trigger = document.activeElement;
    if (!element) return;
    element.showModal();
    cancel.current?.focus();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="confirmation-dialog"
      aria-labelledby={label}
      aria-describedby={description}
      onCancel={(event) => {
        event.preventDefault();
        onResolve(false);
      }}
    >
      <h2 id={label}>{title}</h2>
      <p id={description}>{message}</p>
      <div className="row wrap">
        <button ref={cancel} type="button" className="btn" onClick={() => onResolve(false)}>
          Cancel
        </button>
        <button type="button" className="btn danger" onClick={() => onResolve(true)}>
          {action}
        </button>
      </div>
    </dialog>
  );
}
