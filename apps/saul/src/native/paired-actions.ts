import { revisionOf } from '../../shared/model/revision';
import { asSharedAction } from '../../shared/model/action';
import type { DigestBatch } from '../../shared/model/call-batch';
import type { ToolResults } from '../../shared/protocol/protocol.mts';
import type { SettingsState } from '../settings/contract';
import { configurationFor, recipePreset } from '../configuration/definition';
import { prepareWritePreset } from '../configuration/resolver';
import { checkCallModel } from '../calls/admission';
import { runnerRequest } from '../platform/chrome/runner';
import { capturedArticle, type Recipient } from './article-cache';

type Run = ToolResults['saul_actions_run'];
// The caller supplies a preview token, never an arbitrary Call ID.
export const batchId = (user: Recipient, runId: string) =>
  revisionOf(['paired-call', user.revision, runId]);
function result(batch: DigestBatch, runId: string): Run {
  const item = batch.items[0];
  if (!item) throw Error('Run unavailable.');
  const text = item.status === 'completed' ? item.finalText : undefined;
  return {
    runId,
    status: item.status,
    ...(text !== undefined && { output: text.slice(0, 32000), truncated: text.length > 32000 }),
  };
}
export async function controlRun(user: Recipient, runId: string, stop: boolean) {
  const id = await batchId(user, runId);
  const batch = await runnerRequest({
    operation: 'digest',
    message: { action: stop ? 'stop' : 'get', id },
  }).catch(() => {
    throw Error('Run unavailable. Check Calls in Saul.');
  });
  return result(batch, runId);
}

export async function articleRun(
  user: Recipient & { articles: boolean },
  actionId: string,
  captureId: string,
  review: string | undefined,
  read: () => Promise<Extract<SettingsState, { state: 'ready' }>>,
  check: () => Promise<void>,
) {
  const current = await read();
  const config = configurationFor(current.settings);
  const recipe = config.recipes.find((r) => r.id === actionId && r.sharedTarget === 'model');
  const preset = recipe && recipePreset(config, recipe);
  if (!recipe || !preset)
    throw Error('Choose a saved shared text Action with a compatible Model Preset.');
  const sharedAction = asSharedAction(recipe);
  const token = await revisionOf(['article', user.revision, captureId, current.revision, actionId]);
  if (review === undefined) {
    const { source } = await capturedArticle(user, captureId, !user.articles);
    return {
      actionId,
      actionName: recipe.name,
      modelPreset: preset.name,
      model: preset.model,
      captureId,
      source,
      destination: 'Calls',
      review: token,
    } satisfies ToolResults['saul_actions_preview'];
  }
  if (review !== token) throw Error('Action or input changed. Preview again.');
  const prepared = await (async () => {
    const model = prepareWritePreset(current.settings, preset.id);
    await checkCallModel(model.choices);
    return model;
  })().catch(() => {
    throw Error('Model unavailable. Check the Action and Model Preset in Saul.');
  });
  const id = await batchId(user, review);
  if ((await read()).revision !== current.revision) throw Error('Settings changed. Preview again.');
  const { source, text } = await capturedArticle(user, captureId, !user.articles);
  const { url, title, capturedAt, coverage, truncated } = source;
  await check();
  // Bypass URL reuse. The same reviewed intent has one stable ID, even after a lost reply.
  const batch = await runnerRequest({
    operation: 'digest',
    message: { action: 'start', id, regenerate: true },
    credential: prepared.credential,
    snapshot: {
      id,
      createdAt: Date.now(),
      windowId: -1,
      windowTitle: title,
      sharedAction,
      summaryInput: prepared.choices,
      prompt: sharedAction.instructions,
      initialSource: { text, title, capturedAt, coverage, truncated },
      items: [{ index: 0, tabId: -1, title, url, status: 'queued', raw: '' }],
    },
  }).catch(() => {
    throw Error('Start not confirmed. Check actions status with the review token before retrying.');
  });
  return result(batch, review);
}
