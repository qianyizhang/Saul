import { useState } from 'react';
import {
  pairedGrants,
  grantParents,
  type PairedGrant,
} from '../../../shared/protocol/paired-tools.mts';
import type { IntegrationView } from '../../native/integrations';
import { ControlIcon } from '../../ui/ControlIcon';
import { Disclosure } from '../../ui/Disclosure';

const labels = {
  library: 'Read Library on this Mac (Saul and EZ)',
  organizeLibrary: 'Organize Library (bookmark, delete, restore)',
  settings: 'Read settings and prompts',
  createLocalActions: 'Create local Actions',
  createSharedActions: 'Create shared Actions (Saul and EZ)',
  editSettings: 'Edit Saul settings',
  editSharedActions: 'Edit shared Actions (Saul and EZ)',
  articles: 'Read open articles in open tabs',
  runActions: 'Run Actions',
  annotations: 'Read annotations in this Chrome profile',
  explanations: 'Read explanations on this Mac',
} satisfies Record<PairedGrant, string>;

const presets: { name: string; grants: PairedGrant[]; detail: string }[] = [
  { name: 'Read', grants: ['articles'], detail: 'Open tabs' },
  { name: 'Prepare', grants: ['articles', 'settings'], detail: 'Open tabs · Settings and prompts' },
  {
    name: 'Run',
    grants: ['articles', 'settings', 'runActions'],
    detail: 'Open tabs · Settings and prompts · Model runs',
  },
];

function PermissionPreset({
  entry,
  apply,
}: {
  entry: IntegrationView;
  apply: (keys: PairedGrant[]) => void;
}) {
  const keys = pairedGrants.keyof().options;
  const current = presets.find((p) => keys.every((k) => entry[k] === p.grants.includes(k)));
  const [selection, select] = useState<{ revision: string; name: string }>();
  const pending =
    selection?.revision === entry.revision
      ? presets.find((p) => p.name === selection.name)
      : undefined;
  const changed = pending && pending !== current;
  return (
    <div className="permission-preset">
      <div className="row field">
        <label htmlFor={entry.id + '-preset'}>Preset</label>
        <select
          id={entry.id + '-preset'}
          disabled={!entry.enabled}
          value={pending?.name ?? current?.name ?? ''}
          onChange={(event) => select({ revision: entry.revision, name: event.target.value })}
        >
          {!current && (
            <option value="">{keys.some((k) => entry[k]) ? 'Custom' : 'Shares only'}</option>
          )}
          {presets.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
        <button
          type="button"
          className="btn"
          disabled={!entry.enabled || !changed}
          aria-label="Apply permission preset"
          aria-describedby={entry.id + '-preset-detail'}
          onClick={() => {
            if (changed) apply(pending.grants);
          }}
        >
          Apply
        </button>
      </div>
      <div id={entry.id + '-preset-detail'} role="status" className="small">
        {changed && (
          <>
            Replaces permissions · {pending.detail}
            {pending.name === 'Run' && ' · Charges may apply'}
          </>
        )}
      </div>
    </div>
  );
}

function Unsupported() {
  return (
    <td>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Unsupported</span>
    </td>
  );
}

export function AgentPermissions({
  entry,
  toggle,
  apply,
}: {
  entry: IntegrationView;
  toggle: (key: PairedGrant) => void;
  apply: (keys: PairedGrant[]) => void;
}) {
  const id = (key: PairedGrant) => entry.id + '-' + key;
  const billing = entry.id + '-billing';
  function permission(key: PairedGrant, text: string) {
    return <td>{control(key, text)}</td>;
  }
  function control(key: PairedGrant, text: string) {
    const parent = grantParents[key];
    if (parent && !entry[parent]) {
      return (
        <button
          type="button"
          className="permission-lock"
          disabled={!entry.enabled}
          aria-label={labels[key] + ' requires ' + labels[parent]}
          onClick={() => document.getElementById(id(parent))?.focus()}
        >
          <ControlIcon symbol="requiresPermission" />
          {text}
          <small>
            {key === 'editSharedActions' || key === 'createSharedActions'
              ? 'Read settings first'
              : 'Read first'}
          </small>
        </button>
      );
    }
    return (
      <label htmlFor={id(key)}>
        <input
          type="checkbox"
          id={id(key)}
          checked={entry[key]}
          disabled={!entry.enabled}
          aria-label={labels[key]}
          aria-describedby={key === 'runActions' ? billing : undefined}
          onChange={() => toggle(key)}
        />
        {text}
      </label>
    );
  }
  return (
    <div className="agent-permissions">
      <PermissionPreset entry={entry} apply={apply} />
      <table aria-label={'Permissions for ' + entry.name}>
        <thead>
          <tr>
            {['Feature', 'Read', 'Change', 'Use'].map((title) => (
              <th scope="col" key={title}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">
              Library<small>Saul and EZ</small>
            </th>
            {permission('library', 'Read')}
            {permission('organizeLibrary', 'Organize')}
            <Unsupported />
          </tr>
          <tr>
            <th scope="row">
              Settings<small>Prompts and local Actions</small>
            </th>
            {permission('settings', 'Read')}
            <td>
              {control('editSettings', 'Edit Saul')}
              {control('createLocalActions', 'Create local')}
            </td>
            <Unsupported />
          </tr>
          <tr>
            <th scope="row">
              Shared Actions<small>Saul and EZ</small>
            </th>
            <td>
              <span className={entry.enabled && entry.settings ? 'permission-inherited' : ''}>
                {!entry.enabled ? 'Paused' : entry.settings ? '✓ Via settings' : 'Off · Settings'}
              </span>
            </td>
            <td>
              {control('editSharedActions', 'Edit')}
              {control('createSharedActions', 'Create')}
            </td>
            <Unsupported />
          </tr>
          <tr>
            <th scope="row">
              Articles<small>Shares included · 30 min</small>
            </th>
            {permission('articles', 'Open tabs')}
            <Unsupported />
            {permission('runActions', 'Run')}
          </tr>
          <tr>
            <th scope="row">
              Annotations<small>This profile</small>
            </th>
            {permission('annotations', 'Read')}
            <Unsupported />
            <Unsupported />
          </tr>
          <tr>
            <th scope="row">
              Explanations<small>This Mac</small>
            </th>
            {permission('explanations', 'Read')}
            <Unsupported />
            <Unsupported />
          </tr>
        </tbody>
      </table>
      <div className="permission-effects small">
        <span id={billing}>Model charges may apply · Results saved in Calls</span>
        <span>Changes expire shares and captures</span>
        <Disclosure label="Access details">
          <div>Turning off Read clears dependent permissions.</div>
          <div>Create adds text Actions without editing existing ones.</div>
          <div>Organize allows bookmarks, deletion and restore.</div>
          <div>Run sends a shared article or an allowed open tab to a model.</div>
        </Disclosure>
      </div>
    </div>
  );
}
