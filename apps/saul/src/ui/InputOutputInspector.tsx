import { InspectionText as TextBlock } from './InspectionText';
import { Disclosure } from './Disclosure';
import type { RunResult } from '../../shared/protocol/history-types.ts';

export function AttemptInspection({ run }: { run: RunResult }) {
  const input = run.inspection;
  const context = input?.context;
  const captured = context
    ? [
        ['Selected text', context.selection],
        ['Page title', context.pageTitle],
        ['Page URL', context.pageUrl],
        ['Heading', context.heading],
        ['Paragraph', context.paragraph],
        ['Surrounding text', context.surroundingText],
      ].filter((field): field is [string, string] => Boolean(field[1]))
    : [];
  return (
    <div className="saul-inspection-content">
      {run.status === 'queued' && (
        <p className="saul-inspection-note">Prepared input · waiting to send.</p>
      )}
      {input ? (
        <>
          <TextBlock label="Instructions" text={input.systemPrompt} />
          {Object.entries(input.inputValues ?? {}).map(([name, value]) => (
            <TextBlock key={name} label={`Input · ${name}`} text={value} />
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
      {captured.length > 0 && (
        <Disclosure label="Captured context">
          {captured.map(([label, value]) => (
            <TextBlock key={label} label={label} text={value} />
          ))}
        </Disclosure>
      )}
    </div>
  );
}
