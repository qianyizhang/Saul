import { ActionLabel } from './ActionLabel';
import type { RunResult } from '../../shared/protocol/history-types.ts';

export function RunDetails({ run }: { run: RunResult }) {
  return (
    <details className="saul-run-details">
      <summary>Details</summary>
      <RunMetadata run={run} />
    </details>
  );
}

/** Recorded facts for the displayed attempt, never the current provider draft. */
export function RunMetadata({ run }: { run: RunResult }) {
  const provider =
    {
      'chatgpt-plan': 'ChatGPT plan',
      'openai-compatible': 'OpenAI compatible',
      'chrome-ai': 'Chrome on-device',
    }[run.provider] || run.provider;
  const rows = [
    ['Created', new Date(run.createdAt).toLocaleString()],
    ...(run.recipe ? [['Action', run.recipe.name]] : []),
    ...(run.preset ? [['Preset', run.preset.name]] : []),
    ['Provider', provider],
    ['Model', run.model],
    ...(run.capability === 'draw'
      ? [
          ['Output format', (run.imageOptions?.outputFormat ?? 'png').toUpperCase()],
          ['Size', run.imageOptions?.size ?? '1024x1024'],
          ['Quality', run.imageOptions?.quality ?? 'low'],
        ]
      : []),
    [
      'Total time',
      run.latencyMs === undefined ? 'Not recorded' : `${(run.latencyMs / 1000).toFixed(1)} s`,
    ],
  ];
  return (
    <>
      <dl className="saul-metadata">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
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
