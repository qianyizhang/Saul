/// <reference lib="dom" />
import { axes, comparison, surfaceId } from './model.mts';
import type { App, Axis, Manifest, Mode, Pane, ReviewCase, Theme, View } from './model.mts';

const appNames = { saul: 'Saul', ez: 'EZ' };
const surfaceNames: Record<string, string> = {
  popup: 'Toolbar popup',
  workspace: 'Full workspace',
  'side-panel': 'Chrome side panel',
  reading: 'In-page reading',
  summaries: 'Summary reader',
  'tab-board': 'Tab Board',
  notebook: 'Notebook',
  'quick-lookup': 'Quick Lookup',
  settings: 'Settings',
};
const themeNames = { light: 'Light', dark: 'Dark', unknown: 'Unrecorded' };
const modeNames = { min: 'Min', standard: 'Standard', unknown: 'Unrecorded' };
const zooms = { fit: 'Fit width', '100': '100%', '150': '150%', '200': '200%' };
const fields = ['axis', 'app', 'theme', 'mode', 'layout', 'zoom'] as const;
const noCapture = 'none';
type Choice = [value: string, label: string];
type State = { view: View; pinned?: [string, string] };

function element<T extends Element>(id: string) {
  return document.querySelector<T>(`#${id}`)!;
}

function setOptions(select: HTMLSelectElement, choices: Choice[], selected: string) {
  const equal =
    select.options.length === choices.length &&
    choices.every(
      ([value, label], index) =>
        select.options[index].value === value && select.options[index].text === label,
    );
  if (!equal) select.replaceChildren(...choices.map(([value, label]) => new Option(label, value)));
  select.value = selected;
}

function namesForSurface(id: string) {
  const [app, surface] = id.split('/');
  return `${appNames[app as keyof typeof appNames] ?? app} · ${surfaceNames[surface] ?? surface}`;
}

function choicesFor(manifest: Manifest, caseId: string) {
  const variants = Object.values(manifest.variants).filter((item) => item.caseId === caseId);
  const values = <T,>(take: (item: (typeof variants)[number]) => T) =>
    [...new Set(variants.map(take))].sort();
  return {
    apps: values(({ app }) => app),
    app: Object.entries(appNames),
    theme: values(({ theme }) => theme).map((id): Choice => [id, themeNames[id]]),
    mode: values(({ mode }) => mode).map((id): Choice => [id, modeNames[id]]),
    layout: values(({ layout }) => layout).map((id): Choice => [
      id,
      id === 'default' ? 'Default' : id === 'narrow' ? 'Narrow' : id,
    ]),
  };
}

function restore(manifest: Manifest, fragment: string): State {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  const caseId = params.get('case') ?? manifest.cases[0].id;
  const record = manifest.cases.find(({ id }) => id === caseId);
  const options = choicesFor(manifest, caseId);
  const left = params.get('left');
  const right = params.get('right');
  const pinned: State['pinned'] = left !== null && right !== null ? [left, right] : undefined;
  const choose = <T extends string>(key: string, allowed: Record<T, string>, fallback: T): T => {
    const value = params.get(key);
    return value && Object.hasOwn(allowed, value) ? (value as T) : fallback;
  };
  const pageId = params.get('page') ?? record?.pages[0]?.id ?? '';
  const pageVariants = Object.values(manifest.variants).filter(
    (item) => item.caseId === caseId && item.pageId === pageId,
  );
  const layout =
    params.get('layout') ??
    (pageVariants.some((item) => item.layout === 'default')
      ? 'default'
      : (pageVariants[0]?.layout ?? 'default'));
  const inLayout = pageVariants.filter((item) => item.layout === layout);
  const app = choose<App>('app', appNames, inLayout[0]?.app ?? options.apps[0] ?? 'saul');
  const inApp = inLayout.filter((item) => item.app === app);
  const reference = inApp.find(({ theme }) => theme === 'light') ?? inApp[0];
  const theme = choose<Theme>('theme', themeNames, reference?.theme ?? 'light');
  const mode = choose<Mode>('mode', modeNames, reference?.mode ?? 'min');
  const modeThemes = new Set(inApp.filter((item) => item.mode === mode).map((item) => item.theme));
  const fallbackAxis =
    options.apps.length > 1 || caseId === 'shared-saved-answer'
      ? 'app'
      : modeThemes.has('light') && modeThemes.has('dark')
        ? 'theme'
        : 'revision';
  return {
    pinned,
    view: {
      caseId,
      pageId,
      axis: choose<Axis>('axis', axes, fallbackAxis),
      app,
      theme,
      mode,
      layout,
      zoom: choose<keyof typeof zooms>('zoom', zooms, 'fit'),
    },
  };
}

function exactHash(view: View, ids: [string, string]) {
  return (
    '#' +
    new URLSearchParams({
      case: view.caseId,
      page: view.pageId,
      ...Object.fromEntries(fields.map((field) => [field, view[field]])),
      left: ids[0],
      right: ids[1],
    }).toString()
  );
}

function paneElement(manifest: Manifest, record: ReviewCase, view: View, pane: Pane, id: string) {
  const figure = document.createElement('figure');
  figure.className = 'pane';
  const caption = document.createElement('figcaption');
  const title = document.createElement('div');
  title.className = 'pane-title';
  const heading = document.createElement('h3');
  heading.textContent = pane.label;
  title.append(heading);
  const meta = document.createElement('p');
  meta.className = 'pane-meta';
  caption.append(title, meta);
  const stage = document.createElement('div');
  stage.className = 'stage';
  figure.append(caption, stage);

  const showMissing = (reason: string) => {
    const missing = document.createElement('p');
    missing.textContent = reason;
    stage.replaceChildren(missing);
    stage.removeAttribute('tabindex');
    stage.removeAttribute('role');
    stage.removeAttribute('aria-label');
    title.querySelector('a')?.remove();
  };
  const frame = Object.hasOwn(manifest.frames, id) ? manifest.frames[id] : undefined;
  const variant = pane.variant ? manifest.variants[pane.variant] : undefined;
  const image = frame && frame.variant === pane.variant ? manifest.images[frame.image] : undefined;
  if (!frame || !image || !variant) {
    meta.textContent = variant ? namesForSurface(surfaceId(variant)) : '';
    meta.hidden = !meta.textContent;
    showMissing(
      id === noCapture
        ? `No ${pane.label} capture matches this page and selection.`
        : 'This captured version is unavailable.',
    );
    return figure;
  }

  const revision = frame.revision
    ? `${frame.revision.commit.slice(0, 9)}${frame.revision.worktree ? ' + local edits' : ''}`
    : 'Legacy capture · revision unrecorded';
  meta.textContent = [
    view.axis === 'app' ? surfaceNames[variant.surface] : namesForSurface(surfaceId(variant)),
    `${image.width} × ${image.height} px`,
    revision,
  ].join(' · ');
  const open = document.createElement('a');
  open.href = image.path;
  open.target = '_blank';
  open.rel = 'noopener';
  open.textContent = 'Open image';
  open.setAttribute('aria-label', `Open ${pane.label} image in a new tab`);
  title.append(open);

  const img = document.createElement('img');
  const page = record.pages.find(({ id }) => id === variant.pageId);
  img.alt = `${appNames[variant.app]} ${surfaceNames[variant.surface]} · ${record.title}, ${page?.title} · ${themeNames[variant.theme]}`;
  img.width = image.width;
  img.height = image.height;
  img.addEventListener('error', () => showMissing('This captured image is unavailable.'));
  img.src = image.path;
  stage.toggleAttribute('data-fit', view.zoom === 'fit');
  const displayWidth = view.zoom === 'fit' ? image.width : (image.width * Number(view.zoom)) / 100;
  stage.style.setProperty('--image-width', `${displayWidth}px`);
  stage.tabIndex = 0;
  stage.setAttribute('role', 'region');
  stage.setAttribute('aria-label', `${pane.label} screenshot`);
  stage.append(img);
  return figure;
}

function diagnostics(manifest: Manifest) {
  const latest = new Map<
    string,
    { run: string; status: Manifest['runs'][string]['scopes'][number] }
  >();
  for (const [run, entry] of Object.entries(manifest.runs)) {
    for (const status of entry.scopes) latest.set(surfaceId(status), { run, status });
  }
  const incomplete = [...latest.entries()].filter(
    ([, { status }]) => status.status !== 'complete' || status.sourceChanged,
  );
  element<HTMLElement>('diagnostics').hidden = incomplete.length === 0;
  element('diagnostics-title').textContent =
    `Capture status · ${incomplete.length} surface(s) need review`;
  element('diagnostics-list').replaceChildren(
    ...incomplete.map(([surface, { run, status }]) => {
      const item = document.createElement('li');
      const why =
        status.error ??
        (status.sourceChanged
          ? 'The checkout changed during capture. The frame records the revision at producer start.'
          : undefined) ??
        'Capture started. Reload for updates. If the capture stopped, use make ss SURFACE=recover.';
      item.textContent = `${namesForSurface(surface)} · ${status.status} · ${status.count} published · ${why} · ${status.source ?? run}`;
      return item;
    }),
  );
}

async function start() {
  const response = await fetch('manifest.json');
  if (response.status === 404) throw new Error('No review yet. Start with make ss.');
  if (!response.ok) throw new Error('The review manifest could not be read.');
  const manifest: Manifest = await response.json();
  if (manifest.version !== 1) throw new Error('This viewer requires a version 1 manifest.');

  let state = restore(manifest, location.hash);
  let resolved: [string, string] = [noCapture, noCapture];
  const filter = (name: (typeof fields)[number]) => element<HTMLSelectElement>(name);
  const paneList = element('panes');
  const casePicker = element<HTMLSelectElement>('case');
  const pagePicker = element<HTMLSelectElement>('page');
  const previous = element<HTMLButtonElement>('previous');
  const next = element<HTMLButtonElement>('next');
  const current = element<HTMLButtonElement>('current');
  const feedback = element('feedback');

  function render(historyAction: 'replace' | 'push') {
    const { view, pinned } = state;
    const record = manifest.cases.find(({ id }) => id === view.caseId);
    const index = record?.pages.findIndex(({ id }) => id === view.pageId) ?? -1;
    const options = choicesFor(manifest, view.caseId);
    const panes = comparison(manifest, view);
    const latest = panes.map(({ frame }) => frame ?? noCapture) as [string, string];
    resolved = pinned ?? latest;
    for (const field of fields) {
      const choices: Choice[] =
        field === 'axis'
          ? Object.entries(axes)
          : field === 'zoom'
            ? (['fit', '100', '150', '200'] as const).map((value): Choice => [value, zooms[value]])
            : options[field];
      // Keep selectors usable when paging onto a missing counterpart.
      const values: Choice[] =
        field === 'theme'
          ? Object.entries(themeNames).filter(
              ([id]) =>
                id !== 'unknown' || choices.some(([key]) => key === id) || view.theme === id,
            )
          : [...choices];
      if (!values.some(([id]) => id === view[field]))
        values.push([view[field], view[field] || 'Unavailable']);
      setOptions(filter(field), values, view[field]);
    }
    element<HTMLElement>('app-field').hidden = view.axis === 'app';
    element<HTMLElement>('theme-field').hidden = view.axis === 'theme';
    element<HTMLElement>('mode-field').hidden = options.mode.length < 2 && view.mode === 'unknown';
    element<HTMLElement>('layout-field').hidden =
      options.layout.length < 2 && view.layout === 'default';

    setOptions(
      casePicker,
      manifest.cases.map(({ id, group, title }) => [id, `${group} / ${title}`]),
      view.caseId,
    );
    if (!record || index < 0) {
      element('case-title').textContent = record?.title ?? 'Case unavailable';
      element('group').textContent = record?.group ?? '';
      setOptions(pagePicker, record?.pages.map(({ id, title }) => [id, title]) ?? [], view.pageId);
      element('page-position').textContent = '';
      previous.disabled = next.disabled = true;
      feedback.textContent = 'This case or page is unavailable in the current manifest.';
      paneList.replaceChildren();
      return;
    }
    element('case-title').textContent = record.title;
    element('group').textContent = record.group;
    setOptions(
      pagePicker,
      record.pages.map(({ id, title }) => [id, title]),
      view.pageId,
    );
    previous.disabled = index <= 0;
    next.disabled = index >= record.pages.length - 1;
    element('page-position').textContent = `${index + 1} / ${record.pages.length}`;

    const historical = resolved.some((id, side) => id !== latest[side]);
    current.hidden = !historical;
    feedback.textContent = historical ? 'This link opens a saved pair.' : '';
    paneList.replaceChildren(
      ...panes.map((pane, side) => paneElement(manifest, record, view, pane, resolved[side])),
    );
    const hash = exactHash(view, resolved);
    if (location.hash !== hash) {
      if (historyAction === 'push') history.pushState(null, '', hash);
      else history.replaceState(null, '', hash);
    }
  }

  function update(patch: Partial<View>, preservePair = false) {
    state = { view: { ...state.view, ...patch }, pinned: preservePair ? resolved : undefined };
    render('push');
  }

  function shiftPage(offset: number) {
    const pages = manifest.cases.find(({ id }) => id === state.view.caseId)?.pages ?? [];
    const page = pages[pages.findIndex(({ id }) => id === state.view.pageId) + offset];
    if (page) update({ pageId: page.id });
    if (document.activeElement === document.body) {
      (offset > 0 ? previous : next).focus();
    }
  }

  previous.addEventListener('click', () => shiftPage(-1));
  next.addEventListener('click', () => shiftPage(1));
  pagePicker.addEventListener('change', () => update({ pageId: pagePicker.value }));
  casePicker.addEventListener('change', () => {
    const defaults = restore(manifest, 'case=' + encodeURIComponent(casePicker.value));
    state = { view: { ...defaults.view, zoom: state.view.zoom } };
    render('push');
  });
  for (const field of fields) {
    filter(field).addEventListener('change', (event) => {
      update({ [field]: (event.currentTarget as HTMLSelectElement).value }, field === 'zoom');
    });
  }
  current.addEventListener('click', () => {
    update({});
    pagePicker.focus();
  });
  element('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      feedback.textContent = 'Exact link copied.';
    } catch {
      feedback.textContent = 'Copy the exact link from the address bar.';
    }
  });
  window.addEventListener('hashchange', () => {
    state = restore(manifest, location.hash);
    render('replace');
  });
  element<HTMLElement>('legacy').hidden = !manifest.legacy;
  diagnostics(manifest);
  if (!Object.keys(manifest.after).length) {
    element('message').textContent =
      'No captures are available yet. Run make ss to capture the offline fixtures.';
    if (!element<HTMLElement>('diagnostics').hidden)
      element('message').after(element('diagnostics'));
    return;
  }
  element<HTMLElement>('message').hidden = true;
  element<HTMLElement>('review').hidden = false;
  render('replace');
}

try {
  await start();
} catch (error) {
  element('message').textContent = error instanceof Error ? error.message : String(error);
}
