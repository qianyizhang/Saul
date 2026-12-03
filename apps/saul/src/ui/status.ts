import type { RunStatus } from '../../shared/protocol/history-types.ts';

const statuses = {
  queued: { label: 'Waiting…', tone: 'info' },
  running: { label: 'Running…', tone: 'info' },
  saving: { label: 'Saving…', tone: 'info' },
  completed: { label: 'Saved', tone: 'info' },
  failed: { label: 'Incomplete', tone: 'danger' },
  interrupted: { label: 'Interrupted', tone: 'warning' },
  cancelled: { label: 'Stopped', tone: 'warning' },
  unsaved: { label: 'Not saved', tone: 'danger' },
} as const satisfies Record<RunStatus | 'unsaved', { label: string; tone: string }>;

export const attemptStatus = (state: keyof typeof statuses) => statuses[state];
export const runLabel = (status: RunStatus) => attemptStatus(status).label;
