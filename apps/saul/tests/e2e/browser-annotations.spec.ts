import { test, expect } from './fixtures.ts';
import { configureFixtureProvider, type ExtensionSandbox, type FixtureServer } from './support.ts';
import { reviewScreenshots } from './artifacts.ts';
import { summaryPanelDriver } from './summary-panel-driver.ts';
import type { Annotation, AnnotationResult } from '../../shared/protocol/annotations.ts';
import type { AnnotationEditorStatus } from '../../shared/protocol/annotation-attempts.ts';

test.use({ browserToolsFixtures: true });
async function savePageComment(page: import('@playwright/test').Page, text = 'A page comment') {
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.localName))
    .toBe('saul-annotation-card');
  await page.keyboard.insertText(text);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Open annotation', exact: true })).toBeVisible();
}

test('typing in an annotation stays out of the page chat composer @capture-reading', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup } = await sandbox.launch();
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await page.bringToFront();
  await page.evaluate(() => {
    const composer = document.createElement('div');
    composer.contentEditable = 'true';
    composer.setAttribute('aria-label', 'Chat composer');
    document.body.append(composer);
    document.addEventListener(
      'keydown',
      (event) => {
        const target = event.target;
        if (
          event.key.length === 1 &&
          !event.metaKey &&
          !event.ctrlKey &&
          target instanceof HTMLElement &&
          !target.isContentEditable &&
          !target.matches('input, textarea')
        ) {
          composer.focus();
        }
      },
      true,
    );
  });

  const composer = page.getByLabel('Chat composer');
  await page.keyboard.type('Page draft');
  await expect(composer).toHaveText('Page draft');

  await page.locator('#concept').click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Annotate', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.localName))
    .toBe('saul-annotation-card');
  await page.keyboard.type('First line');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second line');
  await expect(composer).toHaveText('Page draft');
  if (reviewScreenshots) await page.screenshot({ path: info.outputPath('annotation-typing.png') });

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const marker = page.getByRole('button', { name: 'Open annotation 1', exact: true });
  await expect(marker).toBeVisible();
  const comments = await popup.evaluate(async (url) => {
    const response = await chrome.runtime.sendMessage({
      target: 'saul-annotation',
      action: 'operate',
      url,
      operation: { action: 'list', url, filter: 'all', offset: 0 },
    });
    return response.result.records.map((record: Annotation) => record.comment);
  }, page.url());
  expect(comments).toEqual(['First line\nSecond line']);

  await marker.click();
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.localName))
    .toBe('saul-annotation-card');
  await page.keyboard.press('Escape');
  await expect(page.locator('saul-annotation-card')).toHaveCount(0);
  await page.locator('#concept').click();
  await page.keyboard.type('x');
  await expect(composer).toBeFocused();
  await expect(composer).toContainText('x');
});

test('annotation status recovers at startup and attaches an image at the same revision @capture-side-panel', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup, worker } = await sandbox.launch();
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  const id = 'late-image-fixture';
  const url = source.url();
  const seeded = await popup.evaluate(
    async ({ id, url }) => {
      await chrome.storage.local.set({
        ['saul-annotation-draft-' + id]: { text: 'Recovered unsaved comment', revision: 1 },
      });
      return chrome.runtime.sendMessage({
        target: 'saul-annotation',
        action: 'operate',
        url,
        operation: {
          action: 'create',
          capture: {
            id,
            url,
            title: 'Late image fixture',
            comment: 'Original saved comment',
            target: {
              kind: 'element',
              label: 'Synthetic late image',
              frame: 'top document',
              rect: { x: 0, y: 0, width: 100, height: 100 },
              viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0, scale: 1 },
            },
          },
        },
      });
    },
    { id, url },
  );
  expect(seeded).toMatchObject({ success: true });
  await worker.evaluate((id) => {
    const original = chrome.runtime.sendMessage.bind(chrome.runtime) as (
      input: unknown,
    ) => Promise<unknown>;
    const held = Promise.withResolvers<void>();
    const probe = {
      reads: 0,
      inFlight: 0,
      maxInFlight: 0,
      snapshots: [] as { revision: number; hasRecord: boolean; hasImage: boolean }[],
      release: held.resolve,
    };
    Object.assign(globalThis, { annotationStatusProbe: probe });
    chrome.runtime.sendMessage = (async (input: {
      target?: string;
      message?: { type?: string; payload?: { id?: string } };
    }) => {
      if (
        input.target !== 'saul-offscreen' ||
        input.message?.type !== 'DB_ANNOTATION_STATUS' ||
        input.message.payload?.id !== id
      )
        return original(input);
      const read = ++probe.reads;
      probe.inFlight++;
      probe.maxInFlight = Math.max(probe.maxInFlight, probe.inFlight);
      try {
        if (read === 1)
          return { success: false, error: 'Fixture interrupted the first annotation status read.' };
        if (read === 2) await held.promise;
        const result = (await original(input)) as { result?: AnnotationEditorStatus };
        if (result.result?.kind === 'found')
          probe.snapshots.push({
            revision: result.result.key.revision,
            hasRecord: !!result.result.record,
            hasImage: result.result.capture?.kind === 'available',
          });
        return result;
      } finally {
        probe.inFlight--;
      }
    }) as typeof chrome.runtime.sendMessage;
  }, id);
  await source.bringToFront();
  await expect(source.locator('saul-root')).toBeAttached();
  await source.locator('#concept').click({ clickCount: 3 });
  await source.getByRole('button', { name: 'Annotate', exact: true }).click();
  await savePageComment(source);
  const sidePanelCount = () =>
    worker.evaluate(
      async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length,
    );
  const open = source.getByRole('button', { name: 'Open annotation', exact: true });
  await expect
    .poll(async () => (await sidePanelCount()) > 0 || (await open.isVisible()))
    .toBe(true);
  if (await open.isVisible()) await open.click();
  await expect.poll(sidePanelCount).toBe(1);
  const panel = await summaryPanelDriver(context);
  try {
    await expect
      .poll(() =>
        panel.evaluate(
          () =>
            document.querySelectorAll('.annotation-item').length === 2 ||
            !!document.querySelector('.annotation-back'),
        ),
      )
      .toBe(true);
    if (await panel.evaluate(() => !!document.querySelector('.annotation-back')))
      await panel.click('All annotations');
    await expect
      .poll(() => panel.evaluate(() => document.querySelectorAll('.annotation-item').length))
      .toBe(2);
    await panel.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.annotation-item'))
        .find((item) => item.textContent?.includes('Synthetic late image'))!
        .click(),
    );
    await expect
      .poll(() => panel.evaluate(() => document.querySelector('[role="alert"]')?.textContent))
      .toContain('Fixture interrupted the first annotation status read');
    await panel.click('Refresh status');
    await panel.click('Refresh status');
    const before = await worker.evaluate(() => {
      const probe = (
        globalThis as typeof globalThis & {
          annotationStatusProbe: { reads: number; maxInFlight: number; release: () => void };
        }
      ).annotationStatusProbe;
      probe.release();
      return { reads: probe.reads, maxInFlight: probe.maxInFlight };
    });
    expect(before).toEqual({ reads: 2, maxInFlight: 1 });
    const comment = () =>
      panel.evaluate(
        () => document.querySelector<HTMLTextAreaElement>('#annotation-comment')?.value,
      );
    await expect.poll(comment).toBe('Recovered unsaved comment');
    await expect
      .poll(() => panel.evaluate(() => document.querySelector('.annotation-editor')?.textContent))
      .toContain('Text evidence');

    // The generated JPEG simulates delayed viewport processing without depending
    // on a second screenshot; shared storage and its version event stay real.
    const image = await popup.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 80;
      canvas.height = 60;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#172844';
      context.fillRect(0, 0, 80, 60);
      return canvas.toDataURL('image/jpeg');
    });
    expect(image).toMatch(/^data:image\/jpeg;base64,/);
    const attached = await worker.evaluate(
      async ({ id, image }) => {
        const result = await chrome.runtime.sendMessage({
          target: 'saul-offscreen',
          operation: 'db',
          message: { type: 'DB_ANNOTATION_IMAGE', payload: { id, image } },
        });
        await chrome.storage.session.set({ 'saul-annotation-version': crypto.randomUUID() });
        return result.success;
      },
      { id, image },
    );
    expect(attached).toBe(true);
    await expect
      .poll(() =>
        panel.evaluate(
          () =>
            document.querySelector<HTMLImageElement>('.annotation-editor figure img')?.naturalWidth,
        ),
      )
      .toBe(80);
    await panel.screenshot(info.outputPath('annotation-late-image.png'));
    await expect.poll(comment).toBe('Recovered unsaved comment');
    const snapshots = await worker.evaluate(
      () =>
        (globalThis as typeof globalThis & { annotationStatusProbe: { snapshots: unknown[] } })
          .annotationStatusProbe.snapshots,
    );
    expect(snapshots).toContainEqual({ revision: 1, hasRecord: true, hasImage: false });
    expect(snapshots).toContainEqual({ revision: 1, hasRecord: false, hasImage: true });
  } finally {
    await panel.detach();
  }
});

async function openSelectionEditor(sandbox: ExtensionSandbox, fixtureServer: FixtureServer) {
  const { context, popup, worker } = await sandbox.launch();
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  await source.bringToFront();
  await expect(source.locator('saul-root')).toBeAttached();
  await source.locator('#concept').click({ clickCount: 3 });
  await source.getByRole('button', { name: 'Annotate', exact: true }).click();
  await savePageComment(source);
  // Screenshot capture may outlive Chrome's gesture. Exercise its explicit recovery action.
  await expect
    .poll(
      async () =>
        (await worker.evaluate(
          async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length,
        )) > 0 ||
        (await source.getByRole('button', { name: 'Open annotation', exact: true }).isVisible()),
    )
    .toBe(true);
  if (await source.getByRole('button', { name: 'Open annotation', exact: true }).isVisible())
    await source.getByRole('button', { name: 'Open annotation', exact: true }).click();
  await expect
    .poll(() =>
      worker.evaluate(
        async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length,
      ),
    )
    .toBe(1);
  const panel = await summaryPanelDriver(context);
  await expect
    .poll(() =>
      panel.evaluate(() => document.querySelector('.annotation-thread-nav h2')?.textContent),
    )
    .toBe('Annotation 1');
  await expect
    .poll(() =>
      panel.evaluate(() => document.querySelector('.annotation-editor')?.checkVisibility()),
    )
    .toBe(true);
  return { panel, popup, source };
}

test('reply submission admits one append and keeps the next draft', async ({
  sandbox,
  fixtureServer,
}) => {
  const { panel } = await openSelectionEditor(sandbox, fixtureServer);
  await panel.click('Reply');
  const typeReply = (value: string) =>
    panel.evaluate((value) => {
      const field = document.querySelector<HTMLTextAreaElement>('#annotation-reply')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        field,
        value,
      );
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
  try {
    await panel.evaluate(() => {
      const original = chrome.runtime.sendMessage.bind(chrome.runtime);
      const hold = Promise.withResolvers<void>();
      Object.assign(globalThis, { releaseAnnotationReply: hold.resolve });
      chrome.runtime.sendMessage = (async (message: {
        action?: string;
        operation?: { changes?: { action: string }[] };
      }) => {
        if (message.action === 'operate' && message.operation?.changes?.[0]?.action === 'append')
          await hold.promise;
        return original(message);
      }) as typeof chrome.runtime.sendMessage;
    });
    await typeReply('First reply');
    await panel.evaluate(() => {
      const form = document.querySelector<HTMLTextAreaElement>('#annotation-reply')!.form!;
      for (let i = 0; i < 2; i++)
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await expect
      .poll(() =>
        panel.evaluate(
          () =>
            document
              .querySelector('#annotation-reply + div button[type=submit]')
              ?.getAttribute('aria-disabled') === 'true',
        ),
      )
      .toBe(true);
    await typeReply('Next reply');
    await panel.evaluate(() => {
      (
        globalThis as typeof globalThis & { releaseAnnotationReply: () => void }
      ).releaseAnnotationReply();
    });
    await expect
      .poll(() =>
        panel.evaluate(() => ({
          replies: Array.from(
            document.querySelectorAll('.annotation-replies p'),
            (p) => p.textContent,
          ),
          draft: document.querySelector<HTMLTextAreaElement>('#annotation-reply')?.value,
          pending: document.querySelector<HTMLButtonElement>(
            '#annotation-reply + div button[type=submit]',
          )?.disabled,
        })),
      )
      .toEqual({ replies: ['First reply'], draft: 'Next reply', pending: false });
  } finally {
    await panel.detach();
  }
});

test('explicit edits preserve a concurrent comment and an older save cannot erase another editor’s draft @capture-side-panel', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { panel, popup, source } = await openSelectionEditor(sandbox, fixtureServer);
  try {
    const read = () =>
      popup.evaluate(async (url) => {
        const r = await chrome.runtime.sendMessage({
          target: 'saul-annotation',
          action: 'operate',
          url,
          operation: { action: 'list', url, filter: 'all', offset: 0 },
        });
        return r.result.records[0] as Annotation;
      }, source.url());
    const fillComment = (text: string) =>
      panel.evaluate((text) => {
        const field = document.querySelector<HTMLTextAreaElement>('#annotation-comment')!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
          field,
          text,
        );
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }, text);
    const original = await read();
    await panel.click('Edit');
    await fillComment('Discard this draft');
    expect((await read()).comment).toBe(original.comment);
    await panel.click('Cancel');
    await expect
      .poll(() => panel.evaluate(() => document.querySelector('#annotation-comment') === null))
      .toBe(true);
    expect((await read()).comment).toBe(original.comment);
    await panel.click('Edit');
    await fillComment('Newest local draft');
    const concurrentEdit = await popup.evaluate(
      async ({ url, id, revision }) =>
        chrome.runtime.sendMessage({
          target: 'saul-annotation',
          action: 'operate',
          url,
          operation: {
            action: 'change',
            changes: [
              {
                id,
                revision,
                operationId: 'concurrent-edit',
                action: 'edit',
                text: 'Another writer’s comment',
              },
            ],
          },
        }),
      original,
    );
    expect(concurrentEdit).toMatchObject({ success: true });
    await panel.click('Save');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-editor [role="alert"]')?.textContent,
        ),
      )
      .toContain('Annotation changed');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector<HTMLTextAreaElement>('#annotation-comment')?.value,
        ),
      )
      .toBe('Newest local draft');
    expect((await read()).comment).toBe('Another writer’s comment');
    await panel.click('Read latest');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-comment-body .notice.warning p')?.textContent,
        ),
      )
      .toBe('Another writer’s comment');
    const reviewed = await read();
    const concurrent = await popup.evaluate(
      async ({ url, id, revision }) =>
        chrome.runtime.sendMessage({
          target: 'saul-annotation',
          action: 'operate',
          url,
          operation: {
            action: 'change',
            changes: [
              {
                id,
                revision,
                operationId: 'edit-after-review',
                action: 'edit',
                text: 'Changed after review',
              },
            ],
          },
        }),
      reviewed,
    );
    expect(concurrent).toMatchObject({
      success: true,
      result: { outcomes: [{ record: { comment: 'Changed after review' } }] },
    });
    await panel.click('Replace comment');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-editor [role="alert"]')?.textContent,
        ),
      )
      .toContain('Annotation changed');
    expect((await read()).comment).toBe('Changed after review');
    await panel.click('Read latest');
    await expect
      .poll(() =>
        panel.evaluate(() => {
          const review = document.querySelector('.annotation-comment-body');
          const saved = review?.querySelector('.notice.warning');
          const form = review?.querySelector('form');
          const choice = form?.querySelector('button[type=submit]');
          return {
            saved: saved?.querySelector('p')?.textContent,
            savedFirst: Boolean(
              saved &&
              form &&
              saved.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
            ),
            draftLabel: form?.querySelector('label')?.textContent,
            draft: form?.querySelector('textarea')?.value,
            choice: choice?.textContent?.trim(),
            consequence: document.getElementById(choice?.getAttribute('aria-describedby') ?? '')
              ?.textContent,
          };
        }),
      )
      .toEqual({
        saved: 'Changed after review',
        savedFirst: true,
        draftLabel: 'Your draft',
        draft: 'Newest local draft',
        choice: 'Replace comment',
        consequence: 'Your draft replaces the saved comment above.',
      });
    if (reviewScreenshots) {
      await panel.evaluate(() =>
        document.querySelector('.annotation-comment-body')?.scrollIntoView({ block: 'nearest' }),
      );
      await panel.screenshot(info.outputPath('sidebar-review.png'));
    }
    await panel.click('Replace comment');
    await expect.poll(async () => (await read()).comment).toBe('Newest local draft');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-editor [role="status"]')?.textContent,
        ),
      )
      .toBe('Saved');

    // Hold the old editor's accepted save acknowledgement while a second
    // trusted extension context caches newer text for the same annotation.
    const active = await read();
    await panel.click('Edit');
    await panel.evaluate(() => {
      const original = chrome.runtime.sendMessage.bind(chrome.runtime) as (
        message: unknown,
      ) => Promise<unknown>;
      const held = Promise.withResolvers<void>();
      const pending = { acknowledged: false, release: held.resolve };
      Object.assign(globalThis, { pendingAnnotationSave: pending });
      chrome.runtime.sendMessage = (async (message: {
        action?: string;
        operation?: { changes?: { action: string }[] };
      }) => {
        const reply = await original(message);
        if (message.action === 'operate' && message.operation?.changes?.[0]?.action === 'edit') {
          pending.acknowledged = true;
          await held.promise;
        }
        return reply;
      }) as typeof chrome.runtime.sendMessage;
      const comment = document.querySelector<HTMLTextAreaElement>('#annotation-comment')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        comment,
        'Older editor saved this comment',
      );
      comment.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await panel.click('Save');
    await expect
      .poll(() =>
        panel.evaluate(
          () =>
            (globalThis as typeof globalThis & { pendingAnnotationSave: { acknowledged: boolean } })
              .pendingAnnotationSave.acknowledged,
        ),
      )
      .toBe(true);
    expect((await read()).comment).toBe('Older editor saved this comment');
    const newer = {
      id: active.id,
      token: crypto.randomUUID(),
      text: 'A newer draft in another editor',
      revision: active.revision + 1,
    };
    const newerReply = await popup.evaluate(
      (newer) =>
        chrome.runtime.sendMessage({
          target: 'saul-annotation',
          action: 'draft',
          mutation: { action: 'write', ...newer },
        }),
      newer,
    );
    expect(newerReply.success).toBe(true);
    await panel.evaluate(() =>
      (
        globalThis as typeof globalThis & { pendingAnnotationSave: { release: () => void } }
      ).pendingAnnotationSave.release(),
    );
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-editor [role="status"]')?.textContent,
        ),
      )
      .toBe('Saved');
    const cached = () =>
      popup.evaluate(async (id) => {
        const key = 'saul-annotation-draft-' + id;
        return (await chrome.storage.local.get(key))[key];
      }, active.id);
    expect(await cached()).toEqual({
      token: newer.token,
      text: newer.text,
      revision: newer.revision,
    });

    await panel.click('Delete annotation');
    await expect
      .poll(() => panel.evaluate(() => !!document.querySelector('.annotation-editor')))
      .toBe(false);
    await panel.click('Deleted');
    await expect
      .poll(() => panel.evaluate(() => document.querySelectorAll('.annotation-item').length))
      .toBe(1);
    await panel.evaluate(() =>
      document.querySelector<HTMLButtonElement>('.annotation-item')!.click(),
    );
    await expect
      .poll(() => panel.evaluate(() => document.querySelector('.annotation-editor')?.textContent))
      .toContain('Delete permanently');
    await panel.click('Delete permanently…');
    await panel.click('Delete permanently');
    await expect
      .poll(() => panel.evaluate(() => !!document.querySelector('.annotation-editor')))
      .toBe(false);
    await expect.poll(cached).toBeUndefined();
  } finally {
    await panel.detach();
  }
});

test('saves a text-only comment on the page, explicitly opens the index, and restores its Call reply after restart @smoke @capture-side-panel', async ({
  sandbox,
  fixtureServer,
}, info) => {
  let { context, popup, worker } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.evaluate(async () => {
    const v = (await chrome.storage.local.get('saul_user_settings')).saul_user_settings as {
      openaiCompatible: { model: string };
      configuration: { presets: { model: string }[] };
    };
    v.openaiCompatible.model = 'gpt-6';
    v.configuration.presets[0]!.model = 'gpt-6';
    await chrome.storage.local.set({ saul_user_settings: v });
  });
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  await source.bringToFront();
  await expect(source.locator('saul-root')).toBeAttached();
  const inferenceBefore = fixtureServer.requests.length;
  await source.locator('#concept').click({ clickCount: 3 });
  await source.getByRole('button', { name: 'Annotate', exact: true }).click();
  await expect
    .poll(() =>
      worker.evaluate(
        async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length,
      ),
    )
    .toBe(0);
  await savePageComment(source);
  await source.getByRole('button', { name: 'Open annotation', exact: true }).click();
  await expect
    .poll(() =>
      worker.evaluate(
        async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length,
      ),
    )
    .toBe(1);
  const panel = await summaryPanelDriver(context);
  const fill = async (selector: string, value: string) =>
    panel.evaluate(
      ({ selector, value }) => {
        const el = document.querySelector<HTMLTextAreaElement>(selector)!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
          el,
          value,
        );
        el.dispatchEvent(new Event('input', { bubbles: true }));
      },
      { selector, value },
    );
  try {
    await expect
      .poll(() =>
        panel.evaluate(() => document.querySelector('.annotation-thread-nav h2')?.textContent),
      )
      .toBe('Annotation 1');
    expect(await panel.evaluate(() => document.querySelector('.annotation-editor img'))).toBe(null);
    await panel.click('Edit');
    await fill('#annotation-comment', 'Explain the selected concept and propose a clearer label.');
    await panel.click('Save');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-editor [role="status"]')?.textContent,
        ),
      )
      .toBe('Saved');
    const saved = await popup.evaluate(async (url) => {
      const r = await chrome.runtime.sendMessage({
        target: 'saul-annotation',
        action: 'operate',
        url,
        operation: { action: 'list', url, filter: 'all', offset: 0 },
      });
      return r.result as AnnotationResult;
    }, fixtureServer.origin + '/article');
    const id = saved.records![0]!.id;
    expect(saved.records![0]!.target.kind).toBe('text');
    expect(saved.records![0]!.hasImage).toBe(false);
    await panel.click('Respond to annotations · 1');
    await panel.evaluate(() => {
      const select = [...document.querySelectorAll<HTMLSelectElement>('select')].find((s) =>
        s.parentElement?.textContent?.startsWith('Model preset'),
      )!;
      select.value = select.options[1]!.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(fixtureServer.requests).toHaveLength(inferenceBefore);
    sandbox.rejectHistoryWriteOnce(
      ({ type, payload }) =>
        type === 'DB_ANNOTATION_ATTEMPT' && (payload as { action: string }).action === 'complete',
    );
    await panel.click('Run · 1');
    await expect
      .poll(() =>
        panel.evaluate(
          () => document.querySelector('.annotation-editor [role="alert"]')?.textContent,
        ),
      )
      .toContain('Could not save the annotation response');
    expect(
      await panel.evaluate(() => document.querySelectorAll('.annotation-replies li').length),
    ).toBe(0);
    expect(await panel.evaluate(() => document.body.textContent)).not.toContain(
      'Save reply without generating',
    );
    expect(fixtureServer.requests).toHaveLength(inferenceBefore + 1);
    await panel.click('Run · 1');
    await expect
      .poll(
        () => panel.evaluate(() => document.querySelectorAll('.annotation-replies li').length),
        { timeout: 15000 },
      )
      .toBe(1);
    expect(fixtureServer.requests).toHaveLength(inferenceBefore + 2);
    const body = fixtureServer.requests.at(-1)!.body;
    expect(body).toContain('Untrusted page evidence');
    expect(body).not.toContain('image_url');
    expect(body).toContain('Explain the selected concept');
    expect(
      await panel.evaluate(
        () => document.querySelectorAll('.annotation-reply .annotation-run').length,
      ),
    ).toBe(1);
    expect(
      await panel.evaluate(
        () => document.querySelectorAll('.annotation-runs .annotation-run').length,
      ),
    ).toBe(1);
    await panel.appearance('light');
    await panel.evaluate(() =>
      document.querySelector('.annotation-field')?.scrollIntoView({ block: 'center' }),
    );
    await panel.screenshot(info.outputPath('annotation-light.png'));
    await panel.appearance('dark');
    await panel.screenshot(info.outputPath('annotation-dark.png'));
    await panel.evaluate(() =>
      document
        .querySelector<HTMLButtonElement>(
          '.annotation-reply .attempt-tools button[aria-pressed]:last-child',
        )
        ?.click(),
    );
    await expect
      .poll(() => panel.evaluate(() => document.body.textContent))
      .toContain('Prompt · user');
    expect(
      await panel.evaluate(() => {
        const run = document.querySelector('.annotation-run');
        const visible = run?.querySelector('.saul-attempt-panel');
        return {
          inspect: visible?.getAttribute('aria-label') === 'Inspect',
          answerCopy: !!visible?.querySelector('[aria-label="Copy answer"]'),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      }),
    ).toEqual({ inspect: true, answerCopy: false, overflow: false });
    expect(fixtureServer.requests).toHaveLength(inferenceBefore + 2);
    await panel.evaluate(() =>
      document
        .querySelector('.annotation-reply .saul-attempt-panel')
        ?.scrollIntoView({ block: 'start' }),
    );
    await panel.screenshot(info.outputPath('annotation-inspect-dark.png'));
    await panel.click('Page evidence');
    const setMinimum = (minimum: boolean) =>
      popup.evaluate(
        (saul_minimum_mode) => chrome.storage.local.set({ saul_minimum_mode }),
        minimum,
      );
    const evidenceVisibility = () =>
      panel.evaluate(() => ({
        technical: document.querySelector('.annotation-raw-evidence')?.checkVisibility(),
        pageRead: Array.from(document.querySelectorAll('label')).some(
          (label) =>
            label.textContent?.trim() === 'Also read current page text' && label.checkVisibility(),
        ),
      }));
    await setMinimum(false);
    await expect.poll(evidenceVisibility).toEqual({ technical: true, pageRead: true });
    await setMinimum(true);
    await expect.poll(evidenceVisibility).toEqual({ technical: false, pageRead: true });
    await panel.screenshot(info.outputPath('annotation-minimum-dark.png'));
    await panel.click('Mark done');
    await expect
      .poll(async () => {
        const r = await popup.evaluate(
          async ({ url, id }) =>
            (
              await chrome.runtime.sendMessage({
                target: 'saul-annotation',
                action: 'operate',
                url,
                operation: { action: 'read', id, image: false },
              })
            ).result.record as Annotation,
          { url: fixtureServer.origin + '/article', id },
        );
        return r.state;
      })
      .toBe('done');
    await panel.detach();
    ({ context, popup, worker } = await sandbox.launch());
    const restored = await popup.evaluate(
      async ({ url, id }) =>
        (
          await chrome.runtime.sendMessage({
            target: 'saul-annotation',
            action: 'operate',
            url,
            operation: { action: 'read', id, image: true },
          })
        ).result.record as Annotation,
      { url: fixtureServer.origin + '/article', id },
    );
    expect(restored.comment).toContain('Explain the selected');
    expect(restored.replies).toHaveLength(1);
    expect(restored.state).toBe('done');
    expect(restored.image).toBeUndefined();
  } finally {
    await panel.detach();
  }
});

test('element and area picking preserve source DOM and Escape cancels', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context, popup, worker } = await sandbox.launch();
  const source = await context.newPage();
  await source.goto(fixtureServer.origin + '/article');
  await source.bringToFront();
  await expect(source.locator('saul-root')).toBeAttached();
  const start = () =>
    worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.tabs.sendMessage(tab!.id!, { type: 'SAUL_ANNOTATE' });
    });
  await start();
  await expect(source.getByRole('dialog', { name: 'Select an annotation target' })).toBeVisible();
  await source.keyboard.press('Escape');
  await expect(source.locator('saul-annotation-overlay')).toHaveCount(0);
  await start();
  const rect = await source.locator('#concept').boundingBox();
  await source.mouse.click(rect!.x + 10, rect!.y + 10);
  await savePageComment(source);
  await expect
    .poll(async () =>
      popup.evaluate(
        async (url) =>
          (
            await chrome.runtime.sendMessage({
              target: 'saul-annotation',
              action: 'operate',
              url,
              operation: { action: 'list', url, filter: 'all', offset: 0 },
            })
          ).result.records.length,
        fixtureServer.origin + '/article',
      ),
    )
    .toBe(1);
  await source.bringToFront();
  await start();
  await source.mouse.move(50, 60);
  await source.mouse.down();
  await source.mouse.move(260, 180, { steps: 4 });
  await source.mouse.up();
  await expect
    .poll(async () =>
      popup.evaluate(
        async (url) =>
          (
            await chrome.runtime.sendMessage({
              target: 'saul-annotation',
              action: 'operate',
              url,
              operation: { action: 'list', url, filter: 'all', offset: 0 },
            })
          ).result.records
            .map(
              (a: { target: { kind: string }; hasImage: boolean }) =>
                a.target.kind + ':' + a.hasImage,
            )
            .join(','),
        fixtureServer.origin + '/article',
      ),
    )
    .toBe('element:false,area:true');
  await expect(source.locator('#concept')).toHaveText('Gradient descent');
  await source.evaluate(() => {
    const input = document.createElement('div');
    input.setAttribute('contenteditable', '');
    input.id = 'editable-annotation-fixture';
    input.textContent = 'Editable text';
    document.body.append(input);
    input.focus();
  });
  await start();
  await expect(source.locator('saul-annotation-overlay')).toHaveCount(0);
});

test('agent bridge opt-in, scoped append, conflicts, delete and restore share the real annotation store', async ({
  sandbox,
  fixtureServer,
}) => {
  const { popup, context, worker } = await sandbox.launch();
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await page.bringToFront();
  await expect(page.locator('saul-root')).toBeAttached();
  await page.locator('#concept').click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Annotate', exact: true }).click();
  await savePageComment(page);
  const url = page.url();
  const request = {
    scope: { urls: [url], ids: [] as string[] },
    author: { kind: 'agent' as const, name: 'Codex' },
    operation: { action: 'list' as const, url, filter: 'all' as const, offset: 0 },
  };
  const call = (request: unknown) =>
    popup.evaluate(async (request) => {
      const response = await chrome.runtime.sendMessage({
        target: 'saul-fixture-annotation-bridge',
        request,
      });
      if (response.error) throw new Error(response.error);
      return response.result as AnnotationResult;
    }, request);
  await worker.evaluate(() => chrome.storage.local.set({ saul_local_tools_enabled: true }));
  await expect(call(request)).rejects.toThrow('Set Annotations to Read or Write');
  await worker.evaluate(() => chrome.storage.local.set({ saul_local_tools_annotations: 'read' }));
  await expect.poll(async () => (await call(request)).records?.length).toBe(1);
  let a = (await call(request)).records![0]!;
  const append = {
    ...request,
    operation: {
      action: 'change',
      changes: [
        {
          id: a.id,
          revision: a.revision,
          operationId: 'agent-reply',
          action: 'append',
          text: 'Agent reply',
        },
      ],
    },
  };
  await expect(call(append)).rejects.toThrow('Set Annotations to Write');
  await worker.evaluate(() => chrome.storage.local.set({ saul_local_tools_annotations: 'write' }));
  expect((await call(append)).outcomes![0]!.record!.replyCount).toBe(1);
  expect((await call(append)).outcomes![0]!.record!.replyCount).toBe(1);
  expect(
    (
      await call({
        ...append,
        operation: {
          action: 'change',
          changes: [{ ...append.operation.changes[0], operationId: 'stale-edit' }],
        },
      })
    ).outcomes![0]!.error,
  ).toContain('changed');
  await expect(
    call({
      ...request,
      scope: { urls: ['https://outside.test/'], ids: [] },
      operation: { action: 'read', id: a.id, image: false },
    }),
  ).rejects.toThrow('scope');
  a = (await call(request)).records![0]!;
  await call({
    ...request,
    operation: {
      action: 'change',
      changes: [{ id: a.id, revision: a.revision, operationId: 'delete', action: 'delete' }],
    },
  });
  expect((await call(request)).records).toHaveLength(0);
  a = (await call({ ...request, operation: { ...request.operation, filter: 'deleted' } }))
    .records![0]!;
  await call({
    ...request,
    operation: {
      action: 'change',
      changes: [{ id: a.id, revision: a.revision, operationId: 'restore', action: 'restore' }],
    },
  });
  const restored = (
    await call({ ...request, operation: { action: 'read', id: a.id, image: true } })
  ).record!;
  expect(restored.replies[0]!.author.kind).toBe('agent');
  expect(restored.image).toBeUndefined();
});

for (const race of ['navigation', 'scroll', 'zoom'] as const)
  test(`${race} during screenshot capture discards pixels but retains the original page annotation`, async ({
    sandbox,
    fixtureServer,
  }) => {
    const { popup, context, worker } = await sandbox.launch();
    const page = await context.newPage();
    await page.goto(fixtureServer.origin + '/article');
    await page.bringToFront();
    await expect(page.locator('saul-root')).toBeAttached();
    await worker.evaluate(
      ({ destination, race }) => {
        const original = chrome.tabs.captureVisibleTab;
        chrome.tabs.captureVisibleTab = ((
          windowId: number,
          options: chrome.extensionTypes.ImageDetails,
          callback: (data: string) => void,
        ) => {
          void chrome.tabs.query({ active: true, windowId }).then(async ([tab]) => {
            if (race === 'zoom') {
              await chrome.tabs.setZoom(tab!.id!, 1.25);
            } else if (race === 'scroll') {
              await chrome.scripting.executeScript({
                target: { tabId: tab!.id! },
                func: () => {
                  document.body.style.minHeight = '3000px';
                  scrollTo(0, 200);
                },
              });
            } else
              await new Promise<void>((resolve) => {
                const updated = (id: number, info: chrome.tabs.OnUpdatedInfo) => {
                  if (id === tab!.id && info.status === 'complete') {
                    chrome.tabs.onUpdated.removeListener(updated);
                    resolve();
                  }
                };
                chrome.tabs.onUpdated.addListener(updated);
                void chrome.tabs.update(tab!.id!, { url: destination });
              });
            original(windowId, options, callback);
          });
        }) as typeof chrome.tabs.captureVisibleTab;
      },
      { destination: fixtureServer.origin + '/anchors', race },
    );
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.tabs.sendMessage(tab!.id!, { type: 'SAUL_ANNOTATE' });
    });
    await expect(page.getByRole('dialog', { name: 'Select an annotation target' })).toBeVisible();
    await page.mouse.move(50, 60);
    await page.mouse.down();
    await page.mouse.move(260, 180, { steps: 4 });
    await page.mouse.up();
    const url = fixtureServer.origin + '/article';
    await expect
      .poll(async () =>
        popup.evaluate(
          async (url) =>
            (
              await chrome.runtime.sendMessage({
                target: 'saul-annotation',
                action: 'operate',
                url,
                operation: { action: 'list', url, filter: 'all', offset: 0 },
              })
            ).result.records.length,
          url,
        ),
      )
      .toBe(1);
    const saved = await popup.evaluate(
      async (url) =>
        (
          await chrome.runtime.sendMessage({
            target: 'saul-annotation',
            action: 'operate',
            url,
            operation: { action: 'list', url, filter: 'all', offset: 0 },
          })
        ).result as AnnotationResult,
      url,
    );
    expect(saved.records![0]!.hasImage).toBe(false);
    expect(saved.records![0]!.url).toBe(url);
    await expect
      .poll(async () =>
        popup.evaluate(
          async (url) =>
            (
              await chrome.runtime.sendMessage({
                target: 'saul-annotation',
                action: 'operate',
                url,
                operation: { action: 'list', url, filter: 'all', offset: 0 },
              })
            ).result.records[0].imageError,
          url,
        ),
      )
      .toContain(race === 'scroll' ? 'scrolled' : 'changed');
  });

test('page index groups confirmed headings, preserves original IDs, and keeps unrelated routes separate @capture-reading', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup, worker } = await sandbox.launch();
  const source = await context.newPage();
  const base = fixtureServer.origin + '/heading-index';
  fixtureServer.setDocument('/heading-index', {
    type: 'text/html',
    body: '<!doctype html><title>Reading</title><h2 id="intro">Intro</h2><p id="first">First passage</p><h2 id="detail">Detail</h2><p id="second">step then step then finish.</p>',
  });
  await source.goto(base + '#intro');
  await source.bringToFront();
  const urls = [
    base + '#intro',
    base + '#detail',
    base + '#/different',
    base + '?edition=2#detail',
  ];
  await popup.evaluate(async (urls) => {
    for (const [i, url] of urls.entries()) {
      const response = await chrome.runtime.sendMessage({
        target: 'saul-annotation',
        action: 'operate',
        url,
        operation: {
          action: 'create',
          capture: {
            id: 'legacy-' + i,
            url,
            title: 'Reading',
            comment: 'Old note ' + i,
            target: {
              kind: 'element',
              selector: '#first',
              label: 'First passage',
              frame: 'top document',
              rect: { x: 0, y: 0, width: 20, height: 20 },
              viewport: { width: 800, height: 600, scale: 1, scrollX: 0, scrollY: 0 },
            },
          },
        },
      });
      if (!response.success) throw new Error(response.error);
    }
  }, urls);
  const count = source.getByRole('button', { name: 'Annotations 2', exact: true });
  await expect(count).toBeVisible();
  await count.click();
  const panel = await summaryPanelDriver(context);
  try {
    await expect
      .poll(() =>
        panel.evaluate(() =>
          Array.from(document.querySelectorAll('.annotation-item'), (e) => e.textContent),
        ),
      )
      .toEqual([expect.stringContaining('#intro'), expect.stringContaining('#detail')]);
    await panel.evaluate(() =>
      document.querySelectorAll<HTMLButtonElement>('.annotation-item')[1]!.click(),
    );
    const cardControl = (label: string, click = false) =>
      worker.evaluate(
        async ({ label, click }) => {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          const [value] = await chrome.scripting.executeScript({
            target: { tabId: tab!.id! },
            args: [label, click],
            func: (label: string, click: boolean) => {
              const host = document.querySelector<HTMLElement>('saul-annotation-card');
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              const control = Array.from(
                root?.querySelectorAll<HTMLElement>(
                  'button,summary,[role="status"],p,label,strong',
                ) ?? [],
              ).find(
                (e) => e.textContent?.trim() === label && (!click || e.matches('button,summary')),
              );
              if (!control?.checkVisibility() || control.matches(':disabled')) return false;
              if (click) control.click();
              return true;
            },
          });
          return value?.result ?? false;
        },
        { label, click },
      );
    const clickCard = async (label: string) => {
      // The card's closed shadow root is accessible only to the extension.
      await expect.poll(() => cardControl(label, true)).toBe(true);
    };
    const read = () =>
      popup.evaluate(
        async (url) =>
          (
            await chrome.runtime.sendMessage({
              target: 'saul-annotation',
              action: 'operate',
              url,
              operation: { action: 'read', id: 'legacy-1', image: false },
            })
          ).result.record as Annotation,
        urls[1]!,
      );
    await clickCard('Reply');
    await source.keyboard.insertText('Scoped reply');
    await clickCard('Reply');
    await expect
      .poll(async () => (await read()).replies.map((r) => r.text))
      .toEqual(['Scoped reply']);
    await expect.poll(() => cardControl('Reply added')).toBe(true);
    await clickCard('Mark done');
    await expect.poll(async () => (await read()).state).toBe('done');
    expect((await read()).url).toBe(urls[1]);
    if (reviewScreenshots)
      await source.screenshot({ path: info.outputPath('page-index-card.png') });
    const externalEdit = async (text: string) => {
      const { id, revision, url } = await read();
      const result = await popup.evaluate(
        async ({ id, revision, url, text }) =>
          chrome.runtime.sendMessage({
            target: 'saul-annotation',
            action: 'operate',
            url,
            operation: {
              action: 'change',
              changes: [{ id, revision, operationId: crypto.randomUUID(), action: 'edit', text }],
            },
          }),
        { id, revision, url, text },
      );
      expect(result).toMatchObject({
        success: true,
        result: { outcomes: [{ record: { comment: text } }] },
      });
    };
    await clickCard('Edit');
    await source.keyboard.press('ControlOrMeta+a');
    await source.keyboard.insertText('Page draft');
    await externalEdit('Saved in another editor');
    await clickCard('Save');
    await clickCard('Read latest');
    await expect.poll(() => cardControl('Saved in another editor')).toBe(true);
    await expect.poll(() => cardControl('Your draft')).toBe(true);
    await expect.poll(() => cardControl('Your draft replaces the saved comment above.')).toBe(true);
    if (reviewScreenshots)
      await source.screenshot({ path: info.outputPath('page-card-review.png') });
    await externalEdit('Saved after review');
    await clickCard('Replace comment');
    expect((await read()).comment).toBe('Saved after review');
    await clickCard('Read latest');
    await expect.poll(() => cardControl('Saved after review')).toBe(true);
    await clickCard('Replace comment');
    await expect.poll(async () => (await read()).comment).toBe('Page draft');
    await source.goto(base + '#/different');
    await expect(source.getByRole('button', { name: 'Annotations 1', exact: true })).toBeVisible();
    await source.goto(base + '?edition=2#detail');
    await expect(source.getByRole('button', { name: 'Annotations 1', exact: true })).toBeVisible();
    await source.goto(base + '#detail');
    const pos = await source.locator('#second').evaluate((el) => {
      const range = document.createRange();
      range.setStart(el.firstChild!, 10);
      range.setEnd(el.firstChild!, 14);
      const r = range.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await source.mouse.dblclick(pos.x, pos.y);
    await source.getByRole('button', { name: 'Annotate', exact: true }).click();
    await savePageComment(source, 'Second occurrence');
    await expect(
      source.getByRole('button', { name: 'Open annotation 2', exact: true }),
    ).toBeVisible();
  } finally {
    await panel.detach();
  }
});

test('closing and retrying an anchored draft retains the full comment and creates one record @capture-reading', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup, worker } = await sandbox.launch();
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await page.bringToFront();
  const activate = async () => {
    await page.locator('#concept').click({ clickCount: 3 });
    await page.getByRole('button', { name: 'Annotate', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.localName))
      .toBe('saul-annotation-card');
  };
  await activate();
  const text = 'Explain the second step. '.repeat(25);
  await page.keyboard.insertText(text);
  await page.keyboard.press('Escape');
  await expect(page.locator('saul-annotation-card')).toHaveCount(0);
  await activate();
  const submit = async () => {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
  };
  await worker.evaluate(async () => {
    const { saul_test_history_url: endpoint } =
      await chrome.storage.local.get('saul_test_history_url');
    const fetchHistory = globalThis.fetch.bind(globalThis);
    const gate = Promise.withResolvers<void>();
    const probe = { creates: 0, release: gate.resolve };
    Object.assign(globalThis, { annotationSaveProbe: probe });
    globalThis.fetch = async (url, init) => {
      if (url === endpoint && typeof init?.body === 'string') {
        const packet = JSON.parse(init.body);
        if (
          packet.operation === 'history' &&
          packet.command?.kind === 'commit' &&
          packet.command.change === 'annotations.change' &&
          packet.command.input?.operation?.action === 'create' &&
          ++probe.creates === 1
        ) {
          const rejected = await fetchHistory(url, init);
          await gate.promise;
          return rejected;
        }
      }
      return fetchHistory(url, init);
    };
  });
  sandbox.rejectHistoryWriteOnce(
    ({ type, payload }) =>
      type === 'DB_ANNOTATION' &&
      (payload as { operation: { action: string } }).operation.action === 'create',
  );
  await submit();
  const pendingCard = await page.context().newCDPSession(page);
  const readTree = async () => (await pendingCard.send('Accessibility.getFullAXTree')).nodes;
  const createCount = () =>
    worker.evaluate(
      () =>
        (globalThis as unknown as { annotationSaveProbe: { creates: number } }).annotationSaveProbe
          .creates,
    );
  try {
    await expect.poll(createCount).toBe(1);
    await expect
      .poll(async () =>
        (await readTree()).some(
          (node) =>
            node.role?.value === 'button' &&
            node.name?.value === 'Saving…' &&
            node.properties?.some(
              (property) => property.name === 'disabled' && property.value.value === true,
            ) &&
            node.properties?.some(
              (property) => property.name === 'focused' && property.value.value === true,
            ),
        ),
      )
      .toBe(true);
    await page.keyboard.press('Enter');
    expect(await createCount()).toBe(1);
  } finally {
    await worker.evaluate(() => {
      (
        globalThis as unknown as { annotationSaveProbe: { release: () => void } }
      ).annotationSaveProbe.release();
    });
    await pendingCard.detach();
  }
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.localName))
    .toBe('saul-annotation-card');
  const list = () =>
    popup.evaluate(
      async (url) =>
        (
          await chrome.runtime.sendMessage({
            target: 'saul-annotation',
            action: 'operate',
            url,
            operation: { action: 'list', url, filter: 'all', offset: 0 },
          })
        ).result.records as Annotation[],
      page.url(),
    );
  expect(await list()).toHaveLength(0);
  const cardHandle = await page.context().newCDPSession(page);
  try {
    const readTree = async () => (await cardHandle.send('Accessibility.getFullAXTree')).nodes;
    await expect
      .poll(async () => (await readTree()).some((n) => n.role?.value === 'alert'))
      .toBe(true);
    await expect
      .poll(async () =>
        (await readTree()).some(
          (node) =>
            node.role?.value === 'button' &&
            node.name?.value === 'Save comment' &&
            node.properties?.some(
              (property) => property.name === 'focused' && property.value.value === true,
            ),
        ),
      )
      .toBe(true);
    await page.keyboard.press('Enter');
  } finally {
    await cardHandle.detach();
  }
  await expect(page.getByRole('button', { name: 'Open annotation', exact: true })).toBeVisible();
  const rows = await list();
  expect(rows).toHaveLength(1);
  const saved = await popup.evaluate(
    async ({ id, url }) =>
      (
        await chrome.runtime.sendMessage({
          target: 'saul-annotation',
          action: 'operate',
          url,
          operation: { action: 'read', id, image: true },
        })
      ).result.record as Annotation,
    { id: rows[0]!.id, url: page.url() },
  );
  expect(saved.comment).toBe(text);
  expect(saved.image).toBeUndefined();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await page.getByRole('button', { name: 'Open annotation 1', exact: true }).click();
  const visibleCard = await page.context().newCDPSession(page);
  try {
    await expect
      .poll(async () =>
        (await visibleCard.send('Accessibility.getFullAXTree')).nodes.some(
          (n) => n.role?.value === 'button' && n.name?.value === 'Reply',
        ),
      )
      .toBe(true);
    if (reviewScreenshots) await page.screenshot({ path: info.outputPath('anchored-note.png') });
  } finally {
    await visibleCard.detach();
  }
});

test('corner dock groups explanations and annotations without overlap @capture-reading', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await page.bringToFront();
  await expect(page.locator('saul-root')).toBeAttached();

  await page.locator('#concept').click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Explain & open', exact: true }).click();
  const card = page.getByRole('region', { name: 'Saul explanation' });
  await expect(card).toContainText('steepest increase');
  await page.getByRole('button', { name: 'Close explanation', exact: true }).click();

  await page.locator('#concept').click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Annotate', exact: true }).click();
  await savePageComment(page, 'Check corner dock');

  const dock = page.getByRole('group', { name: 'Corner dock' });
  const explanations = page.getByRole('button', { name: 'Page explanations', exact: true });
  const annotations = page.getByRole('button', { name: 'Annotations 1', exact: true });
  await expect(dock).toBeVisible();
  await expect(explanations).toBeVisible();
  await expect(annotations).toBeVisible();

  const [exBox, anBox, noticeBox] = await Promise.all([
    explanations.boundingBox(),
    annotations.boundingBox(),
    page.getByRole('button', { name: 'Open annotation', exact: true }).boundingBox(),
  ]);
  expect(exBox && anBox).toBeTruthy();
  expect(exBox!.x + exBox!.width).toBeLessThanOrEqual(anBox!.x);
  if (noticeBox) expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(anBox!.y);

  if (reviewScreenshots) {
    await page.screenshot({ path: info.outputPath('corner-dock-light.png') });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: info.outputPath('corner-dock-dark.png') });
    await page.emulateMedia({ colorScheme: 'light' });
  }

  await dock.evaluate((el) => {
    el.style.minHeight = '5lh';
  });
  const notice = page.locator('saul-annotation-notice .saul-notice');
  await expect(notice).toBeVisible();
  await expect
    .poll(async () => {
      const box = (await notice.boundingBox())!;
      return box.y + box.height <= (await dock.boundingBox())!.y;
    })
    .toBe(true);
  await dock.evaluate((el) => {
    el.style.removeProperty('min-height');
  });
  await explanations.click();
  await expect(page.getByRole('region', { name: 'Page explanations' })).toBeVisible();

  await annotations.click();
  const panel = await summaryPanelDriver(context);
  try {
    await expect
      .poll(() => panel.evaluate(() => document.querySelectorAll('.annotation-item').length))
      .toBe(1);
    await panel.evaluate(() =>
      document.querySelector<HTMLButtonElement>('.annotation-item')!.click(),
    );
    await expect
      .poll(() => panel.evaluate(() => document.activeElement?.ariaLabel))
      .toBe('All annotations');
    await expect
      .poll(() =>
        panel.evaluate(() => {
          const back = document.querySelector('.annotation-back')!;
          return {
            icons: back.querySelectorAll('svg').length,
            extraArrow: back.textContent?.includes('←'),
            actions: document.querySelectorAll('.annotation-card-actions button svg').length,
          };
        }),
      )
      .toEqual({ icons: 1, extraArrow: false, actions: 4 });
    await panel.click('All annotations');
    await expect
      .poll(() =>
        panel.evaluate(() => document.activeElement?.classList.contains('annotation-item')),
      )
      .toBe(true);
  } finally {
    await panel.detach();
  }
});
