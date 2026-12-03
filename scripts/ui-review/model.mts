export type App = 'saul' | 'ez';
export type Theme = 'light' | 'dark' | 'unknown';
export type Mode = 'min' | 'standard' | 'unknown';
export type Axis = 'app' | 'theme' | 'revision';
export type Dimensions = { width: number; height: number };
export type Scope = { app: App; surface: string };
export type Variant = Scope & {
  caseId: string;
  pageId: string;
  fixture: string;
  theme: Theme;
  mode: Mode;
  layout: string;
};
export type ReviewPage = { id: string; title: string; order: number; fixture: string };
export type ReviewCase = { id: string; title: string; group: string; pages: ReviewPage[] };
export type Revision = { commit: string; worktree: string | null };
export type Frame = {
  variant: string;
  run: string;
  image: string;
  source: string;
  sourceHash: string;
  sourcePixels: Dimensions;
  viewport: Dimensions | null;
  pixelRatio: number | null;
  revision: Revision | null;
  capturedAt: string | null;
};
export type ReviewImage = Dimensions & { path: string; bytes: number };
export type View = {
  caseId: string;
  pageId: string;
  axis: Axis;
  app: App;
  theme: Theme;
  mode: Mode;
  layout: string;
  zoom: string;
};
export type ReviewRun = {
  kind: 'capture' | 'legacy';
  startedAt: string;
  finishedAt: string | null;
  revision: Revision | null;
  scopes: (Scope & {
    status: 'pending' | 'complete' | 'failed' | 'interrupted';
    count: number;
    source?: string;
    sourceChanged?: boolean;
    error?: string;
  })[];
};
export type Manifest = {
  version: 1;
  cases: ReviewCase[];
  variants: Record<string, Variant>;
  frames: Record<string, Frame>;
  images: Record<string, ReviewImage>;
  before: Record<string, string>;
  after: Record<string, string>;
  runs: Record<string, ReviewRun>;
  promotions: { at: string; surfaces: Scope[]; count: number }[];
  legacy: { path: string; imported: number; skipped: string[] } | null;
};

export function variantId(variant: Variant): string {
  const { caseId, pageId, fixture, app, surface, theme, mode, layout } = variant;
  return [caseId, pageId, encodeURIComponent(fixture), app, surface, theme, mode, layout].join('/');
}

export function surfaceId(scope: Scope): string {
  return `${scope.app}/${scope.surface}`;
}

export const axes = {
  app: 'Saul / EZ',
  theme: 'Light / Dark',
  revision: 'Before / After',
} as const;

export type Pane = { label: string; variant?: string; frame: string | null };

export function comparison(manifest: Manifest, view: View): [Pane, Pane] {
  const fixture = manifest.cases
    .find(({ id }) => id === view.caseId)
    ?.pages.find(({ id }) => id === view.pageId)?.fixture;
  const candidates = Object.entries(manifest.variants).filter(
    ([, item]) =>
      item.caseId === view.caseId &&
      item.pageId === view.pageId &&
      item.fixture === fixture &&
      item.mode === view.mode &&
      item.layout === view.layout,
  );
  function pane(
    label: string,
    matches: (item: Variant) => boolean,
    pointers = manifest.after,
  ): Pane {
    const matching = candidates.filter(([, item]) => matches(item));
    // A comparison is resolved only when its selectors uniquely specify a variant.
    const variant = matching.length === 1 ? matching[0][0] : undefined;
    return { label, variant, frame: variant ? (pointers[variant] ?? null) : null };
  }
  const inApp = (item: Variant) => item.app === view.app;
  const inTheme = (item: Variant) => inApp(item) && item.theme === view.theme;
  switch (view.axis) {
    case 'app':
      return [
        pane('Saul', (item) => item.app === 'saul' && item.theme === view.theme),
        pane('EZ', (item) => item.app === 'ez' && item.theme === view.theme),
      ];
    case 'theme':
      return [
        pane('Light', (item) => inApp(item) && item.theme === 'light'),
        pane('Dark', (item) => inApp(item) && item.theme === 'dark'),
      ];
    case 'revision':
      return [pane('Before', inTheme, manifest.before), pane('After', inTheme)];
  }
}
