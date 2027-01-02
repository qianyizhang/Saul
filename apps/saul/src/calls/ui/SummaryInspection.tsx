import { prepareText } from '../../../shared/model/action.ts';
import { ActionLabel } from '../../ui/ActionLabel';
import { useCallback, useEffect, useState } from 'react';
import { Disclosure } from '../../ui/Disclosure';
import { Notice } from '../../ui/Notice';
import { MetadataList } from '../../ui/MetadataList';
import { CopyButton } from '../../ui/CopyButton';
import type {
  DigestBatch,
  DigestComparison,
  DigestInspection,
  DigestItem,
} from '../../../shared/model/call-batch.ts';
import { sendDigestMessage } from '../client';
import { InspectionText } from '../../ui/InspectionText';
import { changeLabel } from '../../ui/text-change-label';
import { SUMMARY_PROMPT, summaryMessages } from '../execution/summary';

function savedPrompt(item: DigestItem, source: NonNullable<DigestInspection['saved']>) {
  try {
    const messages = summaryMessages(item, source);
    return messages.length === 1
      ? messages[0]!
      : JSON.stringify(
          messages.map((content) => ({ role: 'user', content })),
          null,
          2,
        );
  } catch {
    return 'Full page exceeds the request limit. No prompt sent.';
  }
}

export function ComparisonNote({ comparison }: { comparison: DigestComparison }) {
  return (
    <div className="small muted">
      <p>
        {comparison.error
          ? `Current input not verified: ${comparison.error}`
          : comparison.text
            ? changeLabel(comparison.text)
            : comparison.notice || 'Source comparison unavailable'}
        {comparison.text?.kind === 'changed' && ' · Token estimate'}
      </p>
      {comparison.fields.length > 0 && <p>Also changed: {comparison.fields.join(', ')}</p>}
    </div>
  );
}
export function SummaryInspection({
  batch,
  item,
  tabId,
}: {
  batch: DigestBatch;
  item: DigestItem;
  tabId?: number;
}) {
  const [value, setValue] = useState<DigestInspection>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<'saved' | 'current'>('saved');
  const load = useCallback(
    async (compare = false) => {
      setBusy(true);
      setError('');
      try {
        const result = await sendDigestMessage({
          action: 'inspect',
          id: batch.id,
          index: item.index,
          ...(compare && tabId !== undefined ? { tabId } : {}),
        });
        setValue(result);
        if (!result.current) setView('saved');
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [batch.id, item.index, tabId],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const source = view === 'saved' ? value?.saved : value?.current;
  const capturedFields =
    source &&
    ([
      ['Page title', view === 'saved' ? item.title : source.title || 'Not recorded'],
      ['Page URL', item.url],
      [
        source.kind === 'pdf-url' ? 'Prepared' : 'Captured',
        new Date(source.capturedAt).toLocaleString(),
      ],
    ] as const);
  return (
    <div className="saul-inspection-content">
      {error && (
        <Notice tone="danger">
          {error}{' '}
          <button type="button" className="btn" onClick={() => void load()}>
            Reload input
          </button>
        </Notice>
      )}
      {busy && <p role="status">Reading input…</p>}
      {source && (
        <MetadataList
          fields={[
            ['Coverage', source.coverage],
            source.kind === 'pdf-url'
              ? ['Input type', 'PDF URL attachment']
              : [
                  'Characters',
                  source.text.length.toLocaleString() + (source.truncated ? ' · truncated' : ''),
                ],
          ]}
        />
      )}
      {tabId !== undefined && (
        <div className="row">
          <button
            className="btn"
            type="button"
            disabled={busy}
            aria-label="Compare with current page"
            title="Compare with current page"
            onClick={() => void load(true)}
          >
            Compare
          </button>
        </div>
      )}
      {value?.comparison && (
        <>
          <ComparisonNote comparison={value.comparison} />
        </>
      )}
      {value?.current && (
        <div className="saul-inspection-pages" aria-label="Input version">
          <button
            type="button"
            aria-pressed={view === 'saved'}
            onClick={() => setView('saved')}
            aria-label="Saved input"
            title="Saved input"
          >
            <ActionLabel short="Saved" full="Saved input" />
          </button>
          <button
            type="button"
            aria-pressed={view === 'current'}
            onClick={() => setView('current')}
            aria-label="Current input"
            title="Current input"
          >
            <ActionLabel short="Current" full="Current input" />
          </button>
        </div>
      )}
      {source && capturedFields ? (
        <Disclosure label="Captured source" summaryLabel="Captured source">
          <MetadataList fields={capturedFields} />
          <CopyButton
            text={capturedFields.map(([name, content]) => name + '\t' + content).join('\n')}
            label="Copy captured fields"
          />
          {source.kind === 'pdf-url' ? (
            <>
              <a
                href={source.attachment.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open PDF URL"
                title="Open PDF URL"
              >
                <ActionLabel symbol="externalLink" short="Source" full="Open PDF URL" />
              </a>
              <InspectionText
                key={view}
                label="PDF URL attachment"
                text={JSON.stringify(
                  { type: 'input_file', file_url: source.attachment.url },
                  null,
                  2,
                )}
              />
            </>
          ) : (
            <InspectionText
              key={view}
              label={view === 'saved' ? 'Captured page text' : 'Current page text'}
              text={source.text}
            />
          )}
        </Disclosure>
      ) : (
        !busy && <p className="saul-inspection-note">No source input recorded for this attempt.</p>
      )}
      <InspectionText
        label="Instructions"
        text={batch.action?.revision.source ?? batch.prompt ?? ''}
      />
      {value?.comparison?.fields.includes('Instructions') && (
        <InspectionText label="Current instructions" text={SUMMARY_PROMPT} />
      )}
      {batch.action && (
        <Disclosure label="Technical metadata" className="standard-only">
          <p className="small muted">Revision {batch.action.revision.revision}</p>
        </Disclosure>
      )}
      {!batch.sharedAction && value?.saved?.kind === 'pdf-url' && (
        <p className="saul-inspection-note standard-only">
          The saved prompt includes the exact text message. The provider’s extracted PDF text was
          not returned.
        </p>
      )}
      {value?.saved && !batch.action && (
        <InspectionText
          label="Prompt · user"
          text={
            batch.sharedAction
              ? value.saved.kind === 'pdf-url'
                ? 'No text sent'
                : prepareText(batch.sharedAction, value.saved.text).userPrompt
              : savedPrompt(item, value.saved)
          }
        />
      )}
      <InspectionText label="Response · raw text" text={item.raw} />
      {item.calls?.map((call, index) => (
        <Disclosure
          key={index}
          label={`Model call ${index + 1} · ${call.complete ? 'complete response' : 'incomplete response'}`}
        >
          <InspectionText label="Call instructions" text={call.instructions} />
          <InspectionText label="Call input" text={call.input} />
          <InspectionText label="Intermediate output · not the final answer" text={call.output} />
        </Disclosure>
      ))}
      {(batch.action || batch.sharedAction) && (
        <InspectionText
          label={item.status === 'completed' ? 'Final action result' : 'No completed action result'}
          text={item.status === 'completed' ? item.finalText || '' : ''}
        />
      )}
    </div>
  );
}
