import {
  OPEN_SOURCE_TARGET,
  READING_TARGET,
  type ReadingMessage,
  type ReadingReply,
  type ReadingRequest,
  type ReadingResultFor,
} from './contract';
import { request } from '../platform/chrome/messages';

export class ReadingRequestError extends Error {
  constructor(
    message: string,
    readonly repairProfileId?: string,
  ) {
    super(message);
  }
}

export async function sendReadingMessage<T extends ReadingRequest>(
  message: T,
): Promise<ReadingResultFor<T>> {
  const reply: ReadingReply<ReadingResultFor<T>> | undefined = await chrome.runtime.sendMessage({
    target: READING_TARGET,
    message,
  } satisfies ReadingMessage);
  const unavailable = 'Saul did not respond. Reload the extension and retry.';
  if (!reply) throw new Error(unavailable);
  if (!reply.success)
    throw new ReadingRequestError(reply.error || unavailable, reply.repairProfileId);
  return reply.result;
}
export async function openHistorySource(selectionId: string): Promise<void> {
  await request({ target: OPEN_SOURCE_TARGET, selectionId } satisfies ReadingMessage);
}
