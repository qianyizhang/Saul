import { grantParents, type PairedGrant } from '../../../shared/protocol/paired-tools.mts';
import type { IntegrationView } from '../../native/integrations';
import { ControlIcon } from '../../ui/ControlIcon';
import { Disclosure } from '../../ui/Disclosure';

const labels = {
  library: 'Read Library on this Mac (Saul and EZ)',
  organizeLibrary: 'Organize Library (bookmark, delete, restore)',
  settings: 'Read settings and prompts',
  editSettings: 'Edit Saul settings',
  editSharedActions: 'Edit shared Actions (Saul and EZ)',
  articles: 'Read open articles in open tabs',
  runActions: 'Run Actions',
  annotations: 'Read annotations in this Chrome profile',
  explanations: 'Read explanations on this Mac',
} satisfies Record<PairedGrant, string>;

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
}: {
  entry: IntegrationView;
  toggle: (key: PairedGrant) => void;
}) {
  const id = (key: PairedGrant) => entry.id + '-' + key;
  const billing = entry.id + '-billing';
  function permission(key: PairedGrant, text: string) {
    const parent = grantParents[key];
    if (parent && !entry[parent]) {
      return (
        <td>
          <button
            type="button"
            className="permission-lock"
            disabled={!entry.enabled}
            aria-label={labels[key] + ' requires ' + labels[parent]}
            onClick={() => document.getElementById(id(parent))?.focus()}
          >
            <ControlIcon symbol="requiresPermission" />
            {text}
            <small>{key === 'editSharedActions' ? 'Read settings first' : 'Read first'}</small>
          </button>
        </td>
      );
    }
    return (
      <td>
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
      </td>
    );
  }
  return (
    <div className="agent-permissions">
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
              Settings<small>Includes prompts</small>
            </th>
            {permission('settings', 'Read')}
            {permission('editSettings', 'Edit Saul')}
            <Unsupported />
          </tr>
          <tr>
            <th scope="row">
              Shared Actions<small>Edits affect both apps</small>
            </th>
            <td>
              <span className={entry.enabled && entry.settings ? 'permission-inherited' : ''}>
                {!entry.enabled ? 'Paused' : entry.settings ? '✓ Via settings' : 'Off · Settings'}
              </span>
            </td>
            {permission('editSharedActions', 'Edit')}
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
          <div>Organize allows bookmarks, deletion and restore.</div>
          <div>Run sends a shared article or an allowed open tab to a model.</div>
        </Disclosure>
      </div>
    </div>
  );
}
