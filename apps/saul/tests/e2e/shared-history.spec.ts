import { openSettings } from './driver.ts';
import { test, expect } from '@playwright/test';
import { createSandbox } from './support';
import { runDatabaseFixture } from './database-harness';
test('shows native records in Saul and applies bookmarks and deletion to the shared store', async ({}, info) => {
  const sandbox = await createSandbox({
    databaseFixtures: true,
    artifactsDir: info.outputPath('browser'),
  });
  let failed = true;
  try {
    let { popup } = await sandbox.launch();
    const id = await runDatabaseFixture<string>(popup, { action: 'seed-native' });
    await popup.goto(popup.url().replace('popup.html', 'library.html') + '#history');
    await expect(popup.locator('.history-title')).toHaveText(['Shared native input']);
    await expect(popup.getByText('EZ · Native action', { exact: true })).toBeVisible();
    await popup.getByRole('button', { name: 'Bookmark', exact: true }).click();
    await popup.locator('.history-title').click();
    await expect(popup.getByText('Shared native answer 你好', { exact: true })).toBeVisible();
    await popup.evaluate(() => chrome.storage.local.set({ saul_minimum_mode: false }));
    await expect(popup.locator('[data-minimum]')).toHaveAttribute('data-minimum', 'false');
    await popup.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(popup.getByRole('region', { name: 'Inspect', exact: true })).toContainText(
      'Frozen native prompt',
    );
    const rows = await runDatabaseFixture(popup, {
      action: 'db',
      message: { type: 'DB_HISTORY_PAGE', payload: { bookmarksOnly: true } },
    });
    expect(rows).toMatchObject({ items: [{ selectionId: 'ez:' + id, bookmarked: true }] });
    await popup.evaluate(() => chrome.storage.local.set({ saul_minimum_mode: true }));
    ({ popup } = await sandbox.launch());
    await popup.getByRole('button', { name: 'History', exact: true }).click();
    await popup.locator('.history-title').click();
    await popup.locator('.history-more summary').click();
    await popup.getByRole('button', { name: 'Delete entry', exact: true }).click();
    expect(
      await runDatabaseFixture(popup, {
        action: 'db',
        message: { type: 'DB_HISTORY_PAGE', payload: {} },
      }),
    ).toEqual({ items: [] });
    failed = false;
  } finally {
    await sandbox.close(failed);
  }
});

test('History Read gates both tools on every call and can be revoked', async ({}, info) => {
  const sandbox = await createSandbox({
    databaseFixtures: true,
    browserToolsFixtures: true,
    artifactsDir: info.outputPath('browser'),
  });
  let failed = true;
  try {
    const { popup } = await sandbox.launch();
    const id = 'ez:' + (await runDatabaseFixture<string>(popup, { action: 'seed-native' }));
    const call = (tool: string, request: Record<string, string>) =>
      popup.evaluate(
        ({ tool, request }) =>
          chrome.runtime.sendMessage({ target: 'saul-fixture-history-bridge', tool, request }),
        { tool, request },
      );
    const search = () => call('saul_history_search', { query: 'Shared native' });
    const read = () => call('saul_history_read', { id });
    const traces = () => call('saul_history_traces', { scope: 'ez', runId: id });
    expect((await read()).error).toContain('Local tool access');
    await openSettings(popup, 'Preferences');
    const master = popup.getByRole('checkbox', { name: 'Local tool access', exact: true });
    const history = popup.getByRole('checkbox', { name: /History Read/ });
    await expect(history).toBeHidden();
    await master.check();
    await expect(history).not.toBeChecked();
    expect((await search()).error).toContain('Enable History Read');
    expect((await read()).error).toContain('Enable History Read');
    expect((await traces()).error).toContain('Enable History Read');
    await history.check();
    await expect
      .poll(async () => (await search()).result?.items)
      .toMatchObject([{ id, source: 'ez' }]);
    expect((await read()).result).toMatchObject({
      id,
      source: 'ez',
      prompt: 'Frozen native prompt',
      answer: 'Shared native answer 你好',
    });
    expect((await traces()).result.events).toMatchObject([
      { kind: 'attempt.completed', runId: id },
    ]);
    expect((await call('saul_history_traces', { scope: 'calls' })).error).toContain(
      'Enable Calls Read',
    );
    expect(
      (await call('saul_history_trace_overview', { scope: 'annotations', annotationId: 'note' }))
        .error,
    ).toContain('Set Annotations');
    await history.uncheck();
    await expect.poll(async () => (await read()).error).toContain('Enable History Read');
    expect((await traces()).error).toContain('Enable History Read');
    failed = false;
  } finally {
    await sandbox.close(failed);
  }
});
