import { configureFixtureProvider, settingsSection, summaryMore } from './driver.ts';
import { reviewScreenshots } from './artifacts.ts';
import { test, expect } from './fixtures';
import { installDigestProvider, openDigestReader } from './digest-fixture';
import { actionHelperFixture } from './action-helper-fixture';
import type { ActionModule } from '../../shared/protocol/action-protocol.mts';
import type { CallEditRequest, CallEditorState } from '../../src/calls/contract';
import type { Page } from '@playwright/test';

test.afterEach(({ fixtureServer }) => {
  fixtureServer.clearHandlers();
});

test('unsubmitted Call fields survive navigation and reload without a model call', async ({
  sandbox,
  fixtureServer,
}) => {
  const initialRequests = fixtureServer.requests.length;
  const { popup } = await sandbox.launch();
  await configureFixtureProvider(popup, fixtureServer.origin);
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Actions');
  await popup.getByRole('button', { name: 'Customize Scripts', exact: true }).click();
  await popup.getByLabel('Call request', { exact: true }).fill('Keep this unsent request 中文.');
  await popup.getByLabel('Local module and recovery', { exact: true }).click();
  await popup.getByLabel('Module file path', { exact: true }).fill('/tmp/my-summary.ts');
  await popup
    .getByRole('dialog')
    .getByRole('button', { name: 'Close', exact: true })
    .last()
    .click();
  await popup.getByRole('button', { name: 'History', exact: true }).click();
  await popup.getByRole('button', { name: 'Settings', exact: true }).click();
  await settingsSection(popup, 'Actions');
  await popup.getByRole('button', { name: 'Customize Scripts', exact: true }).click();
  await expect(popup.getByLabel('Call request', { exact: true })).toHaveValue(
    'Keep this unsent request 中文.',
  );
  await popup.reload();
  await settingsSection(popup, 'Actions');
  await popup.getByRole('button', { name: 'Customize Scripts', exact: true }).click();
  await expect(popup.getByLabel('Call request', { exact: true })).toHaveValue(
    'Keep this unsent request 中文.',
  );
  await popup.getByLabel('Local module and recovery', { exact: true }).click();
  await expect(popup.getByLabel('Module file path', { exact: true })).toHaveValue(
    '/tmp/my-summary.ts',
  );
  expect(fixtureServer.requests).toHaveLength(initialRequests);
  expect((await request(popup, { action: 'status' })).selected).toBeUndefined();
});

const candidate: ActionModule = {
  contractVersion: 1,
  name: 'Evidence summary',
  description: 'Main claim and weakest evidence.',
  language: 'typescript',
  source:
    'export default async function run(ctx) { ctx.progress("Checking evidence…"); const answer = await ctx.generate({instructions:"Explain the main claim and its weakest evidence."}); return "# Main claim\\n\\n" + answer; }',
};
async function request(page: Page, message: CallEditRequest): Promise<CallEditorState> {
  return page.evaluate(async (message) => {
    const reply = await chrome.runtime.sendMessage({ target: 'saul-action', message });
    if (!reply.success) throw new Error(reply.error);
    return reply.result;
  }, message);
}

test('call status recovers before and during a build, preserving the draft', async ({
  sandbox,
  fixtureServer,
}) => {
  const helper = await actionHelperFixture(fixtureServer);
  let modelCalls = 0;
  let complete: (() => void) | undefined;
  fixtureServer.setHandler('/v1/chat/completions', (req, res) => {
    modelCalls++;
    req.resume();
    complete = () => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(
        `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(candidate) } }] })}\n\ndata: [DONE]\n\n`,
      );
    };
  });
  try {
    const { worker, popup } = await sandbox.launch();
    await helper.install(worker);
    await configureFixtureProvider(popup, fixtureServer.origin);
    await popup.evaluate(() => {
      const original = chrome.runtime.sendMessage.bind(chrome.runtime) as (
        input: unknown,
      ) => Promise<unknown>;
      const probe = { builds: 0, failedInitialRead: false, failedActiveRead: false };
      Object.assign(globalThis, { callStatusProbe: probe });
      chrome.runtime.sendMessage = (async (input: {
        target?: string;
        message?: { action?: string };
      }) => {
        if (input.target !== 'saul-action') return original(input);
        if (input.message?.action === 'build') probe.builds++;
        if (input.message?.action === 'status') {
          if (!probe.failedInitialRead) {
            probe.failedInitialRead = true;
            return { success: false, error: 'Could not read the initial fixture status.' };
          }
          if (probe.builds && !probe.failedActiveRead) {
            probe.failedActiveRead = true;
            return { success: false, error: 'Could not read the active fixture status.' };
          }
        }
        return original(input);
      }) as typeof chrome.runtime.sendMessage;
    });
    await popup.getByRole('button', { name: 'Settings', exact: true }).click();
    await settingsSection(popup, 'Actions');
    const initial = popup.getByRole('alert').filter({ hasText: 'initial fixture status' });
    await expect(initial).toBeVisible();
    await expect(initial).toHaveCount(0);
    await popup.getByLabel('Customize Scripts', { exact: true }).click();
    const form = popup.getByLabel('Call request', { exact: true });
    await form.fill('Build this call.');
    await popup.getByRole('button', { name: 'Create call', exact: true }).click();
    await expect.poll(() => modelCalls).toBe(1);
    const active = popup.getByRole('alert').filter({ hasText: 'active fixture status' });
    await expect(active).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Stop creation', exact: true })).toBeVisible();
    await form.fill('Preserve my later edits.');
    complete!();
    await expect(popup.getByLabel('Checked candidate')).toContainText('Evidence summary');
    await expect(active).toHaveCount(0);
    await expect(form).toHaveValue('Preserve my later edits.');
    expect(modelCalls).toBe(1);
    expect(
      await popup.evaluate(
        () =>
          (globalThis as typeof globalThis & { callStatusProbe: { builds: number } })
            .callStatusProbe.builds,
      ),
    ).toBe(1);
  } finally {
    await helper.close();
  }
});

test('The reader uses the saved shared selection when Chrome cannot mirror the choice', async ({
  sandbox,
  fixtureServer,
}) => {
  const initialRequests = fixtureServer.requests.length;
  const helper = await actionHelperFixture(fixtureServer);
  try {
    const { worker, context, popup } = await sandbox.launch();
    await helper.install(worker);
    await configureFixtureProvider(popup, fixtureServer.origin);
    await worker.evaluate(async () => {
      // Replace the shared config transport only. Module loading still uses the
      // real local action helper and page execution uses the real history path.
      const write = chrome.storage.local.set.bind(chrome.storage.local);
      await write({ saul_calls_unified: true, saul_summary_action_v1: {} });
      let value: unknown = { schema: 2, library: [] };
      let revision = 1;
      setStorageControlFixture(
        async (
          _host: string,
          message: { id: string; request: { action: string; section?: string; value?: unknown } },
        ) => {
          if (message.request.section !== 'calls') return undefined;
          if (message.request.action === 'config-save') {
            value = message.request.value;
            revision++;
          }
          return { id: message.id, event: { type: 'result', config: { value, revision } } };
        },
      );
      chrome.storage.local.set = (async (values: Record<string, unknown>) => {
        if (revision > 1 && ('saul_summary_action_v1' in values || 'saul_call_draft_v1' in values))
          throw new Error('Builder draft storage unavailable');
        await write(values);
      }) as typeof chrome.storage.local.set;
    });
    const checked = await request(popup, {
      action: 'stage',
      json: JSON.stringify({
        ...candidate,
        source: 'export default () => "# Shared choice in use";',
      }),
    });
    await popup.getByRole('button', { name: 'Settings', exact: true }).click();
    await settingsSection(popup, 'Actions');
    await popup.getByLabel('Customize Scripts', { exact: true }).click();
    await popup.getByRole('button', { name: 'Save and select' }).click();
    await expect(popup.getByLabel('Page action').locator('option:checked')).toHaveText(
      'Evidence summary · Current',
    );
    expect((await request(popup, { action: 'status' })).selected?.revision.revision).toBe(
      checked.candidate?.revision,
    );
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + '/article');
    const reader = await openDigestReader(context, popup, worker, source.url());
    await expect(reader.getByRole('heading', { name: 'Shared choice in use' })).toBeVisible();
    expect(fixtureServer.requests).toHaveLength(initialRequests);
  } finally {
    await helper.close();
  }
});

test('creates and explicitly loads a real local action, renders safely, isolates revision reuse and persists across restart', async ({
  sandbox,
  fixtureServer,
}, info) => {
  const helper = await actionHelperFixture(fixtureServer);
  let module = candidate;
  const calls: Record<string, unknown>[] = [];
  fixtureServer.setHandler('/v1/chat/completions', (req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      const payload = JSON.parse(body);
      calls.push(payload);
      const builder = payload.messages[0].content.includes('Saul action contract 1');
      const text = builder
        ? JSON.stringify(module)
        : 'Useful finding. **Evidence is limited.** <img src=x onerror=alert(1)> [unsafe](javascript:alert(1))';
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`,
      );
    });
  });
  try {
    let { worker, context, popup } = await sandbox.launch();
    await helper.install(worker);
    await configureFixtureProvider(popup, fixtureServer.origin);
    await popup.getByRole('button', { name: 'Settings', exact: true }).click();
    await settingsSection(popup, 'Actions');
    const summaryModel = popup.getByLabel('Default Model Preset', { exact: true });
    await summaryModel.selectOption('preset-current');
    await expect
      .poll(async () => (await request(popup, { action: 'status' })).builtinPresetId)
      .toBe('preset-current');
    await popup.getByLabel('Customize Scripts', { exact: true }).click();
    await popup
      .getByLabel('Call request', { exact: true })
      .fill('Explain the main claim and its weakest evidence.');
    await popup.getByRole('button', { name: 'Create call', exact: true }).click();
    await expect(popup.getByLabel('Checked candidate')).toBeVisible();
    await expect(
      popup.getByText('Saving loads local code with your OS permissions.'),
    ).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(
      helper.messages.some(
        (m) => (m as { request?: { action: string } }).request?.action === 'run',
      ),
    ).toBe(false);
    await popup.getByRole('button', { name: 'Save and select', exact: true }).click();
    await expect(popup.getByLabel('Page action').locator('option:checked')).toHaveText(
      'Evidence summary · Current',
    );
    expect(calls).toHaveLength(1);
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + '/article');
    const reader = await openDigestReader(context, popup, worker, source.url());
    await expect(reader.getByRole('heading', { name: 'Main claim', exact: true })).toBeVisible();
    await expect(reader.locator('.action-answer strong')).toHaveText('Evidence is limited.');
    await expect(
      reader.locator('.action-answer img, .action-answer script, .action-answer a'),
    ).toHaveCount(0);
    expect(calls).toHaveLength(2);
    const firstUrl = reader.url();
    const savedChoice = await popup.getByLabel('Page action', { exact: true }).inputValue();
    await popup.getByLabel('Page action', { exact: true }).selectOption('');
    await expect
      .poll(async () => (await request(popup, { action: 'status' })).selected)
      .toBeUndefined();
    await expect(summaryModel).toHaveValue('preset-current');
    await popup.getByLabel('Page action', { exact: true }).selectOption(savedChoice);
    await expect
      .poll(async () => (await request(popup, { action: 'status' })).selected?.revision.name)
      .toBe(candidate.name);
    expect(calls).toHaveLength(2);
    await reader.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(
      reader.getByText('Model call 1 · complete response', { exact: true }),
    ).toBeVisible();
    const reused = await openDigestReader(context, popup, worker, source.url());
    await expect(reused.getByLabel('Saved summary reused')).toBeVisible();
    expect(reused.url()).toBe(firstUrl);
    expect(calls).toHaveLength(2);

    module = {
      ...candidate,
      source:
        'export default async ctx => "# Revised answer\\n\\n" + await ctx.generate({instructions:"Make it shorter."});',
    };
    await popup.getByLabel('Call request', { exact: true }).fill('Make it shorter.');
    await popup.getByRole('button', { name: 'Revise call', exact: true }).click();
    await expect
      .poll(async () => (await request(popup, { action: 'status' })).candidate?.source)
      .toBe(module.source);
    expect(calls).toHaveLength(3);
    await popup.getByRole('button', { name: 'Save and select', exact: true }).click();
    await expect
      .poll(async () => (await request(popup, { action: 'status' })).selected?.revision.source)
      .toBe(module.source);
    const changed = await openDigestReader(context, popup, worker, source.url());
    await expect(
      changed.getByRole('heading', { name: 'Revised answer', exact: true }),
    ).toBeVisible();
    expect(changed.url()).not.toBe(firstUrl);
    expect(calls).toHaveLength(4);
    for (const width of [360, 1000])
      for (const colorScheme of ['light', 'dark'] as const) {
        await popup.setViewportSize({ width, height: 800 });
        await popup.emulateMedia({ colorScheme });
        await popup.getByRole('dialog', { name: 'Customize Scripts' }).scrollIntoViewIfNeeded();
        expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        if (reviewScreenshots)
          await popup.screenshot({
            path: info.outputPath(`action-builder-${width}-${colorScheme}.png`),
            fullPage: true,
          });
        await changed.setViewportSize({ width, height: 800 });
        await changed.emulateMedia({ colorScheme });
        if (reviewScreenshots)
          await changed.screenshot({
            path: info.outputPath(`action-answer-${width}-${colorScheme}.png`),
            fullPage: true,
          });
      }
    const savedUrl = changed.url();
    helper.kill();
    ({ worker, context, popup } = await sandbox.launch());
    await helper.install(worker);
    const restored = await context.newPage();
    await restored.goto(savedUrl);
    await expect(
      restored.getByRole('heading', { name: 'Revised answer', exact: true }),
    ).toBeVisible();
    expect(calls).toHaveLength(4);
    expect((await request(popup, { action: 'status' })).library).toHaveLength(2);
    expect((await request(popup, { action: 'status' })).selected?.revision.source).toBe(
      module.source,
    );
    expect((await request(popup, { action: 'restore' })).selected?.revision.source).toBe(
      candidate.source,
    );
    expect(calls).toHaveLength(4);
    expect((await request(popup, { action: 'builtin' })).selected).toBeUndefined();
  } finally {
    await helper.close();
  }
});

test('retains incomplete model output on helper loss and Stop; no replay or completed answer', async ({
  sandbox,
  fixtureServer,
}) => {
  const helper = await actionHelperFixture(fixtureServer);
  let requests = 0;
  fixtureServer.setHandler('/v1/chat/completions', (req, res) => {
    req.resume();
    req.on('end', () => {
      requests++;
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"incomplete evidence"}}]}\n\n');
    });
  });
  try {
    const { worker, context, popup } = await sandbox.launch();
    await helper.install(worker);
    await configureFixtureProvider(popup, fixtureServer.origin);
    const staged = await request(popup, { action: 'stage', json: JSON.stringify(candidate) });
    await request(popup, {
      action: 'load',
      revision: staged.candidate!.revision,
      presetId: 'preset-current',
    });
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + '/article');
    const reader = await openDigestReader(context, popup, worker, source.url());
    await expect.poll(() => requests).toBe(1);
    helper.kill();
    await expect(reader.getByRole('button', { name: 'Retry unfinished' })).toBeVisible();
    await expect(reader.locator('.action-answer')).toHaveCount(0);
    await reader.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(
      reader.getByText('Model call 1 · incomplete response', { exact: true }),
    ).toBeVisible();
    await expect(reader.locator('.saul-inspection-content')).toContainText('incomplete evidence');
    const url = reader.url();
    await reader.reload();
    await expect(reader.getByRole('button', { name: 'Retry unfinished' })).toBeVisible();
    expect(reader.url()).toBe(url);
    expect(requests).toBe(1);
    await reader.getByRole('button', { name: 'Retry unfinished' }).click();
    await expect.poll(() => requests).toBe(2);
    await reader.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(reader.getByRole('status').filter({ hasText: /^Stopped$/ })).toBeVisible();
    expect(requests).toBe(2);
    await expect(reader.locator('.action-answer')).toHaveCount(0);
  } finally {
    await helper.close();
  }
});

test('Run again after restoring the built-in action uses its eligible account rather than a custom-run placeholder', async ({
  sandbox,
  fixtureServer,
}) => {
  const helper = await actionHelperFixture(fixtureServer);
  try {
    const { worker, context, popup } = await sandbox.launch();
    await configureFixtureProvider(popup, fixtureServer.origin);
    await installDigestProvider(worker);
    await helper.install(worker);
    const staged = await request(popup, {
      action: 'stage',
      json: JSON.stringify({ ...candidate, source: 'export default () => "Custom answer";' }),
    });
    await request(popup, {
      action: 'load',
      revision: staged.candidate!.revision,
      presetId: 'preset-current',
    });
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + '/article');
    const reader = await openDigestReader(context, popup, worker, source.url());
    await expect(reader.locator('.action-answer')).toHaveText('Custom answer');
    const customUrl = reader.url();
    await request(popup, { action: 'builtin' });
    await summaryMore(reader);
    await reader.getByRole('button', { name: 'Run again', exact: true }).click();
    await expect(reader.locator('p[lang="en"]').first()).toHaveText(
      'A concise source-backed finding.',
    );
    expect(reader.url()).not.toBe(customUrl);
    await expect(reader.locator('.action-answer')).toHaveCount(0);
  } finally {
    await helper.close();
  }
});
