import { launchStages, type LaunchStage } from '../../shared/protocol/history-traces.mts';
import { backgroundSender } from '../platform/chrome/sender';
import { isRecord } from '../../shared/model/value.mts';
import type { CallControl, CallLaunch } from '../../shared/model/call-batch.ts';
import type { CallEditRequest } from './contract';
import { request } from '../platform/chrome/messages';
import {
  CALL_CONTROL,
  CALL_STAGE,
  CALL_EDIT,
  CALL_LAUNCH,
  type CallControlMessage,
  type CallControlReply,
  type CallEditMessage,
  type CallEditReply,
  type CallLaunchMessage,
  type CallLaunchReply,
} from './messages';

export function sendDigestMessage<T extends CallControl>(message: T): Promise<CallControlReply<T>> {
  return request({ target: CALL_CONTROL, message } satisfies CallControlMessage);
}
export function editCall(message: CallEditRequest): Promise<CallEditReply> {
  return request({ target: CALL_EDIT, message } satisfies CallEditMessage);
}
export async function launchCall(
  message: CallLaunch,
  onStage?: (stage: LaunchStage) => void,
): Promise<CallLaunchReply> {
  const listen = (event: unknown, sender: chrome.runtime.MessageSender) => {
    if (
      !isRecord(event) ||
      event.target !== CALL_STAGE ||
      event.id !== message.id ||
      !backgroundSender(sender)
    )
      return;
    const stage = launchStages.find((value) => value === event.stage);
    if (stage) onStage?.(stage);
  };
  if (onStage) chrome.runtime.onMessage.addListener(listen);
  try {
    return await request({ target: CALL_LAUNCH, message } satisfies CallLaunchMessage);
  } finally {
    if (onStage) chrome.runtime.onMessage.removeListener(listen);
  }
}
