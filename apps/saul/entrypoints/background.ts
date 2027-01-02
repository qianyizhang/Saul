import { CREDENTIAL_MODE_TARGET, type CredentialModeResult } from '../src/native/control-messages';
import { isRecord } from '../shared/model/value.mts';
import { SETTINGS_TARGET, type SettingsState } from '../src/settings/contract';
import { readCredentialRoute } from '../src/providers/credential-route';
import { initAnnotations } from '../src/annotations/background';
import { createCustomActionStore } from '../src/custom-actions/store';
import { captureTab, verifyCaptureTab } from '../src/calls/capture/capture';
import { validateCallControl, validateCallLaunch } from '../src/calls/batch-messages';
import {
  CALL_CONTROL,
  CALL_EDIT,
  CALL_EDITOR_STORAGE,
  CALL_LAUNCH,
  CALL_STAGE,
  DIGEST_CAPTURE,
  validateCallEditorBridge,
  validateDigestCapture,
  type CallEditorStorageReplies,
  type CallLaunchReply,
  type CallStageMessage,
  type DigestCaptureHandlers,
} from '../src/calls/messages';
import { createCallAdmission, retryCallCredential } from '../src/calls/admission';
import { initSummaryActions } from '../src/calls/summary-actions';
import {
  readerEvent,
  PANEL_EVENT,
  pendingPanelCallKey,
  summaryPanelKey,
} from '../src/calls/panel-route';
import { initDeepDives } from '../src/deep-dives/background';
import { initStorageBridge, recordCall } from '../src/native/storage-bridge';
import { credentialErrorDetails, initCredentialBridge } from '../src/native/credentials';
import { nativeCredentialAccess } from '../src/configuration/credentials';
import { initSpeechBridge } from '../src/speech/bridge';
import { initActionBridge } from '../src/custom-actions/bridge';
import { validateCallEditRequest } from '../src/calls/contract';
import { prepareWritePreset } from '../src/configuration/resolver';
import { sharedPresets } from '../src/configuration/shared';
import { CONNECTION_TARGET } from '../src/connections/messages';
import { createConnectionService } from '../src/connections/service';
import { ConnectionSetupNotAdmitted } from '../src/connections/setup';
import { createConfigurationStore } from '../src/configuration/store';
import {
  chromeConfigurationStorage,
  initStorageSecurity,
} from '../src/configuration/chrome-storage';
import { runnerRequest, type RunnerDbCall } from '../src/platform/chrome/runner';
import { initReadingHost } from '../src/reading/background';
import { initIntegrations } from '../src/native/integrations';
import { initNativeBridge } from '../src/native/bridge';
import { WINDOW_TARGET, workspaceCall } from '../src/native/workspace';
import { offscreenSender, workspaceSender } from '../src/platform/chrome/sender';

const db: RunnerDbCall = (message) => runnerRequest({ operation: 'db', message });
const actionStore = createCustomActionStore();
const settingsOwner = createConfigurationStore(
  chromeConfigurationStorage,
  sharedPresets,
  nativeCredentialAccess,
);
const connections = createConnectionService(settingsOwner);
const launchCall = createCallAdmission({
  readSettings: () => settingsOwner({ action: 'read' }),
  readChoices: actionStore.readChoices,
  saveChoices: actionStore.saveChoices,
  lookup: (id, snapshot) =>
    runnerRequest({ operation: 'digest', message: { action: 'resolve', id }, snapshot }),
  start: (snapshot, credential, regenerate) =>
    runnerRequest({
      operation: 'digest',
      message: { action: 'start', id: snapshot.id, regenerate },
      snapshot,
      credential,
    }),
  readBatch: (id) => db({ type: 'DB_DIGEST_GET', payload: { id } }),
});
async function currentSettings() {
  const result = await settingsOwner({ action: 'read' });
  if (result.state !== 'ready') throw new Error(result.error);
  return result.settings;
}
async function handleCallLaunch(message: unknown): Promise<CallLaunchReply> {
  validateCallLaunch(message);
  recordCall(message.id, 'launch.requested');
  let finish: (() => void) | undefined;
  try {
    const result = await launchCall(message, (stage) => {
      finish?.();
      const spanId = crypto.randomUUID(),
        start = performance.now();
      recordCall(message.id, stage, undefined, { spanId });
      finish = () =>
        recordCall(message.id, `${stage}.done`, undefined, {
          spanId,
          durationMs: Math.round(performance.now() - start),
        });
      void chrome.runtime
        .sendMessage({ target: CALL_STAGE, id: message.id, stage } satisfies CallStageMessage)
        .catch(() => undefined);
    });
    finish?.();
    if (result.kind === 'setup') recordCall(message.id, 'launch.setup');
    if (result.kind === 'reused') recordCall(message.id, 'run.reused', result.batch.id);
    return result;
  } catch (error) {
    finish?.();
    recordCall(message.id, 'launch.failed');
    throw error;
  }
}
const captureHandlers: DigestCaptureHandlers = {
  capture: captureTab,
  async verify(item) {
    await verifyCaptureTab(item);
  },
};

export default defineBackground(() => {
  const refreshAgents = initIntegrations(
    initNativeBridge(
      () => settingsOwner({ action: 'read' }, true),
      (baseline, settings) => settingsOwner({ action: 'commit', baseline, settings }, true),
    ),
  );
  initSummaryActions(refreshAgents);
  initDeepDives();
  initAnnotations(currentSettings, actionStore.readLibrary);
  const settings = settingsOwner;
  initStorageSecurity();
  initStorageBridge();
  initCredentialBridge();
  connections.registerReviewPort();
  initSpeechBridge(currentSettings);
  initActionBridge();
  initReadingHost(db, currentSettings);
  chrome.windows.onRemoved.addListener((windowId) => {
    void chrome.storage.session.remove([summaryPanelKey(windowId), pendingPanelCallKey(windowId)]);
  });
  chrome.runtime.onMessage.addListener((request: unknown, sender, reply) => {
    if (!isRecord(request)) return false;
    if (
      !(
        typeof request.target === 'string' &&
        [
          PANEL_EVENT,
          CALL_CONTROL,
          CALL_LAUNCH,
          CALL_EDIT,
          CALL_EDITOR_STORAGE,
          DIGEST_CAPTURE,
          SETTINGS_TARGET,
          CONNECTION_TARGET,
          CREDENTIAL_MODE_TARGET,
        ].includes(request.target)
      ) &&
      request?.type !== WINDOW_TARGET
    )
      return false;
    (async () => {
      if (request.target === CREDENTIAL_MODE_TARGET) {
        if (!offscreenSender(sender)) throw new Error('Runner only');
        const route = await readCredentialRoute();
        return { mode: route === 'local' ? 'standalone' : route } satisfies CredentialModeResult;
      }
      if (request.target === CALL_EDITOR_STORAGE) {
        if (!offscreenSender(sender)) throw new Error('Runner only');
        const message: unknown = request.message;
        validateCallEditorBridge(message);
        switch (message?.action) {
          case 'read-choices':
            return actionStore.readChoices() satisfies Promise<
              CallEditorStorageReplies['read-choices']
            >;
          case 'save-choices':
            return actionStore.saveChoices(message.source, message.choices) satisfies Promise<
              CallEditorStorageReplies['save-choices']
            >;
          case 'read-draft':
            return actionStore.readDraft() satisfies Promise<
              CallEditorStorageReplies['read-draft']
            >;
          case 'save-draft':
            return actionStore.saveDraft(message.draft) satisfies Promise<
              CallEditorStorageReplies['save-draft']
            >;
          case 'prepare-preset':
            return prepareWritePreset(
              await currentSettings(),
              message.presetId,
            ) satisfies CallEditorStorageReplies['prepare-preset'];
          default:
            throw new Error('Invalid Call storage request.');
        }
      }
      if (request.target === DIGEST_CAPTURE) {
        if (!offscreenSender(sender)) throw new Error('Runner only');
        const capture: unknown = request;
        validateDigestCapture(capture);
        return capture.verifyOnly
          ? captureHandlers.verify(capture.item)
          : captureHandlers.capture(capture.item, capture.fullPage);
      }
      if (!workspaceSender(sender)) throw new Error('Extension workspace only');
      if (request.target === PANEL_EVENT) {
        const { traceId, kind } = request;
        if (typeof traceId !== 'string') throw Error('Invalid reader event.');
        recordCall(traceId, readerEvent.parse(kind));
        return;
      }
      if (request.target === SETTINGS_TARGET)
        return settings(request.message) satisfies Promise<SettingsState>;
      if (request.target === CONNECTION_TARGET) return connections.request(request.message);
      if (request.target === CALL_EDIT) {
        validateCallEditRequest(request.message);
        return runnerRequest({ operation: 'action', message: request.message });
      }
      if (request.target === CALL_LAUNCH) {
        return handleCallLaunch(request.message);
      }
      if (request.target === CALL_CONTROL) {
        validateCallControl(request.message);
        const message = request.message;
        if (message.action === 'stop') recordCall(message.id, 'stop.requested', message.id);
        const retryId = crypto.randomUUID();
        if (message.action === 'retry') recordCall(retryId, 'retry.requested', message.id);
        try {
          const credential =
            message.action === 'retry'
              ? await retryCallCredential(
                  await db({ type: 'DB_DIGEST_GET', payload: { id: message.id } }),
                  currentSettings,
                )
              : undefined;
          return await runnerRequest({
            operation: 'digest',
            message: message.action === 'retry' ? { ...message, traceId: retryId } : message,
            credential,
          });
        } catch (error) {
          if (message.action === 'retry') recordCall(retryId, 'retry.failed', message.id);
          throw error;
        }
      }
      if (request.type === WINDOW_TARGET) return workspaceCall(request);
    })().then(
      (result) => reply({ success: true, result }),
      (error) =>
        reply({
          success: false,
          error: error instanceof Error ? error.message : String(error),
          chromeError: credentialErrorDetails(error),
          ...(error instanceof ConnectionSetupNotAdmitted && { setupNotAdmitted: true }),
        }),
    );
    return true;
  });
});
