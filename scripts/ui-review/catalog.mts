import { browserCaptures } from '../../apps/saul/tests/e2e/review-captures.ts';
import { nativeCaptures, optionalNativeCaptures } from '../../apps/ez/Tests/review-captures.mts';
import {
  variantId,
  type Dimensions,
  type Mode,
  type ReviewCase,
  type ReviewPage,
  type Scope,
  type Theme,
  type Variant,
} from './model.mts';

export const sharedAnswer: ReviewCase = {
  id: 'shared-saved-answer',
  title: 'Shared saved answer',
  group: 'History',
  pages: ['Answer', 'Details', 'Inspect'].map((title, order) => ({
    id: title.toLowerCase(),
    title,
    order,
    fixture: 'shared-native-history',
  })),
};

function journey(
  id: string,
  group: string,
  title: string,
  pages: [string, number, string][],
): ReviewCase {
  return {
    id,
    group,
    title,
    pages: pages.map(([page, order, label]) => ({
      id: page,
      title: label,
      order,
      fixture: page === 'capture' ? id : id + '/' + page,
    })),
  };
}

const journeys = [
  sharedAnswer,
  journey('annotate-in-side-panel', 'Annotations', 'Review annotations in the side panel', [
    ['overview', 0, 'Review saved annotations'],
    ['late-image', 1, 'Find late image evidence'],
    ['result', 2, 'Review an annotation result'],
    ['inspect', 3, 'Inspect the request'],
    ['evidence', 4, 'Review page evidence in Min Mode'],
  ]),
  journey('annotate-source', 'Annotations', 'Annotate a source page', [
    ['note', 0, 'Write an anchored note'],
    ['typing', 1, 'Type without page shortcuts'],
    ['index', 2, 'Browse page notes'],
    ['review', 3, 'Review the saved note'],
    ['dock', 4, 'Open saved page work'],
  ]),
  journey('article-share', 'Reading', 'Share an article', [
    ['shared', 0, 'Confirm the recipient and time limit'],
    ['undo', 1, 'Stop sharing this capture'],
    ['failure', 2, 'Recover from a failed share'],
  ]),
  journey('board-diagnostics', 'Tabs', 'Inspect Board activity', [
    ['hosted', 0, 'Inspect a hosted send'],
    ['standalone', 1, 'Inspect the standalone board'],
  ]),
  journey('compose-notebook-image', 'Lookup', 'Compose a Notebook image request', [
    ['compose', 0, 'Start a meme draft'],
  ]),
  journey('compose-notebook-lookup', 'Lookup', 'Compose and review a Notebook lookup', [
    ['compose', 0, 'Compose a lookup'],
    ['article', 1, 'Review a long draft'],
    ['inputs', 2, 'Fill multiple inputs'],
    ['answer', 3, 'Read the saved answer'],
    ['long-query', 4, 'Read a long query and its answer'],
    ['details', 5, 'Review long request details'],
    ['inspect', 6, 'Inspect literal input and output'],
  ]),
  journey('compose-quick-image', 'Lookup', 'Compose a Quick Lookup image request', [
    ['compose', 0, 'Start a meme draft'],
  ]),
  journey('compose-quick-lookup', 'Lookup', 'Compose and recover a Quick Lookup', [
    ['compose', 0, 'Compose a lookup'],
    ['article', 1, 'Review a long draft'],
    ['inputs', 2, 'Fill multiple inputs'],
    ['answer', 3, 'Read the saved answer'],
    ['edit-draft', 4, 'Edit a retained draft'],
    ['draft', 5, 'Return to a retained draft'],
    ['undo-new', 6, 'Restore a cleared draft'],
    ['streaming', 7, 'Read a streaming result'],
    ['unsaved', 8, 'Recover an unsaved result'],
  ]),
  journey('compose-tab-request', 'Tabs', 'Recover a tab-board request', [
    ['pending', 0, 'Wait for delivery'],
    ['previous', 1, 'See the previous request'],
    ['error', 2, 'Recover a rejected request'],
  ]),
  journey('configure-ez', 'Settings', 'Configure EZ', [
    ['connections', 1, 'Connections'],
    ['presets', 2, 'Models'],
    ['preset-editor', 3, 'Edit a Model Preset'],
    ['actions', 4, 'Actions'],
    ['shared-action', 5, 'Shared Action'],
    ['shared-action-repair', 6, 'Repair a shared copy'],
    ['preferences', 7, 'Preferences'],
    ['agent-pair', 8, 'Approve draft access'],
    ['agent-access', 9, 'Check EZ agent access'],
    ['agent-permissions', 10, 'Review EZ agent permissions'],
    ['shortcuts', 11, 'Review shortcuts'],
    ['override', 12, 'Override a shortcut'],
  ]),
  journey('configure-saul', 'Settings', 'Configure Saul', [
    ['connections', 1, 'Connections'],
    ['presets', 2, 'Models'],
    ['actions', 3, 'Actions'],
    ['shared-action', 4, 'Shared Action'],
    ['preferences', 6, 'Preferences'],
  ]),
  journey('explain-a-passage', 'Reading', 'Explain and reopen a passage', [
    ['empty', 0, 'Start in History'],
    ['answer', 1, 'Open an explanation'],
    ['saved', 2, 'Reopen the saved answer'],
    ['workspace', 3, 'Open the full Library'],
    ['library', 4, 'Review the Library'],
    ['overlay', 5, 'Read on the source page'],
    ['repositioned', 6, 'Move the explanation away from the source text'],
  ]),
  journey('illustrate-a-passage', 'Reading', 'Illustrate a passage', [
    ['animation', 0, 'Preview the saved animation'],
  ]),
  journey('inspect-saul-attempt', 'History', 'Inspect a saved Saul request', [
    ['inspect', 0, 'Inspect literal input and output'],
  ]),
  journey('organize-tabs', 'Tabs', 'Organize a crowded window', [
    ['board', 0, 'Read the tab board'],
    ['drag', 1, 'Check how many tabs will move'],
    ['moved', 2, 'Check the folded window and undo the move'],
  ]),
  journey('read-pdf-summary', 'Summaries', 'Review a PDF summary', [
    ['incomplete', 0, 'Recover from an unreadable viewer'],
    ['answer', 1, 'Read captured PDF text'],
  ]),
  journey('read-with-concept-notes', 'Reading', 'Follow concepts while reading', [
    ['streaming', 0, 'Read while the answer arrives'],
    ['concept', 1, 'Open a concept note'],
    ['page-list', 2, 'Browse page explanations'],
  ]),
  journey('recover-reading', 'Reading', 'Handle a failed reading', [
    ['incomplete', 0, 'Read the incomplete result'],
    ['repair', 1, 'Find the repair action'],
  ]),
  journey('remove-duplicate-tabs', 'Tabs', 'Review duplicate tabs before removal', [
    ['duplicates', 0, 'Review duplicates'],
  ]),
  journey('repair-saul-connection', 'Settings', 'Repair a Saul connection', [
    ['preset', 0, 'Check the preset connection'],
    ['missing-binding', 1, 'Find a missing connection binding'],
    ['integrations', 2, 'Check access and helper setup'],
    ['context', 3, 'Choose reading permissions for each integration'],
    ['pair', 4, 'Approve an article sharing request'],
    ['paired-status', 5, 'Manage paired agents'],
    ['permissions', 6, 'Review agent edits and model access'],
    ['paired', 7, 'Reconnect with only a paired integration'],
  ]),
  journey('restore-ez-history', 'History', 'Restore a deleted EZ lookup', [
    ['recently-deleted', 0, 'Recently deleted'],
  ]),
  journey('restore-saul-history', 'History', 'Restore a deleted Saul record', [
    ['recently-deleted', 0, 'Recently deleted'],
    ['confirm', 1, 'Confirm a bulk move'],
  ]),
  journey('resume-deep-dive', 'Reading', 'Resume a ChatGPT deep dive', [
    ['setup', 0, 'Edit the deep dive instruction'],
    ['saved', 1, 'Reopen the linked chat'],
    ['draft', 2, 'Recover the manual draft'],
  ]),
  journey('review-batch-summary', 'Summaries', 'Review a multi-page summary', [
    ['reader', 0, 'Read the combined results'],
    ['history', 1, 'Find the saved batch'],
    ['delete', 2, 'Confirm summary deletion'],
  ]),
  journey('review-tab-proposal', 'Tabs', 'Review and apply a tab proposal', [
    ['window', 0, 'Choose tabs in the window'],
    ['board', 1, 'Review the board'],
    ['preview', 2, 'Review proposed changes'],
    ['applied', 3, 'Check the applied changes'],
  ]),
  journey('ez-settings-connection-recovery', 'Settings', 'Repair a connection', [
    ['capture', 0, 'Capture'],
  ]),
  journey('saul-tab-board-board-menu-resized', 'Tabs', 'Board menu resized', [
    ['capture', 0, 'Capture'],
  ]),
  journey('summarize-in-side-panel', 'Summaries', 'Summarize a page in the side panel', [
    ['picker', 0, 'Choose an Action'],
    ['running', 1, 'Watch the summary run'],
    ['answer', 2, 'Read the saved summary'],
    ['inspect', 3, 'Inspect the captured source'],
    ['history', 4, 'Find saved summaries'],
  ]),
  journey('summarize-single-page', 'Summaries', 'Summarize one page', [
    ['setup', 0, 'Repair missing summary setup'],
    ['running', 1, 'Watch the summary run'],
    ['answer', 2, 'Read the saved summary'],
  ]),
];

export type CatalogCapture = {
  reviewCase: Omit<ReviewCase, 'pages'>;
  page: ReviewPage;
  variant: Variant;
  viewport: Dimensions | null;
};

const captures = new Map<string, CatalogCapture>();
const ids = new Set<string>();
const key = (scope: Scope, filename: string) => [scope.app, scope.surface, filename].join('/');
const browser = new Map<string, Map<string, string>>();
const native = new Map<string, Set<string>>();

type Fixture = readonly [
  stem: string,
  caseId: string,
  pageId: string,
  appearance: Theme | 'both',
  mode: Mode,
  layout: string,
  size: readonly [number, number] | null,
];
function register(
  scope: Scope,
  spec: string,
  [stem, caseId, pageId, appearance, mode, layout, size]: Fixture,
  optional = false,
) {
  const item = journeys.find((c) => c.id === caseId);
  const page = item?.pages.find((p) => p.id === pageId);
  if (!item || !page) throw new Error('Unknown review page ' + caseId + '/' + pageId);
  const { id, title, group } = item;
  const viewport = size ? { width: size[0], height: size[1] } : null;
  const themes: Theme[] = appearance === 'both' ? ['light', 'dark'] : [appearance];
  for (const theme of themes) {
    const filename = stem + (appearance === 'both' ? '-' + theme : '') + '.png';
    const name = key(scope, filename);
    const variant = { ...scope, caseId, pageId, theme, mode, layout, fixture: page.fixture };
    const identity = variantId(variant);
    if (captures.has(name) || ids.has(identity))
      throw new Error('Duplicate review capture ' + name + ' ' + identity);
    ids.add(identity);
    captures.set(name, { reviewCase: { id, title, group }, page, variant, viewport });
    if (scope.app === 'saul') {
      const files = browser.get(scope.surface) ?? new Map<string, string>();
      files.set(filename, spec);
      browser.set(scope.surface, files);
    } else if (!optional) {
      const files = native.get(scope.surface) ?? new Set<string>();
      files.add(filename);
      native.set(scope.surface, files);
    }
  }
}

for (const [surface, spec, ...data] of browserCaptures)
  register({ app: 'saul', surface }, spec, data);
for (const [surface, ...data] of nativeCaptures) register({ app: 'ez', surface }, '', data);
for (const [surface, ...data] of optionalNativeCaptures)
  register({ app: 'ez', surface }, '', data, true);

export const browserSurfaces = Array.from(browser, ([id, files]) => ({
  id,
  files,
  specs: [...new Set(files.values())],
}));
export const nativeSurfaces = Array.from(native, ([id, files]) => ({ id, files }));

export function describeCapture(scope: Scope, filename: string): CatalogCapture {
  const entry = captures.get(key(scope, filename));
  if (!entry) throw new Error('Undeclared review capture ' + key(scope, filename));
  return structuredClone(entry);
}
