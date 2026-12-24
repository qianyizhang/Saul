import tokens from '../../assets/design-tokens.css?inline';
import primitives from '../../assets/primitives.css?inline';
import styles from './share-notice.css?inline';
import { getErrorNotificationsMuted } from '../storage/notifications';

type Outcome = 'shared' | 'failed' | 'stopped' | 'uncertain';

// Runs in the isolated world, including on articles open before Saul was reloaded.
// Only a trusted click can return true. The share handle stays in the worker.
function present(url: string, outcome: Outcome, name: string, css: string) {
  if (location.href !== url) return false;
  const scope = globalThis as typeof globalThis & { dismissSaulShare?: () => void };
  scope.dismissSaulShare?.();
  const host = document.createElement('saul-share-notice');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  root.adoptedStyleSheets = [sheet];
  const box = document.createElement('div');
  box.className = 'share-notice saul-elevated';
  const message = document.createElement('div');
  message.setAttribute(
    'role',
    outcome === 'failed' || outcome === 'uncertain' ? 'alert' : 'status',
  );
  const title = document.createElement('strong');
  const actions = document.createElement('div');
  actions.className = 'row';
  box.append(message, actions);
  root.append(box);
  document.documentElement.append(host);
  const recipient = name === 'codex' ? 'Codex' : name;
  const [heading, detail] = (
    {
      shared: [
        'Shared with ' + recipient,
        'Available for 30 minutes. Ask ' +
          recipient +
          ' to read this article. Sharing doesn’t run an Action.',
      ],
      failed: [
        'Couldn’t share this article',
        'Check that the article text is visible and the integration is enabled in Saul Settings.',
      ],
      stopped: ['Sharing stopped', 'This share is no longer available to ' + recipient + '.'],
      uncertain: [
        'Couldn’t confirm Undo',
        'Check this share in Saul Settings → Preferences → Agent access.',
      ],
    } as const
  )[outcome];
  title.textContent = heading;
  message.append(title, detail);
  return new Promise<boolean>((resolve) => {
    let timer: number;
    function finish(undo = false) {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', dismiss);
      if (scope.dismissSaulShare === dismiss) delete scope.dismissSaulShare;
      host.remove();
      resolve(undo);
    }
    function dismiss() {
      finish();
    }
    function schedule() {
      window.clearTimeout(timer);
      if (!root.activeElement && !box.matches(':hover'))
        timer = window.setTimeout(dismiss, outcome === 'stopped' ? 4000 : 12000);
    }
    function button(label: string, undo: boolean) {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = undo ? 'btn primary' : 'btn quiet';
      control.textContent = label;
      control.onclick = (event) => {
        if (event.isTrusted) finish(undo);
      };
      actions.append(control);
    }
    if (outcome === 'shared') button('Undo', true);
    button('Dismiss', false);
    box.onkeydown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        dismiss();
      }
    };
    scope.dismissSaulShare = dismiss;
    window.addEventListener('pagehide', dismiss);
    box.onpointerenter = () => window.clearTimeout(timer);
    box.addEventListener('focusin', () => window.clearTimeout(timer));
    box.onpointerleave = schedule;
    box.addEventListener('focusout', () => queueMicrotask(schedule));
    schedule();
  });
}

export async function shareNotice(
  tabId: number,
  documentId: string,
  url: string,
  outcome: Outcome,
  name = '',
) {
  if (outcome === 'failed' && (await getErrorNotificationsMuted())) return false;
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    world: 'ISOLATED',
    func: present,
    args: [url, outcome, name, tokens + primitives + styles],
  });
  return frame?.result === true && frame.frameId === 0 && frame.documentId === documentId;
}
