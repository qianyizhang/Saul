import { useEffect, useState } from 'react';
import type { DigestItem, DigestBatch } from '../../../shared/model/call-batch';
import type { LaunchStage } from '../../../shared/protocol/history-traces.mts';
import { attemptStatus } from '../../ui/status';

export const launchLabels: Record<LaunchStage | 'launch.requested', string> = {
  'launch.requested': 'Preparing request…',
  'launch.lookup': 'Checking saved results…',
  'launch.account': 'Checking account…',
  'launch.models': 'Checking available models…',
  'launch.recheck': 'Verifying source and settings…',
  'launch.starting': 'Starting run…',
};

export function pageStatus(batch: DigestBatch, item: DigestItem) {
  if (item.status !== 'running') return attemptStatus(item.status).label;
  if (batch.action) return 'Running script…';
  switch (batch.live?.pages[item.index]?.phase) {
    case 'model.requested':
      return 'Waiting for model…';
    case 'model.thinking':
      return 'Thinking…';
    case 'model.output':
      return batch.sharedAction ? 'Receiving response…' : 'Writing summary…';
    case 'model.completed':
      return 'Checking response…';
    default:
      return 'Preparing input…';
  }
}

function elapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function Elapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="small muted" role="timer" aria-label="Elapsed time">
      {elapsed(now - start)}
    </span>
  );
}

export function CallActivity({
  label,
  start,
  batch,
}: {
  label: string;
  start?: number;
  batch?: DigestBatch;
}) {
  const item = batch?.items.length === 1 ? batch.items[0] : undefined;
  const page = item && batch?.live?.pages[item.index];
  const facts: string[] = [];
  if (page?.characters !== undefined)
    facts.push(
      page.characters.toLocaleString() +
        ' characters captured' +
        (item?.truncated ? ' (truncated)' : ''),
    );
  if (page?.messages && page.messages > 1) facts.push(page.messages + ' messages');
  if (item?.raw && page?.phase === 'model.output')
    facts.push(item.raw.length.toLocaleString() + ' characters received');
  return (
    <div className="call-activity">
      <div className="row">
        <strong role="status">{label}</strong>
        {start !== undefined && <Elapsed start={start} />}
      </div>
      {facts.length > 0 && <div className="small muted">{facts.join(' · ')}</div>}
    </div>
  );
}
