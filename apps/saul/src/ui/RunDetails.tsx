import { ActionLabel } from './ActionLabel';
import { formatOption, formatProvider, formatSeconds, requestedSpeed, servedTier } from './format';
import { MetadataList, type MetadataField } from './MetadataList';
import type { RunResult } from '../../shared/protocol/history-types.ts';

/** Recorded facts for this attempt. Older and cross-app rows can have fewer fields. */
export function RunMetadata({ run }: { run: RunResult }) {
  const fields: MetadataField[] = [];
  if (run.recipe) fields.push(['Action', run.recipe.name]);
  if (run.preset) fields.push(['Model Preset', run.preset.name]);
  const recorded = run.recordedOptions;
  if (recorded?.connectionName) fields.push(['Connection', recorded.connectionName]);
  if (run.provider) fields.push(['Provider', formatProvider(run.provider)]);
  if (run.capability) fields.push(['Capability', formatOption(run.capability, 'capability')]);
  fields.push(['Model', run.model || '—']);
  if (run.capability === 'draw' && run.imageOptions) {
    const { outputFormat, size, quality } = run.imageOptions;
    fields.push(
      ['Output format', outputFormat ? formatOption(outputFormat, 'outputFormat') : '—'],
      ['Size', size ? formatOption(size, 'imageSize') : '—'],
      ['Quality', quality ? formatOption(quality, 'imageQuality') : '—'],
    );
  }
  if (recorded && run.capability !== 'draw') {
    if (recorded.effort !== undefined)
      fields.push(['Effort', formatOption(recorded.effort, 'effort')]);
    fields.push(
      ['Requested speed', requestedSpeed(recorded.requestedServiceTier)],
      ['Served tier', servedTier(recorded.actualServiceTier)],
    );
  }
  fields.push(
    ['Total time', formatSeconds(run.latencyMs === undefined ? undefined : run.latencyMs / 1000)],
    ['Created', new Date(run.createdAt).toLocaleString()],
  );
  return (
    <>
      <MetadataList fields={fields} />
      {run.provider === 'chatgpt-plan' && (
        <a
          className="saul-usage-link"
          aria-label="Manage usage"
          title="Manage usage"
          href="https://chatgpt.com/settings/usage"
          target="_blank"
          rel="noreferrer"
        >
          <ActionLabel short="Usage" full="Manage usage" />
        </a>
      )}
    </>
  );
}
