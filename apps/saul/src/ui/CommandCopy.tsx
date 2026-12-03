import { CopyButton } from './CopyButton';

export function CommandCopy({ command, label }: { command: string; label: string }) {
  return (
    <div className="command-copy">
      <code>{command}</code>
      <CopyButton text={command} label={label} />
    </div>
  );
}
