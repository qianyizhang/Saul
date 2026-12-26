import type { Locator, Page } from '@playwright/test';
import { reviewScreenshots } from './artifacts.ts';
import { explainSelection, openFirstPageExplanation } from './driver.ts';
import { test, expect } from './fixtures.ts';
import { configureFixtureProvider } from './support.ts';

async function selectionBox(page: Page) {
  return page.evaluate(() => {
    const rect = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
}

async function expectBelowSelection(page: Page, floating: Locator) {
  await expect
    .poll(async () => {
      const anchor = await selectionBox(page);
      const box = await floating.boundingBox();
      return box ? Math.abs(box.y - (anchor.y + anchor.height + 8)) : Infinity;
    })
    .toBeLessThan(2);
}

test('Explain appears immediately without movement animations', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context } = await sandbox.launch();
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await expect(article.locator('saul-root')).toBeAttached();
  await article.locator('#concept').click({ clickCount: 3 });
  const trigger = article.getByRole('button', { name: 'Explain & open', exact: true });
  await expect(trigger).toBeVisible();
  const motion = await trigger.evaluate((element) => {
    const style = getComputedStyle(element);
    return { transition: style.transitionDuration, animation: style.animationName };
  });
  expect(motion).toEqual({ transition: '0s', animation: 'none' });
  await expectBelowSelection(article, trigger);
});

test('Explain stays next to the selection on a long positioned page while scrolling', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context, popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await expect(article.locator('saul-root')).toBeAttached();
  await article.addStyleTag({
    content: 'body { position: relative; min-height: 4000px } #concept { margin-top: 1400px }',
  });
  await article.locator('#concept').scrollIntoViewIfNeeded();
  await article.locator('#concept').click({ clickCount: 3 });
  const trigger = article.getByRole('button', { name: 'Explain & open', exact: true });
  await expect(trigger).toBeVisible();
  await expectBelowSelection(article, trigger);
  const beforeScroll = await selectionBox(article);
  await article.mouse.wheel(0, 120);
  await expect.poll(async () => (await selectionBox(article)).y).toBeLessThan(beforeScroll.y - 60);
  await expectBelowSelection(article, trigger);
  await trigger.click();
  const card = article.getByRole('region', { name: 'Saul explanation' });
  await expect(card.getByText('Saved', { exact: true })).toBeVisible();
  const box = (await card.boundingBox())!;
  const currentAnchor = await article.locator('#concept').evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().bottom;
  });
  expect(Math.abs(box.y - currentAnchor - 8)).toBeLessThan(2);
});

test('Explain follows text layout changes inside an unchanged container', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context } = await sandbox.launch();
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await expect(page.locator('saul-root')).toBeAttached();
  await page.addStyleTag({ content: '#concept { height: 320px; box-sizing: border-box }' });
  await page.locator('#concept').click({ clickCount: 3, position: { x: 80, y: 15 } });
  const trigger = page.getByRole('button', { name: 'Explain & open', exact: true });
  await expectBelowSelection(page, trigger);
  const before = await page.locator('#concept').boundingBox();
  await page.locator('#concept').evaluate((paragraph) => {
    paragraph.style.paddingTop = '140px';
  });
  expect(await page.locator('#concept').boundingBox()).toEqual(before);
  await expectBelowSelection(page, trigger);
});

test('the explanation card can move away from the text and reopens at its anchor @capture-reading', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const { context, popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await page.addStyleTag({ content: 'body { min-height: 2400px }' });
  await explainSelection(page);
  const card = page.getByRole('region', { name: 'Saul explanation' });
  const move = card.getByRole('button', { name: 'Move explanation. Use arrow keys.' });
  const choices = card.getByRole('group', { name: 'Explanation positions' });
  const draft = card.getByRole('textbox', { name: 'Ask a follow-up' });
  await expect(card.getByRole('status')).toHaveText('Saved');
  await draft.fill('Why does this work?');

  const initial = (await card.boundingBox())!;
  const handle = (await move.boundingBox())!;
  const x = handle.x + 24;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 410, y + 80, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(initial.x + 410, 0);
  await expect.poll(async () => (await card.boundingBox())?.y).toBeCloseTo(initial.y + 80, 0);
  await expect(choices).toBeHidden();
  await expect(draft).toHaveValue('Why does this work?');
  const dragged = (await card.boundingBox())!;
  await page.mouse.move(15, 15);
  await page.mouse.wheel(0, 150);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await expect.poll(() => card.boundingBox()).toEqual(dragged);
  await page.evaluate(() => scrollTo(0, 0));

  await move.press('ArrowUp');
  await expect.poll(async () => (await card.boundingBox())?.y).toBeCloseTo(dragged.y - 16, 0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(draft).toHaveCSS('color', await card.evaluate((el) => getComputedStyle(el).color));
    if (reviewScreenshots)
      await page.screenshot({ path: info.outputPath(`explanation-card-moved-${colorScheme}.png`) });
  }
  await page.setViewportSize({ width: 440, height: 560 });
  const dock = page.getByRole('group', { name: 'Corner dock' });
  const viewport = page.viewportSize()!;
  const dockTop = (await dock.boundingBox())!.y;
  await expect
    .poll(async () => {
      const box = (await card.boundingBox())!;
      return box.x > 0 && box.x + box.width < viewport.width && box.y + box.height < dockTop;
    })
    .toBe(true);

  // A freely moved card must also reflow without a pointer or viewport event.
  await dock.evaluate((el) => {
    el.style.minHeight = '8lh';
  });
  await expect
    .poll(async () => {
      const box = (await card.boundingBox())!;
      return box.y + box.height < (await dock.boundingBox())!.y;
    })
    .toBe(true);
  await dock.evaluate((el) => {
    el.style.removeProperty('min-height');
  });
  await move.click();
  await choices.getByRole('button', { name: 'Bottom right', exact: true }).click();
  await expect(move).toBeFocused();
  const gapAboveDock = async () => {
    const box = (await card.boundingBox())!;
    return (await dock.boundingBox())!.y - (box.y + box.height);
  };
  await expect.poll(gapAboveDock).toBeGreaterThan(0);
  const originalGap = await gapAboveDock();
  // Simulate wrapped or enlarged dock controls without resizing the viewport.
  await dock.evaluate((el) => {
    el.style.minHeight = '5lh';
  });
  await expect.poll(gapAboveDock).toBeCloseTo(originalGap, 0);
  if (reviewScreenshots) await page.screenshot({ path: info.outputPath('dock-expanded.png') });
  await expect(draft).toHaveValue('Why does this work?');
  await dock.evaluate((el) => {
    el.style.removeProperty('min-height');
  });
  await expect.poll(gapAboveDock).toBeCloseTo(originalGap, 0);
  await openFirstPageExplanation(page);
  await expect(draft).toHaveValue('Why does this work?');
  await move.click();
  await expect(choices.getByRole('button', { name: 'Return to text' })).toHaveCount(0);
  await move.press('Escape');
  // At 440 px the anchored card may already touch the right boundary.
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(initial.x, 0);
  await move.press('ArrowRight');
  await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(initial.x + 16, 0);
  await move.press('Enter');
  await choices.getByRole('button', { name: 'Return to text', exact: true }).click();
  await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(initial.x, 0);
  await expect.poll(async () => (await card.boundingBox())?.y).toBeCloseTo(initial.y, 0);

  await move.press('ArrowRight');
  await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(initial.x + 16, 0);
  await card.getByRole('button', { name: 'Close explanation', exact: true }).click();
  await openFirstPageExplanation(page);
  await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(initial.x, 0);
  await expect.poll(async () => (await card.boundingBox())?.y).toBeCloseTo(initial.y, 0);

  await page.setViewportSize({ width: 390, height: 340 });
  await page.locator('#concept').evaluate((el) => el.remove());
  await expect(card.getByText('Source location unavailable.')).toBeVisible();
  await expect(move).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => {
      const rect = (await card.boundingBox())!;
      return rect.y > 0 && rect.y + rect.height < (await dock.boundingBox())!.y;
    })
    .toBe(true);
  await card.getByRole('button', { name: 'Close explanation' }).click();
});

test('captured highlight stays anchored when the host changes the browser selection', async ({
  sandbox,
  fixtureServer,
}) => {
  const { context } = await sandbox.launch();
  const page = await context.newPage();
  await page.goto(fixtureServer.origin + '/article');
  await expect(page.locator('saul-root')).toBeAttached();
  await page.locator('#concept').click({ clickCount: 3 });
  const trigger = page.getByRole('button', { name: 'Explain & open', exact: true });
  await expectBelowSelection(page, trigger);
  const original = (await trigger.boundingBox())!;
  await page.evaluate(async () => {
    window.getSelection()!.getRangeAt(0).selectNodeContents(document.querySelector('h1')!);
    window.dispatchEvent(new Event('resize'));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  const current = (await trigger.boundingBox())!;
  expect(Math.abs(current.x - original.x)).toBeLessThan(2);
  expect(Math.abs(current.y - original.y)).toBeLessThan(2);
});
