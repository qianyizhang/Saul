import { useState } from 'react';
import { InspectionText as TextBlock } from './InspectionText';
import type { RunResult } from '../../shared/protocol/history-types.ts';

export function InputOutputInspector({ run }: { run: RunResult }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="saul-inspector" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary aria-label="Inspect input/output" title="Inspect input/output">
        Inspect
      </summary>
      {open && <AttemptInspection run={run} showStatus />}
    </details>
  );
}

export function AttemptInspection({
  run,
  showStatus = false,
}: {
  run: RunResult;
  showStatus?: boolean;
}) {
  const input = run.inspection;
  return (
    <div className="saul-inspection-content">
      {showStatus && <p className="saul-inspection-note">{run.status}</p>}
      {run.status === 'queued' && (
        <p className="saul-inspection-note">Prepared input · waiting to send.</p>
      )}
      {showStatus && run.error && <p className="saul-inspection-note">{run.error}</p>}
      {input ? (
        <>
          <TextBlock label="Instructions" text={input.systemPrompt} />
          {(
            [
              ['Selected text', input.context.selection],
              ['Page title', input.context.pageTitle],
              ['Page URL', input.context.pageUrl],
              ['Heading', input.context.heading],
              ['Paragraph', input.context.paragraph],
              ['Surrounding text', input.context.surroundingText],
            ] as const
          )
            .filter(([, value]) => value !== undefined && value !== '')
            .map(([label, value]) => (
              <TextBlock key={label} label={label} text={value!} />
            ))}
          <TextBlock label="Prompt · user" text={input.userPrompt} />
        </>
      ) : (
        <p className="saul-inspection-note">
          The exact input was not recorded for this older attempt.
        </p>
      )}
      {run.capability === 'draw' && !run.responseRaw ? (
        <p className="saul-inspection-note">
          {run.hasImage
            ? `Response · ${(run.imageOptions?.outputFormat ?? 'png').toUpperCase()} image`
            : 'No image returned.'}
        </p>
      ) : (
        <TextBlock label="Response · raw text" text={run.responseRaw} />
      )}
    </div>
  );
}
