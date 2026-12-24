import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ControlIcon } from './ControlIcon';

/** Dedicated modal container for Settings editing and creation flows. */
export function SettingsDialog({
  title,
  onClose,
  children,
  footer,
  busy = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
      if (returnFocus.current?.isConnected) returnFocus.current.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="settings-dialog"
      aria-labelledby={label}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <header className="settings-dialog-header">
        <h2 id={label}>{title}</h2>
        <button
          type="button"
          className="btn icon quiet"
          aria-label="Close"
          title="Close"
          disabled={busy}
          onClick={onClose}
        >
          <ControlIcon symbol="close" />
        </button>
      </header>
      <div className="settings-dialog-body stack">{children}</div>
      {footer && <footer className="settings-dialog-footer">{footer}</footer>}
    </dialog>
  );
}
