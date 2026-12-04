import type { RunStatus } from '../../shared/protocol/history-types.ts';
import type { ItemStatus } from '../../shared/model/call-batch.ts';

const saveStates = {
  saved: { label: 'Saved', tone: 'info' },
  unsaved: { label: 'Not saved', tone: 'danger' },
} as const;

const statuses = {
  capturing: { label: 'Reading page…', tone: 'info' },
  skipped: { label: 'Page unavailable', tone: 'warning' },
  queued: { label: 'Waiting…', tone: 'info' },
  running: { label: 'Running…', tone: 'info' },
  saving: { label: 'Saving…', tone: 'info' },
  completed: saveStates.saved,
  failed: { label: 'Incomplete', tone: 'danger' },
  interrupted: { label: 'Interrupted', tone: 'warning' },
  cancelled: { label: 'Stopped', tone: 'warning' },
} as const satisfies Record<RunStatus | ItemStatus, { label: string; tone: string }>;

export const attemptStatus = (state: keyof typeof statuses) => statuses[state];
export const saveState = (state: keyof typeof saveStates) => saveStates[state];
export const runLabel = (status: RunStatus) => attemptStatus(status).label;
