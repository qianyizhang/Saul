import type { LaunchStage } from '../../shared/protocol/history-traces.mts';
import { actionChoiceKey } from '../../shared/model/custom-action.ts';
import { asSharedAction, sharedWrite } from '../../shared/model/action.ts';
import { revisionOf } from '../../shared/model/revision.ts';
import {
  executionModel,
  originalSummaryPlan,
  type FrozenModel,
} from '../../shared/model/execution-route.ts';
import { MISSING_CALL_BATCH } from '../../shared/model/call-batch.ts';
import type {
  CallControl,
  CallLaunch,
  CallLaunchResult,
  CallLookup,
  DigestBatch,
  DigestTextSource,
  DigestRequest,
  DigestResolution,
} from '../../shared/model/call-batch.ts';
import { validatePlanResult } from '../../shared/protocol/credential-plan.mts';
import {
  catalogIssue,
  validConnectionCatalog,
} from '../../shared/protocol/connections-contract.mts';
import { configurationFor, type Configuration } from '../configuration/definition';
import { prepareFrozenPreset, prepareWritePreset, preparePreset } from '../configuration/resolver';
import { nativeCredentialCall } from '../native/credentials';
import type { SettingsState } from '../settings/contract';
import { readCallSources } from './capture/capture';
import type { CallEditorStorage } from '../custom-actions/contract';
import type { ModelPreset } from '../../shared/model/presets.ts';
import { SUMMARY_PROMPT } from './execution/summary';

type Start = Extract<DigestRequest, { action: 'start' }>;
type Lookup = Extract<DigestRequest, { action: 'resolve' }>;
export type AdmittedCall =
  | {
      message: Start;
      snapshot: DigestBatch & { initialSource?: DigestTextSource };
      credential: string;
    }
  | { message: Lookup; snapshot: CallLookup; credential?: never }
  | { message: CallControl; snapshot?: never; credential?: string };

function describeRoute(settings: Configuration, preset: ModelPreset, includePreset = true): string {
  const connection = settings.connections.find(
    (candidate) => candidate.key === preset.connectionKey,
  );
  const profile = settings.profiles?.find((candidate) => candidate.id === preset.profileId);
  const route =
    connection?.name ??
    profile?.name ??
    (preset.provider === 'chatgpt-plan' ? 'ChatGPT plan' : 'OpenAI compatible');
  return (includePreset ? [preset.name, route, preset.model] : [route, preset.model]).join(' · ');
}

export async function retryCallCredential(
  batch: DigestBatch,
  settings: () => Promise<Configuration>,
) {
  if (batch.sharedAction?.target.kind === 'agent') throw Error('Agent execution is unavailable.');
  const input = batch.action ? batch.action.input : batch.summaryInput;
  if (input) return prepareFrozenPreset(await settings(), input).credential;
  if (batch.action || batch.sharedAction) throw new Error('The saved Call has no model preset.');
  // Original Summarize batches predate Write presets. Only their recorded route may run.
  const route = originalSummaryPlan(batch);
  const saved = await settings();
  if (saved.sharedCredentials !== 'saul')
    throw new Error('Connect this app in Settings → Connections → Connect to Saul.');
  if (route.binding.kind === 'connection') {
    const key = route.binding.key;
    const connection = saved.connections.find((c) => c.key === key);
    if (connection?.kind !== 'chatgpt-plan' || connection.accountId !== route.plan.accountId)
      throw new Error('The original summary connection changed. Choose a preset and run again.');
  }
}

export async function checkCallModel(input: FrozenModel, stage?: (stage: LaunchStage) => void) {
  const route = executionModel(input);
  if (route.provider === 'chatgpt-plan') {
    stage?.('launch.account');
    const accounts = await nativeCredentialCall({ action: 'accounts' });
    validatePlanResult({ action: 'accounts' }, accounts);
    if (
      !accounts.accounts.some((a) => a.id === route.plan.accountId && a.signedIn && a.planEnabled)
    )
      throw new Error('The saved account is unavailable for plan use.');
    stage?.('launch.models');
    const request = { action: 'models' as const, accountId: route.plan.accountId };
    const reply = await nativeCredentialCall(request);
    validatePlanResult(request, reply);
    const model = reply.models.find((m) => m.slug === route.plan.model);
    if (
      !model ||
      (route.plan.effort &&
        !model.supportedReasoningEfforts.some((e) => e.effort === route.plan.effort)) ||
      (route.plan.fast && !model.fastTier)
    )
      throw new Error('The saved model or its options are unavailable on this account.');
  } else if (route.owner === 'saul' && route.binding.kind === 'connection') {
    stage?.('launch.models');
    const result = await nativeCredentialCall({
      action: 'connection-catalog',
      connectionKey: route.binding.key,
      intent: 'display',
    });
    if (!validConnectionCatalog(result.catalog))
      throw new Error('The model catalog could not be read.');
    const issue = catalogIssue(result.catalog, route.model);
    if (issue) throw new Error(issue);
    if (
      !result.catalog.models.some((m) => m.id === route.model && m.capabilities.includes('write'))
    )
      throw new Error('The saved model cannot run a Write Call.');
  }
}

export function createCallAdmission({
  readSettings,
  readChoices,
  saveChoices,
  readBatch,
  lookup,
  start,
  readSources = readCallSources,
  checkModel = checkCallModel,
}: Pick<CallEditorStorage, 'readChoices' | 'saveChoices'> & {
  readSettings: () => Promise<SettingsState>;
  readBatch: (id: string) => Promise<DigestBatch>;
  lookup: (id: string, snapshot: CallLookup) => Promise<DigestResolution>;
  start: (batch: DigestBatch, credential: string, runAgain: boolean) => Promise<DigestBatch>;
  readSources?: typeof readCallSources;
  checkModel?: typeof checkCallModel;
}) {
  async function inspect(request: CallLaunch) {
    const [sources, saved, settings] = await Promise.all([
      readSources(request.tabIds),
      readChoices(),
      readSettings().catch((cause: unknown) => ({
        state: 'conflict' as const,
        error: cause instanceof Error ? cause.message : 'Settings unavailable.',
      })),
    ]);
    if (saved.state !== 'ready') throw new Error(saved.error);
    const choices = saved.choices;
    const sourceIds = sources.items.map((item) => [item.tabId, item.url]);
    const shared =
      settings.state === 'ready'
        ? configurationFor(settings.settings).recipes.filter((r) => r.sharedTarget)
        : [];
    const scripts = (choices.library ?? []).filter((c) => c.revision.approved === true);
    const defaultKey = choices.sharedActionId
      ? 'shared:' + choices.sharedActionId
      : choices.selected
        ? actionChoiceKey(choices.selected)
        : 'summary';
    const key = !request.pick || request.pick === 'default' ? defaultKey : request.pick;
    const selected = request.pick
      ? scripts.find((c) => actionChoiceKey(c) === key)
      : choices.selected;
    const sharedId = key.startsWith('shared:') ? key.slice(7) : undefined;
    const recipe = shared.find((r) => r.id === sharedId);
    const sharedAction = recipe && asSharedAction(recipe);
    const unavailable = key !== 'summary' && !selected && !sharedAction;
    const issue =
      sharedAction?.target.kind === 'agent'
        ? 'Agent execution is unavailable.'
        : unavailable
          ? 'Saved Action unavailable. Choose another Action.'
          : undefined;
    if (!request.pick && settings.state === 'ready' && issue) throw Error(issue);
    const presetId =
      sharedAction?.target.presetId ??
      selected?.presetId ??
      (key === 'summary' ? choices.builtinPresetId : undefined);
    const picker =
      request.pick && settings.state === 'ready'
        ? {
            key,
            blocked: !!issue,
            options: [
              { key: 'summary', name: 'Summarize', kind: 'builtin' as const },
              ...shared.map((r) => ({
                key: 'shared:' + r.id,
                name: r.name,
                kind: 'shared' as const,
              })),
              ...scripts.map((c) => ({
                key: actionChoiceKey(c),
                name:
                  c.revision.name +
                  ' · ' +
                  (settings.settings.configuration?.presets.find((p) => p.id === c.presetId)
                    ?.name ?? 'Missing preset'),
                kind: 'script' as const,
              })),
            ],
          }
        : undefined;
    const source =
      sources.items.length === 1
        ? { title: sources.items[0]!.title, url: sources.items[0]!.url }
        : { title: sources.windowTitle, url: '' };
    const token = {
      sourceIds,
      attempt: request.id,
      previousBatch: request.previousBatchId,
      revision: settings.state === 'ready' ? settings.revision : undefined,
      sharedAction,
      custom: selected?.revision.revision,
      ...(request.pick && { key }),
      presetId,
    };
    return {
      sources,
      source,
      saved,
      settings,
      picker,
      issue,
      sharedId,
      sharedAction,
      selected,
      presetId,
      token,
      stamp: await revisionOf(token),
    };
  }
  type Inspection = Awaited<ReturnType<typeof inspect>>;
  function prompt(
    view: Inspection,
    reason: 'choose' | 'repair' | 'changed',
    message: string,
  ): CallLaunchResult {
    const settings = view.settings.state === 'ready' ? view.settings.settings : undefined;
    const presets = settings ? configurationFor(settings).presets : [];
    const preset = presets.find((p) => p.id === view.presetId);
    const availablePresets =
      view.selected || view.issue || !settings
        ? []
        : presets
            .filter((p) => {
              try {
                if (view.sharedAction && !sharedWrite(p)) return false;
                prepareWritePreset(settings, p.id);
                return true;
              } catch {
                return false;
              }
            })
            .map((choice) => ({
              id: choice.id,
              name: choice.name,
              ...(reason === 'changed' && {
                routeLabel: describeRoute(settings, choice, !view.picker),
              }),
            }));
    return {
      kind: 'setup',
      reason,
      message:
        view.issue ??
        (view.sharedAction && !availablePresets.length
          ? 'Choose an available shared Write Model Preset in Settings.'
          : reason === 'choose' && !availablePresets.length
            ? 'Set up a Write preset in Settings to start summarizing.'
            : message),
      source: view.source,
      stamp: view.stamp,
      presetId: view.presetId,
      presetName: preset?.name,
      ...(reason === 'changed' && {
        reviewSources: view.sources.items.map(({ title, url, error }) => ({
          title,
          url,
          ...(error && { error }),
        })),
        picker: view.picker,
        operationName:
          view.sharedAction?.name ??
          view.selected?.revision.name ??
          (view.picker ? 'Summarize' : undefined),
        ...((view.sharedAction || (view.picker && !view.selected)) && { perRun: true }),
        routeLabel: settings && preset ? describeRoute(settings, preset) : undefined,
      }),
      presets: availablePresets,
    };
  }
  const changed = (view: Inspection) =>
    prompt(
      view,
      'changed',
      'The source or Call settings changed. Review the current selection before starting.',
    );

  return async function launch(
    request: CallLaunch,
    stage?: (stage: LaunchStage) => void,
  ): Promise<CallLaunchResult> {
    // The reader can reload after the runner accepted a batch but before the URL was updated.
    try {
      const existing = await readBatch(request.id);
      return { kind: 'reused', batch: existing, comparisons: [] };
    } catch (error) {
      if (!(error instanceof Error) || error.message !== MISSING_CALL_BATCH) throw error;
    }
    const view = await inspect(request);
    if (request.previousBatchId) {
      const previous = await readBatch(request.previousBatchId);
      if (
        previous.items.length !== view.sources.items.length ||
        previous.items.some((item, i) => item.url !== view.sources.items[i]!.url)
      )
        throw new Error('A source tab changed or closed. Choose Run Action… on the page you want.');
    }
    if (view.settings.state === 'ready' && request.review && request.review.stamp !== view.stamp)
      return changed(view);
    if (view.picker && (!request.review || view.issue)) {
      return prompt(
        view,
        'changed',
        view.selected
          ? 'This Script uses its approved Model Preset.'
          : 'Choose an Action and model for this run.',
      );
    }
    if (request.pick && view.settings.state !== 'ready' && view.issue && !view.sharedId)
      throw new Error(view.settings.error);
    if (!request.previousBatchId) {
      // Route comparison uses saved public choices only. A broken current preset never blocks reuse.
      let currentModel: FrozenModel | null = null;
      const comparisonId = request.review?.presetId ?? view.presetId;
      if (view.settings.state === 'ready' && comparisonId) {
        const preset = configurationFor(view.settings.settings).presets.find(
          (p) => p.id === comparisonId,
        );
        if (preset) {
          try {
            currentModel = preparePreset(view.settings.settings, preset, 'write', true).choices;
          } catch {
            /* An unresolved current route is reported in the comparison. */
          }
        }
      }
      stage?.('launch.lookup');
      const resolved = await lookup(request.id, {
        items: view.sources.items,
        // A saved choice still identifies its batch when the model settings are offline.
        sharedAction: view.sharedAction ?? (view.sharedId ? { id: view.sharedId } : undefined),
        action: view.selected,
        currentModel,
        pdfProcessing:
          view.settings.state === 'ready' ? view.settings.settings.summaryPdfProcessing : undefined,
      });
      if (resolved.batch)
        return { kind: 'reused', batch: resolved.batch, comparisons: resolved.comparisons };
    }
    if (view.settings.state !== 'ready') throw new Error(view.settings.error);
    if (view.sharedAction && !request.review?.presetId)
      return prompt(
        view,
        'changed',
        'Choose the Model Preset for this run. The shared default stays unchanged.',
      );
    const picked = request.review?.presetId;
    if (picked && view.selected) return changed(view);
    const id = picked ?? view.presetId;
    if (!id)
      return prompt(
        view,
        view.picker ? 'changed' : 'choose',
        'Save a default preset for this and future summaries.',
      );
    let prepared;
    try {
      if (
        view.sharedAction &&
        !configurationFor(view.settings.settings).presets.some((p) => p.id === id && sharedWrite(p))
      )
        throw Error('Choose an available shared Write Model Preset.');
      prepared = prepareWritePreset(view.settings.settings, id);
      await checkModel(prepared.choices, stage);
    } catch (error) {
      return prompt(
        { ...view, presetId: id },
        view.picker || view.sharedAction ? 'changed' : 'repair',
        error instanceof Error ? error.message : 'The saved model preset is unavailable.',
      );
    }
    // A catalog check or live page comparison may yield to navigation or a settings edit.
    // Review the new inputs before saving a default or handing a frozen batch to the runner.
    stage?.('launch.recheck');
    let latest = await inspect(request);
    if (latest.settings.state !== 'ready') throw new Error(latest.settings.error);
    if (latest.stamp !== view.stamp) return changed(latest);
    if (!view.picker && !view.sharedAction && picked && picked !== view.presetId) {
      await saveChoices(latest.saved.source, { ...latest.saved.choices, builtinPresetId: picked });
      latest = await inspect(request);
      if (latest.stamp !== (await revisionOf({ ...view.token, presetId: picked })))
        return changed(latest);
    }
    const input = prepared.choices;
    const batch: DigestBatch = {
      ...latest.sources,
      id: request.id,
      createdAt: Date.now(),
      pdfProcessing: view.settings.settings.summaryPdfProcessing ?? 'attachment',
      ...(view.selected
        ? { action: { ...view.selected, input } }
        : view.sharedAction
          ? {
              sharedAction: view.sharedAction,
              prompt: view.sharedAction.instructions,
              summaryInput: input,
            }
          : { prompt: SUMMARY_PROMPT, summaryInput: input }),
    };
    stage?.('launch.starting');
    const accepted = await start(batch, prepared.credential, !!request.previousBatchId);
    return {
      kind: accepted.id === batch.id ? 'started' : 'reused',
      batch: accepted,
      comparisons: [],
    };
  };
}
