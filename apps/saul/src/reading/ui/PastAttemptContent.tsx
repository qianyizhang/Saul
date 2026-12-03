import { useCallback } from 'react';
import type { RunResult } from '../../../shared/protocol/history-types.ts';
import { TagStreamParser } from '../../../shared/model/tag-stream-parser.ts';
import { AnnotatedTextView } from './AnnotatedTextView';
import { GeneratedImageView } from '../../ui/GeneratedImageView';
import { AttemptReader } from '../../ui/AttemptReader';
import { CopyButton } from '../../ui/CopyButton';
import { Notice } from '../../ui/Notice';
import { sendReadingMessage } from '../client';
import { sendDbMessage } from '../../storage/history-client';

export function PassageImage({
  selectionId,
  runId,
  workspace = false,
}: {
  selectionId: string;
  runId: string;
  workspace?: boolean;
}) {
  const load = useCallback(
    () =>
      workspace
        ? sendDbMessage({ type: 'DB_IMAGE', payload: { selectionId, runId } })
        : sendReadingMessage({ action: 'image', selectionId, runId }),
    [selectionId, runId, workspace],
  );
  return <GeneratedImageView runId={runId} load={load} />;
}

/** Renders recorded output without dispatching any model request. */
export function PastAttemptContent({
  run,
  selectionId,
  workspace = false,
  showError = true,
}: {
  run: RunResult;
  selectionId: string;
  workspace?: boolean;
  showError?: boolean;
}) {
  const segments = new TagStreamParser().feed(run.responseRaw);
  return (
    <AttemptReader
      run={run}
      notices={showError && run.error && <Notice tone="danger">{run.error}</Notice>}
      answerActions={
        !run.hasImage &&
        segments.length > 0 && (
          <CopyButton
            label="Copy explanation"
            text={segments.map((part) => (part.type === 'text' ? part.text : part.term)).join('')}
          />
        )
      }
    >
      {run.inspection?.followUpQuestion && (
        <p className="attempt-question">{run.inspection.followUpQuestion}</p>
      )}
      {run.hasImage ? (
        <PassageImage selectionId={selectionId} runId={run.id} workspace={workspace} />
      ) : (
        <AnnotatedTextView segments={segments} />
      )}
    </AttemptReader>
  );
}
