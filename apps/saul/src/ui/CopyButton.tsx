import { useEffect, useRef, useState } from 'react';
import { ControlIcon } from './ControlIcon';
import { writeClipboard, clipboardFeedbackMs } from '../../browser/clipboard';

export function CopyButton({
  text,
  label = 'Copy',
  className,
  iconOnly = true,
}: {
  text: string;
  label?: string;
  className?: string;
  iconOnly?: boolean;
}) {
  const [feedback, setFeedback] = useState<{ text: string; success: boolean }>();
  const current = useRef(0);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!feedback?.success) return;
    const timeout = setTimeout(() => setFeedback(undefined), clipboardFeedbackMs);
    return () => clearTimeout(timeout);
  }, [feedback]);
  useEffect(
    () => () => {
      current.current++;
    },
    [],
  );
  const shown = feedback?.text === text ? feedback : undefined;
  async function copy() {
    const attempt = ++current.current;
    setFeedback(undefined);
    setPending(true);
    let success = false;
    try {
      await writeClipboard(text);
      success = true;
    } catch {
      // The text remains available for manual selection.
    }
    if (attempt !== current.current) return;
    setPending(false);
    setFeedback({ text, success });
  }
  return (
    <span className="copy-control">
      <button
        className={className ?? (iconOnly ? 'btn icon' : 'btn')}
        type="button"
        aria-label={label}
        title={shown?.success ? 'Copied' : label}
        disabled={!text || pending}
        onClick={() => void copy()}
      >
        <ControlIcon symbol={shown?.success ? 'copied' : 'copy'} />
        {!iconOnly && (shown?.success ? 'Copied' : label)}
      </button>
      <span role={shown?.success ? 'status' : undefined} aria-live="polite" className="sr-only">
        {shown?.success && 'Copied'}
      </span>
      {shown && !shown.success && (
        <span className="copy-failure" role="alert">
          Could not copy. Select the text and copy it manually.
        </span>
      )}
    </span>
  );
}
