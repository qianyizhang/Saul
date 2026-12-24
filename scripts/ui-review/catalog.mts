import type { Dimensions, Mode, ReviewCase, ReviewPage, Scope, Theme, Variant } from './model.mts';

export const browserSurfaces = [
  {
    id: 'popup',
    specs: ['ui-layout', 'deep-dives', 'digest', 'history'],
    images: /^(01-|03-|04-|05-|popup-summaries|deep-dives?-|recently-deleted|cross-app-reader)/,
  },
  {
    id: 'workspace',
    specs: ['ui-layout', 'settings-layout', 'shared-settings', 'inspection', 'article-access'],
    images: /^(06-|07-|settings-|integrations-|inspection-)/,
  },
  {
    id: 'side-panel',
    specs: ['summary-panel', 'browser-annotations'],
    images:
      /^(summary-side-panel-|saved-summaries-|sidebar-review|annotation-(late-image|light|dark|inspect|minimum))/,
  },
  {
    id: 'reading',
    specs: ['ui-layout', 'browser-annotations', 'illustrate', 'positioning', 'article-access'],
    images:
      /^(02-|08-|09-|10-|11-|12-|13-|page-(index-)?card|anchored-note|annotation-typing|corner-dock-|article-share-|illustrate-|explanation-card-moved)/,
  },
  {
    id: 'summaries',
    specs: ['digest', 'pdf-summary', 'summary-context-menu'],
    images: /^(summary-reader|pdf-summary|single-summary-)/,
  },
  {
    id: 'tab-board',
    specs: ['mcp-app', 'tab-interactions'],
    images:
      /^(board-|tab-board|duplicate-|workspace-(preview|applied)|composer-|selected-drag|folded-selection)/,
  },
] as const;
export const nativeSurfaces = [
  { id: 'notebook' },
  { id: 'quick-lookup' },
  { id: 'settings' },
] as const;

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

type PageRule = [source: RegExp, page: string, title: string];
type CaseRule = [surface: string, id: string, group: string, title: string, pages: PageRule[]];

const journeys: CaseRule[] = [
  [
    'popup|reading|workspace',
    'explain-a-passage',
    'Reading',
    'Explain and reopen a passage',
    [
      [/^01-reading$/, 'empty', 'Start in History'],
      [/^02-explanation$/, 'answer', 'Open an explanation'],
      [/^03-history$/, 'saved', 'Reopen the saved answer'],
      [/^06-full-workspace$/, 'workspace', 'Open the full Library'],
      [/^07-library$/, 'library', 'Review the Library'],
      [/^08-overlay$/, 'overlay', 'Read on the source page'],
      [
        /^explanation-card-moved$/,
        'repositioned',
        'Move the explanation away from the source text',
      ],
    ],
  ],
  [
    'reading',
    'read-with-concept-notes',
    'Reading',
    'Follow concepts while reading',
    [
      [/^09-streaming-reduced-motion$/, 'streaming', 'Read while the answer arrives'],
      [/^10-concept-note$/, 'concept', 'Open a concept note'],
      [/^11-page-list$/, 'page-list', 'Browse page explanations'],
    ],
  ],
  [
    'reading',
    'recover-reading',
    'Reading',
    'Handle a failed reading',
    [
      [/^13-incomplete-card$/, 'incomplete', 'Read the incomplete result'],
      [/^12-error-notification$/, 'repair', 'Find the repair action'],
    ],
  ],
  [
    'reading',
    'article-share',
    'Reading',
    'Share an article',
    [
      [/^article-share-success$/, 'shared', 'Confirm the recipient and time limit'],
      [/^article-share-undo$/, 'undo', 'Stop sharing this capture'],
      [/^article-share-failure-narrow$/, 'failure', 'Recover from a failed share'],
    ],
  ],
  [
    'reading',
    'annotate-source',
    'Annotations',
    'Annotate a source page',
    [
      [/^anchored-note$/, 'note', 'Write an anchored note'],
      [/^annotation-typing$/, 'typing', 'Type without page shortcuts'],
      [/^page-index-card$/, 'index', 'Browse page notes'],
      [/^page-card-review$/, 'review', 'Review the saved note'],
      [/^corner-dock$/, 'dock', 'Open saved page work'],
    ],
  ],
  [
    'side-panel',
    'annotate-in-side-panel',
    'Annotations',
    'Review annotations in the side panel',
    [
      [/^sidebar-review$/, 'overview', 'Review saved annotations'],
      [/^annotation-late-image$/, 'late-image', 'Find late image evidence'],
      [/^annotation$/, 'result', 'Review an annotation result'],
      [/^annotation-inspect$/, 'inspect', 'Inspect the request'],
      [/^annotation-minimum$/, 'evidence', 'Review page evidence in Min Mode'],
    ],
  ],
  [
    'reading',
    'illustrate-a-passage',
    'Reading',
    'Illustrate a passage',
    [[/^illustrate-gif(?:-narrow)?$/, 'animation', 'Preview the saved animation']],
  ],
  [
    'popup',
    'restore-saul-history',
    'History',
    'Restore a deleted Saul record',
    [
      [/^recently-deleted(?:-narrow)?$/, 'recently-deleted', 'Recently deleted'],
      [/^recently-deleted-bulk-confirmation(?:-narrow)?$/, 'confirm', 'Confirm a bulk move'],
    ],
  ],
  [
    'notebook',
    'restore-ez-history',
    'History',
    'Restore a deleted EZ lookup',
    [[/^recently-deleted$/, 'recently-deleted', 'Recently deleted']],
  ],
  [
    'popup',
    'resume-deep-dive',
    'Reading',
    'Resume a ChatGPT deep dive',
    [
      [/^deep-dive-settings$/, 'setup', 'Edit the deep dive instruction'],
      [/^deep-dives-narrow$/, 'saved', 'Reopen the linked chat'],
      [/^deep-dive-manual-draft$/, 'draft', 'Recover the manual draft'],
    ],
  ],
  [
    'side-panel',
    'summarize-in-side-panel',
    'Summaries',
    'Summarize a page in the side panel',
    [
      [/^summary-side-panel-picker$/, 'picker', 'Choose an Action'],
      [/^summary-side-panel-running$/, 'running', 'Watch the summary run'],
      [/^summary-side-panel(?:-ready)?$/, 'answer', 'Read the saved summary'],
      [/^summary-side-panel-inspection$/, 'inspect', 'Inspect the captured source'],
      [/^saved-summaries$/, 'history', 'Find saved summaries'],
    ],
  ],
  [
    'popup|summaries',
    'review-batch-summary',
    'Summaries',
    'Review a multi-page summary',
    [
      [/^summary-reader(?:-narrow)?$/, 'reader', 'Read the combined results'],
      [/^popup-summaries$/, 'history', 'Find the saved batch'],
      [/^summary-reader-delete-confirmation(?:-narrow)?$/, 'delete', 'Confirm summary deletion'],
    ],
  ],
  [
    'summaries',
    'summarize-single-page',
    'Summaries',
    'Summarize one page',
    [
      [/^single-summary-setup$/, 'setup', 'Repair missing summary setup'],
      [/^single-summary-running$/, 'running', 'Watch the summary run'],
      [/^single-summary-(?:ready|narrow)$/, 'answer', 'Read the saved summary'],
    ],
  ],
  [
    'summaries',
    'read-pdf-summary',
    'Summaries',
    'Review a PDF summary',
    [[/^pdf-summary$/, 'answer', 'Read captured PDF text']],
  ],
  [
    'popup|tab-board',
    'review-tab-proposal',
    'Tabs',
    'Review and apply a tab proposal',
    [
      [/^04-tabs$/, 'window', 'Choose tabs in the window'],
      [/^tab-board(?:-narrow)?$/, 'board', 'Review the board'],
      [/^workspace-preview$/, 'preview', 'Review proposed changes'],
      [/^workspace-applied$/, 'applied', 'Check the applied changes'],
    ],
  ],
  [
    'tab-board',
    'remove-duplicate-tabs',
    'Tabs',
    'Review duplicate tabs before removal',
    [[/^duplicate-(?:review|mobile)$|^duplicate$/, 'duplicates', 'Review duplicates']],
  ],
  [
    'tab-board',
    'compose-tab-request',
    'Tabs',
    'Recover a tab-board request',
    [
      [/^composer-pending$/, 'pending', 'Wait for delivery'],
      [/^composer-previous-request$/, 'previous', 'See the previous request'],
      [/^composer-error-narrow$/, 'error', 'Recover a rejected request'],
    ],
  ],
  [
    'tab-board',
    'organize-tabs',
    'Tabs',
    'Organize a crowded window',
    [
      [/^board(?:-mobile)?$/, 'board', 'Read the tab board'],
      [/^selected-drag$/, 'drag', 'Check how many tabs will move'],
      [/^folded-selection$/, 'moved', 'Check the folded window and undo the move'],
    ],
  ],
  [
    'popup|workspace',
    'repair-saul-connection',
    'Settings',
    'Repair a Saul connection',
    [
      [/^05-settings$/, 'preset', 'Check the preset connection'],
      [
        /^settings-(?:overview|actions)-missing-binding-390$/,
        'missing-binding',
        'Find a missing connection binding',
      ],
      [
        /^integrations-(?:standard|min)(?:-narrow)?$/,
        'integrations',
        'Check access and helper setup',
      ],
      [
        /^integrations-context-narrow$/,
        'context',
        'Choose reading permissions for each integration',
      ],
      [/^integrations-pair$/, 'pair', 'Approve an article sharing request'],
      [/^integrations-agent-simple$/, 'paired-status', 'Manage paired agents'],
      [/^integrations-permissions$/, 'permissions', 'Review agent edits and model access'],
      [/^integrations-paired-narrow$/, 'paired', 'Reconnect with only a paired integration'],
    ],
  ],
  [
    'workspace',
    'configure-saul',
    'Settings',
    'Configure Saul',
    [
      [/^settings-overview-\d+$/, 'overview', 'Overview'],
      [/^settings-connections-\d+$/, 'connections', 'Connections'],
      [/^settings-presets-\d+$/, 'presets', 'Models'],
      [/^settings-actions-\d+$/, 'actions', 'Actions'],
      [/^settings-shared-action-\d+$/, 'shared-action', 'Shared Action'],
      [/^settings-calls-\d+$/, 'calls', 'Calls'],
      [/^settings-preferences-\d+$/, 'preferences', 'Preferences'],
    ],
  ],
  [
    'workspace',
    'inspect-saul-attempt',
    'History',
    'Inspect a saved Saul request',
    [[/^inspection-\d+$/, 'inspect', 'Inspect literal input and output']],
  ],
  [
    'quick-lookup',
    'compose-quick-lookup',
    'Lookup',
    'Compose and recover a Quick Lookup',
    [
      [/^empty$/, 'compose', 'Compose a lookup'],
      [/^article-draft$/, 'article', 'Review a long draft'],
      [/^two-inputs$/, 'inputs', 'Fill multiple inputs'],
      [/^answer$/, 'answer', 'Read the saved answer'],
      [/^edit-draft-minimum-narrow$/, 'edit-draft', 'Edit a retained draft'],
      [/^retained-draft-(?:minimum|standard)-narrow$/, 'draft', 'Return to a retained draft'],
      [/^undo-new-minimum-narrow$/, 'undo-new', 'Restore a cleared draft'],
      [/^current-streaming-standard-narrow$/, 'streaming', 'Read a streaming result'],
      [/^current-unsaved-standard-narrow$/, 'unsaved', 'Recover an unsaved result'],
    ],
  ],
  [
    'notebook',
    'compose-notebook-lookup',
    'Lookup',
    'Compose and review a Notebook lookup',
    [
      [/^empty$/, 'compose', 'Compose a lookup'],
      [/^article-draft$/, 'article', 'Review a long draft'],
      [/^two-inputs$/, 'inputs', 'Fill multiple inputs'],
      [/^answer$/, 'answer', 'Read the saved answer'],
      [/^long-query-narrow$/, 'long-query', 'Read a long query and its answer'],
      [/^reader-details$/, 'details', 'Review long request details'],
      [/^reader-inspect$/, 'inspect', 'Inspect literal input and output'],
    ],
  ],
  [
    'quick-lookup',
    'compose-quick-image',
    'Lookup',
    'Compose a Quick Lookup image request',
    [[/^meme-blank$/, 'compose', 'Start a meme draft']],
  ],
  [
    'notebook',
    'compose-notebook-image',
    'Lookup',
    'Compose a Notebook image request',
    [[/^meme-blank$/, 'compose', 'Start a meme draft']],
  ],
  [
    'settings',
    'configure-ez',
    'Settings',
    'Configure EZ',
    [
      [/^overview$/, 'overview', 'Overview'],
      [/^connections$/, 'connections', 'Connections'],
      [/^(?:models|presets)$/, 'presets', 'Models'],
      [/^preset-editor$/, 'preset-editor', 'Edit a Model Preset'],
      [/^actions$/, 'actions', 'Actions'],
      [/^shared-action$/, 'shared-action', 'Shared Action'],
      [/^shared-action-repair$/, 'shared-action-repair', 'Repair a shared copy'],
      [/^preferences$/, 'preferences', 'Preferences'],
      [/^agent-pair$/, 'agent-pair', 'Approve draft access'],
      [/^agent-access$/, 'agent-access', 'Check EZ agent access'],
      [/^agent-permissions$/, 'agent-permissions', 'Review EZ agent permissions'],
      [/^shortcuts$/, 'shortcuts', 'Review shortcuts'],
      [/^shortcuts-standard-overridden$/, 'override', 'Override a shortcut'],
    ],
  ],
];

export type CatalogCapture = {
  reviewCase: Omit<ReviewCase, 'pages'>;
  page: ReviewPage;
  variant: Variant;
  viewport: Dimensions | null;
};

const dimensions = (width: number, height: number): Dimensions => ({ width, height });

function nativeViewport(surface: string, stem: string) {
  if (surface === 'settings') return dimensions(900, 750);
  if (surface === 'quick-lookup') {
    if (/^(retained-draft|edit-draft|undo-new)-minimum-narrow$/.test(stem))
      return dimensions(420, 500);
    if (/^(retained-draft|current-)/.test(stem)) return dimensions(420, 650);
    return dimensions(440, 600);
  }
  if (stem.startsWith('shared-native-')) return dimensions(540, 520);
  if (stem === 'long-query-narrow') return dimensions(780, 640);
  if (stem.startsWith('reader-')) return dimensions(540, 650);
  if (stem === 'recently-deleted') return dimensions(650, 530);
  return dimensions(960, 700);
}

function browserViewport(surface: string, stem: string): Dimensions | null {
  if (surface === 'side-panel') return null; // Current captures report viewport in the CDP sidecar.
  if (stem.startsWith('article-share-'))
    return dimensions(stem.endsWith('-narrow') ? 340 : 760, 520);
  if (stem.startsWith('cross-app-reader-')) return dimensions(440, 780);
  if (/^0[1345]-/.test(stem)) return dimensions(440, 600);
  if (/^0[67]-/.test(stem)) return dimensions(1000, 600);
  if (/^\d\d-/.test(stem)) return dimensions(1000, 800);
  if (stem.startsWith('recently-deleted') && stem.endsWith('-narrow')) return dimensions(360, 650);
  if (stem === 'recently-deleted-bulk-confirmation') return dimensions(440, 720);
  if (stem === 'deep-dives-narrow') return dimensions(360, 700);
  if (stem === 'illustrate-gif-narrow') return dimensions(390, 844);
  if (stem === 'summary-reader-narrow') return dimensions(420, 760);
  if (stem === 'single-summary-narrow') return dimensions(360, 760);
  if (/^(?:duplicate|board)-mobile$|^composer-error-narrow$/.test(stem))
    return dimensions(390, 850);
  if (/^board$|^duplicate$/.test(stem)) return dimensions(1100, 900);
  if (/^(selected-drag|folded-selection)$/.test(stem)) return dimensions(1100, 850);
  if (stem === 'tab-board-narrow') return dimensions(440, 850);
  if (stem === 'integrations-context-narrow') return dimensions(390, 800);
  if (/^integrations-(min|paired)-narrow$/.test(stem)) return dimensions(390, 720);
  const width = Number(stem.match(/-(\d+)$/)?.[1]);
  if (width && stem.startsWith('settings-')) return dimensions(width, 720);
  if (width && stem.startsWith('inspection-')) return dimensions(width, 850);
  return null;
}

function findJourney(scope: Scope, stem: string) {
  for (const [surfaces, id, group, title, pages] of journeys) {
    if (!surfaces.split('|').includes(scope.surface)) continue;
    const order = pages.findIndex(([source]) => source.test(stem));
    if (order === -1) continue;
    const [, pageId, pageTitle] = pages[order];
    return {
      reviewCase: { id, title, group },
      page: { id: pageId, title: pageTitle, order, fixture: `${id}/${pageId}` },
    };
  }
  // Preserve new named captures while their task placement is being authored.
  const id = `${scope.app}-${scope.surface}-${stem}`;
  const title = stem.replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
  return {
    reviewCase: { id, title, group: 'Uncatalogued' },
    page: { id: 'capture', title: 'Capture', order: 0, fixture: id },
  };
}

export function describeCapture(scope: Scope, filename: string): CatalogCapture {
  const { app, surface } = scope;
  const stem = filename.replace(/\.png$/, '').toLowerCase();
  const themed = stem.replace(/-(?:light|dark)(?=-|$)/, '');
  const shared =
    (surface === 'popup' && stem.startsWith('cross-app-reader-')) ||
    (surface === 'notebook' && stem.startsWith('shared-native-'));
  const theme: Theme =
    /(?:^|-)dark(?:-|$)/.test(stem) || stem === '09-streaming-reduced-motion'
      ? 'dark'
      : /(?:^|-)light(?:-|$)/.test(stem) ||
          /^(?:0[1-6]-|recently-deleted-bulk-confirmation$|summary-side-panel-ready$)/.test(stem)
        ? 'light'
        : 'unknown';
  const mode: Mode = /(?:^|-)standard(?:-|$)/.test(stem)
    ? 'standard'
    : /(?:^|-)(?:minimum|min)(?:-|$)/.test(stem) || app === 'ez' || shared
      ? 'min'
      : 'unknown';
  const layout = /(?:^|-)narrow(?:-|$)/.test(stem)
    ? 'narrow'
    : /-mobile$/.test(stem)
      ? 'mobile'
      : /^(?:settings-|inspection-).*\d$/.test(themed)
        ? `${themed.match(/\d+$/)?.[0]}px`
        : 'default';
  let { reviewCase, page } = findJourney(scope, themed);
  if (shared) {
    const match = sharedAnswer.pages.find(({ id }) => themed.endsWith(`-${id}`));
    if (!match) throw new Error(`Unknown Shared saved answer capture: ${filename}`);
    const { id, group, title } = sharedAnswer;
    reviewCase = { id, group, title };
    page = match;
  }
  return {
    reviewCase,
    page,
    variant: {
      ...scope,
      caseId: reviewCase.id,
      pageId: page.id,
      fixture: page.fixture,
      theme,
      mode,
      layout,
    },
    viewport: app === 'ez' ? nativeViewport(surface, themed) : browserViewport(surface, themed),
  };
}
