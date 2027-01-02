import {
  installSharedSummary,
  home as preset,
  work,
  connections,
  generations,
  type Fixture,
} from './summary-connection-fixture.ts';
import { sample } from '../helpers/shared-action.ts';
import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { existsSync, mkdtempSync, rmSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import type { Worker } from '@playwright/test';
import { nativeDecoder, encodeNative } from '../../native/transport.mts';
import { test, expect } from './fixtures';
import {
  settingsSection,
  configureFixtureProvider,
  queueSelection,
  getFirstHistory,
  getHistory,
} from './driver';
import type { ToolResults } from '../../shared/protocol/protocol.mts';

test.use({ browserToolsFixtures: true });
type Relay = {
  receive?: (message: unknown) => void;
  reply?: (message: unknown) => void;
  saulFixtureContextMenu: (id: string, tab: number) => Promise<void>;
};
// Only replace Chrome's OS registration step. The built host, socket, CLI, MCP
// client, background verifier, context menu and article DOM run normally.
async function connect(worker: Worker, env: NodeJS.ProcessEnv) {
  await worker.evaluate(() => {
    const g = globalThis as unknown as Relay;
    const old = chrome.runtime.connectNative;
    chrome.runtime.connectNative = ((host: string) =>
      host !== 'com.saul.tabs'
        ? old(host)
        : {
            onMessage: {
              addListener: (f: Relay['receive']) => {
                g.receive = f;
              },
            },
            onDisconnect: { addListener: () => {} },
            disconnect: () => {
              delete g.receive;
            },
            postMessage: (msg: unknown) => g.reply?.(msg),
          }) as typeof chrome.runtime.connectNative;
  });
  const child = spawn(
    process.execPath,
    ['.build/native/host.mjs', 'chrome-extension://' + 'a'.repeat(32) + '/'],
    { env },
  );
  let previous: unknown;
  const relay = async (msg: unknown) =>
    worker.evaluate(async (message) => {
      const g = globalThis as unknown as Relay;
      if (!g.receive) throw new Error('Missing tab port');
      return new Promise<unknown>((resolve) => {
        g.reply = resolve;
        g.receive!(message);
      });
    }, msg);
  let ready: unknown;
  const decode = nativeDecoder((msg) => {
    if (!ready) {
      ready = msg;
      return;
    }
    previous = msg;
    void relay(msg).then((reply) => child.stdin.write(encodeNative(reply)));
  });
  child.stdout.on('data', decode);
  return {
    child,
    relay,
    previous: () => previous,
    async start() {
      await expect.poll(() => !!ready).toBeTruthy();
      await expect
        .poll(() => worker.evaluate(() => !!(globalThis as unknown as Relay).receive))
        .toBeTruthy();
      await worker.evaluate((msg) => (globalThis as unknown as Relay).receive!(msg), ready);
    },
  };
}
async function clients(worker: Worker) {
  const home = mkdtempSync('/tmp/saul-pair-');
  const env = {
    ...process.env,
    HOME: home,
    SAUL_RUNTIME_DIR: join(home, 'run'),
    MCP_APP_LOG_ROOT: join(home, 'logs'),
  };
  const link = await connect(worker, env);
  const cli = async (name: string, ...args: string[]) =>
    (
      await promisify(execFile)(process.execPath, ['.build/native/cli.mjs', ...args], {
        env: { ...env, SAUL_INTEGRATION: name },
      })
    ).stdout.trim();
  const read = async (name: string, args: Record<string, unknown>) =>
    JSON.parse(
      await cli(name, 'documents', 'read', JSON.stringify(args)),
    ) as ToolResults['saul_document_read'];
  const shares = async (name: string) =>
    (JSON.parse(await cli(name, 'shares', 'list')) as ToolResults['saul_shares_list']).shares;
  const callMcp = async <K extends keyof ToolResults>(name: K, args: Record<string, unknown>) => {
    const mcp = spawn(process.execPath, ['.build/native/mcp.mjs'], {
      env: { ...env, SAUL_INTEGRATION: 'alpha' },
    });
    const output = new Promise<string>((resolve, reject) => {
      let text = '';
      mcp.stdout.setEncoding('utf8').on('data', (part) => {
        text += part;
      });
      mcp.on('close', (code) => (code ? reject(new Error('MCP failed')) : resolve(text)));
    });
    mcp.stdin.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }) + '\n',
    );
    const response = JSON.parse(await output).result;
    expect(response.isError).toBeFalsy();
    return response.structuredContent as ToolResults[K];
  };
  return { home, env, cli, read, shares, callMcp, link };
}

test('paired CLI and MCP read an immutable article, isolate shares and stop on revoke @capture-reading @capture-workspace', async ({
  reviewShot,
  reviewScreenshots,
  sandbox,
  fixtureServer,
}) => {
  test.setTimeout(90000);
  const { worker, popup, context } = await sandbox.launch();
  const { home, env, cli, read, shares, callMcp, link: initial } = await clients(worker);
  sandbox.pairFrom(home);
  let link = initial;
  try {
    await configureFixtureProvider(popup, fixtureServer.origin);
    const article = await context.newPage();
    const target = fixtureServer.origin + '/member-article';
    await article.route(target, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: (await route.request().allHeaders()).cookie?.includes('fixture=member')
          ? '<title>Member article</title><article id="concept">Signed-in reader</article>'
          : '<article>Public teaser</article>',
      }),
    );
    await context.addCookies([
      { url: fixtureServer.origin, name: 'fixture', value: 'member', httpOnly: true },
    ]);
    await article.goto(target);
    await expect(article.locator('article')).toHaveText('Signed-in reader');
    await queueSelection(article);
    await expect.poll(async () => (await getHistory(popup))[0]?.latest.status).toBe('completed');
    const saved = await getFirstHistory(popup);
    expect(saved.unread).toBe(true);
    const created = await popup.evaluate(
      (url) =>
        chrome.runtime.sendMessage({
          target: 'saul-annotation',
          action: 'operate',
          url,
          operation: {
            action: 'create',
            capture: {
              id: 'private-note',
              url,
              title: 'Member article',
              comment: 'Private comment on the conclusion',
              target: {
                kind: 'text',
                label: 'end',
                text: 'UNIQUE END',
                frame: 'top document',
                rect: { x: 0, y: 0, width: 100, height: 10 },
                viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0, scale: 1 },
              },
            },
          },
        }),
      target,
    );
    expect(created.success).toBe(true);
    const sent = fixtureServer.requests.length;
    const content = 'start ' + '漢字🎨'.repeat(16000) + ' UNIQUE END';
    await article.evaluate((text) => {
      document.body.innerHTML =
        '<article></article><article hidden></article><div id="comments" style="display:none">SECRET</div>';
      document.querySelector('article')!.textContent = text;
      document
        .querySelector('article')!
        .insertAdjacentHTML(
          'beforeend',
          '<div contenteditable>SECRET DRAFT</div><div style="opacity:0">SECRET</div>',
        );
      document.querySelector('article[hidden]')!.textContent = 'SECRET'.repeat(20000);
    }, content);
    await popup.goto(popup.url().replace('popup.html', 'library.html') + '#settings');
    await settingsSection(popup, 'Preferences');
    const panel = popup.getByRole('region', { name: 'Agent access' });
    await expect(panel.getByLabel('Public pairing code')).toBeHidden();
    const request = async (name: string) =>
      JSON.parse(await cli(name, 'pair', name, '--request')) as {
        confirmation: string;
        expiresInMinutes: number;
      };
    const invitation = await request('alpha');
    expect(invitation.expiresInMinutes).toBe(10);
    await panel.locator('summary.preference-row').click();
    const approve = panel.getByRole('button', { name: 'Pair for sharing' });
    const refresh = panel.getByRole('button', { name: 'Check again' });
    await expect(panel.getByText(invitation.confirmation, { exact: true })).toBeVisible();
    await expect(panel.getByLabel('Public pairing code')).toHaveCount(0);
    const typography = await panel.locator('summary, dt, dd, button').evaluateAll((elements) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        return [style.fontFamily, style.fontSize, style.fontWeight].join(' ');
      }),
    );
    expect(new Set(typography).size).toBe(1);
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await panel.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
    await expect(approve).toBeHidden();
    await panel.locator('summary.preference-row').press('Enter');
    await expect(panel.getByText(invitation.confirmation, { exact: true })).toBeVisible();
    await request('beta');
    await approve.click();
    await expect(panel.getByRole('alert')).toContainText('changed');
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await request('alpha');
    await refresh.click();
    await expect(approve).toBeVisible();
    const requestPath = join(home, '.saul', 'integrations', 'pair-request');
    utimesSync(requestPath, 0, 0);
    await approve.click();
    await expect(panel.getByRole('alert')).toContainText('expired');
    await request('alpha');
    await refresh.click();
    await expect(panel.getByText(invitation.confirmation, { exact: true })).toBeVisible();
    await worker.evaluate(() => {
      const storage = chrome.storage.local;
      const original = storage.set.bind(storage) as (items: object) => Promise<void>;
      storage.set = (async (items: object) => {
        if (!('saul_integrations_v1' in items)) return original(items);
        storage.set = original as typeof storage.set;
        throw Error('Pairing storage failed');
      }) as typeof storage.set;
    });
    await approve.click();
    await expect(panel.getByRole('alert')).toContainText('Pairing storage failed');
    await expect(panel.getByText('No pending request')).toHaveCount(0);
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    expect(existsSync(requestPath)).toBe(true);
    await refresh.click();
    await expect(panel.getByText(invitation.confirmation, { exact: true })).toBeVisible();
    if (reviewScreenshots) {
      for (const colorScheme of ['light', 'dark'] as const) {
        await popup.setViewportSize({ width: colorScheme === 'light' ? 960 : 390, height: 810 });
        await popup.emulateMedia({ colorScheme });
        await expect
          .poll(() => panel.evaluate((node) => node.scrollWidth <= node.clientWidth))
          .toBeTruthy();
        await reviewShot(panel, 'integrations-pair-' + colorScheme + '.png');
      }
      await popup.emulateMedia({ colorScheme: 'light' });
    }
    for (const name of ['alpha', 'beta']) {
      if (name === 'beta') await panel.getByRole('button', { name: 'Add agent' }).click();
      const code = await cli(name, 'pair', name);
      expect(code).toBe(await cli(name, 'pair', name));
      expect(statSync(join(home, '.saul', 'integrations', name + '.pem')).mode & 0o777).toBe(0o600);
      if (name === 'beta') {
        await panel.getByText('Pair manually', { exact: true }).click();
        await panel.getByLabel('Public pairing code').fill(code);
      }
      await panel.getByRole('button', { name: 'Pair for sharing' }).click();
      await expect(
        panel.getByRole('group', { name, exact: true }).getByRole('button', { name: 'Pause' }),
      ).toBeVisible();
      if (name === 'alpha') await expect.poll(() => existsSync(requestPath)).toBe(false);
    }
    await link.start();
    expect(Object.values((await callMcp('saul_capabilities', {})).grants).every((v) => !v)).toBe(
      true,
    );
    await expect(
      link.relay({ id: 'test', method: 'saul_tabs_list', params: {} }),
    ).resolves.toHaveProperty('error');
    await expect(cli('beta', 'tabs', 'list')).rejects.toThrow(/not allowed/);
    await expect(panel.getByLabel('Read settings').first()).toBeHidden();
    await panel.getByText('Permissions', { exact: true }).first().click();
    const alpha = panel.getByRole('group', { name: 'alpha' });
    const grid = alpha.getByRole('table', { name: 'Permissions for alpha' });
    await expect(grid.getByRole('columnheader')).toHaveText(['Feature', 'Read', 'Change', 'Use']);
    await expect(grid.getByRole('rowheader')).toHaveCount(6);
    const settingsGrant = grid.getByRole('checkbox', { name: 'Read settings and prompts' });
    const lockedEdit = grid.getByRole('button', {
      name: /^Edit shared Actions.*requires Read settings/,
    });
    await lockedEdit.press('Enter');
    await expect(settingsGrant).toBeFocused();
    await expect(settingsGrant).not.toBeChecked();
    await expect(cli('alpha', 'settings', 'read')).rejects.toThrow(/Read settings/);
    expect((await callMcp('saul_capabilities', {})).operations).not.toContain('saul_settings_read');
    await settingsGrant.press('Space');
    await expect(settingsGrant).toBeChecked();
    await expect(grid.getByText('✓ Via settings')).toBeVisible();
    await expect(lockedEdit).toHaveCount(0);
    await expect(settingsGrant).toBeFocused();
    await settingsGrant.press('Escape');
    const permissions = alpha.getByText('Permissions', { exact: true });
    await expect(grid).toBeHidden();
    await expect(permissions).toBeFocused();
    await permissions.press('Enter');
    await expect(grid).toBeVisible();
    expect(JSON.parse(await cli('alpha', 'capabilities')).operations).toContain(
      'saul_settings_read',
    );
    const configView = await callMcp('saul_settings_read', {});
    if (!('actions' in configView)) throw Error('Expected saved settings inventory');
    expect(configView.modelPresets.length).toBeGreaterThan(0);
    const detail = JSON.parse(
      await cli(
        'alpha',
        'settings',
        'read',
        JSON.stringify({ actionId: configView.defaultActionId }),
      ),
    );
    expect(detail.action.template).toContain('{{text}}');
    expect(JSON.stringify(configView)).not.toMatch(
      /apiKey|accountId|baseUrl|credentialOwner|private-key|SECRET/,
    );
    await expect(cli('beta', 'settings', 'read')).rejects.toThrow(/Read settings/);
    await expect(cli('alpha', 'settings', 'read', '{"write":true}')).rejects.toThrow();
    await settingsGrant.click();
    await expect(settingsGrant).not.toBeChecked();
    await expect(lockedEdit).toBeVisible();
    await expect(cli('alpha', 'settings', 'read')).rejects.toThrow(/Read settings/);
    const personal = (client: string, include: string[]) =>
      cli(client, 'reading', 'context', JSON.stringify({ url: target, include }));
    const notes = panel.getByLabel('Read annotations in this Chrome profile').first();
    const explanations = panel.getByLabel('Read explanations on this Mac').first();
    await expect(notes).not.toBeChecked();
    await expect(explanations).not.toBeChecked();
    await expect(personal('alpha', ['annotations'])).rejects.toThrow(/reading permissions/);
    await notes.click();
    await expect(notes).toBeChecked();
    await expect
      .poll(async () => JSON.parse(await personal('alpha', ['annotations'])))
      .toMatchObject({
        evidence: 'saved',
        annotations: [
          {
            quote: 'UNIQUE END',
            comment: 'Private comment on the conclusion',
            author: { kind: 'user' },
          },
        ],
      });
    await expect(personal('beta', ['annotations'])).rejects.toThrow(/reading permissions/);
    await expect(personal('alpha', ['annotations', 'explanations'])).rejects.toThrow(
      /reading permissions/,
    );
    await expect(cli('alpha', 'tabs', 'list')).rejects.toThrow(/not allowed/);
    await explanations.click();
    await expect(explanations).toBeChecked();
    await notes.click();
    await expect(notes).not.toBeChecked();
    await expect(personal('alpha', ['annotations'])).rejects.toThrow(/reading permissions/);
    const onlyTurns = JSON.parse(await personal('alpha', ['explanations']));
    expect(onlyTurns).not.toHaveProperty('annotations');
    expect(onlyTurns.explanations).toMatchObject([
      { quote: saved.selectedText, explanation: saved.responseRaw },
    ]);
    await notes.click();
    await expect(notes).toBeChecked();
    const allow = panel.getByLabel('Read open articles').first();
    await allow.click();
    await expect(allow).toBeChecked();
    const inventory = async () =>
      (JSON.parse(await cli('alpha', 'tabs', 'list')) as ToolResults['saul_tabs_list']).tabs.find(
        (t) => t.url === article.url(),
      )!;
    const tab = await inventory();
    expect(tab).not.toHaveProperty('documentId');
    const ref = { tabId: tab.id, expectedUrl: tab.url };
    const first = await read('alpha', ref);
    expect(first.cursor).toBeTruthy();
    expect(Buffer.byteLength(JSON.stringify(first.text))).toBeLessThanOrEqual(32770);
    await expect(link.relay(link.previous())).resolves.toHaveProperty('error');
    await expect(read('beta', { cursor: first.cursor })).rejects.toThrow(/expired/);
    await article.bringToFront();
    const id = await worker.evaluate(async (tab) => {
      const entries = (
        (await chrome.storage.local.get('saul_integrations_v1')).saul_integrations_v1 as {
          entries: [{ id: string }];
        }
      ).entries;
      const id = 'saul-share-' + entries[0].id;
      await chrome.contextMenus.update(id, { enabled: true });
      await (globalThis as unknown as Relay).saulFixtureContextMenu(id, tab);
      return entries[0].id;
    }, tab.id);
    expect(id).toBeTruthy();
    await expect.poll(async () => (await shares('alpha')).length).toBe(1);
    const [share] = await shares('alpha');
    expect(await shares('beta')).toEqual([]);
    await expect(read('beta', { shareId: share!.shareId })).rejects.toThrow(/expired/);

    const shareAgain = () =>
      worker.evaluate(
        ({ id, tab }) =>
          (globalThis as unknown as Relay).saulFixtureContextMenu('saul-share-' + id, tab),
        { id, tab: tab.id },
      );
    const notice = (probe = false) =>
      worker.evaluate(
        async ({ tabId, probe }) => {
          const [frame] = await chrome.scripting.executeScript({
            target: { tabId },
            args: [probe],
            func: (probe: boolean) => {
              const host = document.querySelector<HTMLElement>('saul-share-notice');
              const root = host && chrome.dom.openOrClosedShadowRoot(host);
              if (!root) return null;
              const undo = root.querySelector<HTMLButtonElement>('button.primary');
              if (probe) {
                undo?.click(); // A synthetic click cannot revoke a real share.
                undo?.focus();
              }
              const box = root.querySelector<HTMLElement>('.share-notice')!;
              const rect = box.getBoundingClientRect();
              return {
                text: box.textContent,
                role: box.firstElementChild?.getAttribute('role'),
                fits:
                  rect.left >= 0 &&
                  rect.bottom <= innerHeight &&
                  box.scrollWidth <= box.clientWidth,
              };
            },
          });
          return frame?.result;
        },
        { tabId: tab.id, probe },
      );
    await expect
      .poll(() => notice())
      .toMatchObject({ role: 'status', text: expect.stringContaining('Shared with alpha') });
    // Fail only the first attempt to remove the sole share. A direct
    // capture is also cached, so the remaining rows use session.set.
    await worker.evaluate(() => {
      const store = chrome.storage.session;
      const set = store.set.bind(store);
      store.set = ((items: Record<string, unknown>) => {
        if ('saul_temporary_articles' in items) {
          store.set = set;
          return Promise.reject(new Error('fixture write denied'));
        }
        return set(items);
      }) as typeof store.set;
    });
    await notice(true);
    await article.keyboard.press('Enter');
    await expect
      .poll(() => notice())
      .toMatchObject({ role: 'alert', text: expect.stringContaining('Couldn’t confirm Undo') });
    expect(await shares('alpha')).toEqual([share]);
    await article.setViewportSize({ width: 760, height: 520 });
    await article.emulateMedia({ colorScheme: 'light' });
    await article.evaluate(() => {
      document.body.style.cssText = 'margin: 8% auto; max-width: 32em; font: 18px/1.6 Georgia';
      document.body.innerHTML =
        '<article><h1>How trails take shape</h1><p>A footpath begins with a single walk. Repeated journeys bend the grass, and the next walker can see where others have gone.</p></article>';
    });
    await shareAgain();
    await expect.poll(async () => (await shares('alpha')).length).toBe(2);
    await expect
      .poll(() => notice())
      .toMatchObject({ fits: true, text: expect.stringContaining('Available for 30 minutes') });
    await reviewShot(article, 'article-share-success-light.png');
    const later = (await shares('alpha')).find((s) => s.shareId !== share!.shareId)!;
    await notice(true);
    await expect(read('alpha', { shareId: later.shareId })).resolves.toMatchObject({
      text: expect.stringContaining('footpath'),
    });
    await article.keyboard.press('Enter');
    await expect
      .poll(() => notice())
      .toMatchObject({ text: expect.stringContaining('Sharing stopped') });
    await reviewShot(article, 'article-share-undo-light.png');
    await expect(read('alpha', { shareId: later.shareId })).rejects.toThrow(/expired/);
    expect(await shares('alpha')).toEqual([share]);
    await article.emulateMedia({ colorScheme: 'dark' });
    await article.setViewportSize({ width: 340, height: 520 });
    await article.evaluate(() => {
      document.documentElement.style.colorScheme = 'dark';
      document.body.innerHTML = '<article>Loading article…</article>';
    });
    await shareAgain();
    await expect
      .poll(() => notice())
      .toMatchObject({
        fits: true,
        role: 'alert',
        text: expect.stringContaining('Couldn’t share'),
      });
    await reviewShot(article, 'article-share-failure-narrow-dark.png');
    expect(await shares('alpha')).toEqual([share]);
    await article.keyboard.press('Tab');
    await article.keyboard.press('Enter');
    await expect.poll(() => notice()).toBeNull();
    await article.reload();
    await expect(
      read('alpha', { ...ref, expectedUrl: ref.expectedUrl + '?other' }),
    ).rejects.toThrow(/changed/);
    // Frozen content must survive a tab switch, reload and close. An unrelated
    // longer hidden root must never substitute for a shorter visible teaser.
    // A fresh read at the same URL captures the newly loaded document.
    const teaser = 'Visible teaser. '.repeat(25).trim();
    await article.evaluate((value) => {
      document.body.innerHTML =
        '<article></article><article hidden></article><section id="comments" style="display:none">HIDDEN COMMENT</section><section style="overflow:hidden;height:0"><article></article></section>';
      const [open, hidden, clipped] = document.querySelectorAll('article');
      open!.textContent = value;
      hidden!.textContent = 'HIDDEN'.repeat(2000);
      clipped!.textContent = 'CLIPPED'.repeat(2000);
      open!.insertAdjacentHTML(
        'beforeend',
        '<span style="color:rgba(50,50,50,0)">HIDDEN</span><textarea>UNSENT</textarea><div contenteditable>SECRET DRAFT</div>',
      );
    }, teaser);
    expect((await read('alpha', ref)).text).toBe(teaser);
    await article.evaluate(() => {
      document.body.innerHTML =
        '<article></article><main style="overflow-x:hidden;height:100vh"><p></p><p style="margin-top:150vh" contenteditable="false">Below <span style="display:inline-flex">the</span> fold.</p><details>HIDDEN</details><div style="overflow:hidden;width:0">HIDDEN</div><div style="filter:blur(4px)">BLURRED</div><div style="clip-path:inset(100%)">CLIPPED</div><div style="overflow:hidden;height:20px;white-space:pre;line-height:32px">Teaser\nHIDDEN</div></main><dialog open>NONMODAL</dialog>';
      document.querySelector('article')!.textContent = 'x' + ' '.repeat(120010);
      document.querySelector('main p')!.textContent = 'A wrapped readable paragraph. '.repeat(20);
    });
    const loaded = await read('alpha', ref);
    expect(loaded.text).toContain('Below the fold.');
    expect(loaded.text).toContain('A wrapped readable paragraph.');
    expect(loaded.text).not.toMatch(/HIDDEN|BLURRED|CLIPPED|NONMODAL/);
    expect(loaded.truncated).toBe(false);
    await article.evaluate(() => {
      document.body.innerHTML = '<article></article>';
      document.querySelector('article')!.textContent = 'a'.repeat(119999) + '🎨tail';
    });
    let long = await read('alpha', ref);
    expect(long.truncated).toBe(true);
    let count = long.text.length;
    while (long.cursor) {
      long = await read('alpha', { cursor: long.cursor });
      count += long.text.length;
    }
    expect(count).toBe(119999);
    await article.close();
    const shared = await callMcp('saul_document_read', { shareId: share!.shareId });
    expect(shared.text).toBe(first.text);
    const evidence = await callMcp('saul_reading_context', {
      url: target,
      include: ['annotations', 'explanations'],
    });
    expect(evidence.annotations?.[0]?.comment).toBe('Private comment on the conclusion');
    expect(evidence.explanations?.[0]?.explanation).toBe(saved.responseRaw);
    expect(await getFirstHistory(popup)).toEqual(saved);
    expect(fixtureServer.requests).toHaveLength(sent);
    expect(
      JSON.stringify(
        await popup.evaluate(() => chrome.storage.session.get('saul_temporary_articles')),
      ),
    ).not.toContain('Private comment');
    // Restart the native process and reconnect the same browser profile.
    const ended = once(link.child, 'exit');
    link.child.kill();
    await ended;
    link = await connect(worker, env);
    await popup.getByRole('button', { name: 'Reconnect', exact: true }).click();
    await link.start();
    let all = first.text;
    let cursor = first.cursor;
    while (cursor) {
      const part = await read('alpha', { cursor });
      all += part.text;
      cursor = part.cursor;
    }
    expect(all).toBe(content);
    await popup.bringToFront();
    await popup.setViewportSize({ width: 390, height: 800 });
    await expect.poll(() => panel.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy();
    if (reviewScreenshots) {
      for (const colorScheme of ['light', 'dark'] as const) {
        await popup.emulateMedia({ colorScheme });
        await reviewShot(panel, 'integrations-context-narrow-' + colorScheme + '.png');
      }
    }
    await panel.getByRole('button', { name: 'Stop sharing' }).click();
    await expect.poll(async () => (await shares('alpha')).length).toBe(0);
    await expect(read('alpha', { cursor: shared.cursor })).rejects.toThrow(/expired/);
    await alpha.getByRole('button', { name: 'Pause' }).click();
    await expect(alpha.getByText('Paused').first()).toBeVisible();
    await expect(allow).toBeDisabled();
    await expect(allow).toBeChecked();
    await expect(read('alpha', { cursor: first.cursor })).rejects.toThrow(/enable it/);
    await alpha.getByRole('button', { name: 'Resume' }).click();
    await expect(allow).toBeEnabled();
    await expect(read('alpha', { cursor: first.cursor })).rejects.toThrow(/expired/);
    const library = grid.getByRole('checkbox', { name: /Read Library/ });
    const lockedOrganize = grid.getByRole('button', {
      name: /^Organize Library.*requires Read Library/,
    });
    await lockedOrganize.click();
    await expect(library).toBeFocused();
    await expect(library).not.toBeChecked();
    await expect(cli('alpha', 'library', 'list')).rejects.toThrow(/Read Library/);
    await library.click();
    await expect(library).toBeChecked();
    const record = await callMcp('saul_library_list', { query: 'Signed-in reader' });
    expect(record.items).toMatchObject([{ id: saved.selectionId, bookmarked: false }]);
    const libraryId = saved.selectionId;
    const libraryResult = await callMcp('saul_library_read', { id: libraryId });
    expect(libraryResult.answer).toBe(saved.responseRaw);
    const readingTrace = () =>
      callMcp('saul_library_traces', { scope: 'reading', runId: libraryResult.attemptId });
    expect((await readingTrace()).events.at(-1)).toMatchObject({ kind: 'attempt.completed' });
    await expect(cli('beta', 'library', 'traces', '{"scope":"reading"}')).rejects.toThrow(
      /Read Library/,
    );
    await expect(cli('beta', 'library', 'list')).rejects.toThrow(/Read Library/);
    const proposal = async (change: string) => {
      const edit = { change, id: libraryId };
      const { review } = await callMcp('saul_library_preview', { edit });
      return JSON.stringify({ edit, review });
    };
    const apply = (args: string) => cli('alpha', 'library', 'apply', args);
    await expect(apply(await proposal('delete'))).rejects.toThrow(/Organize Library/);
    const organize = grid.getByRole('checkbox', { name: /^Organize Library/ });
    await organize.click();
    await expect(organize).toBeChecked();
    const stale = await proposal('delete');
    expect(JSON.parse(await apply(await proposal('bookmark')))).toMatchObject({ bookmarked: true });
    await expect(apply(stale)).rejects.toThrow(/changed/);
    expect((await callMcp('saul_library_list', { bookmarksOnly: true })).items).toHaveLength(1);
    expect(JSON.parse(await apply(await proposal('delete'))).deleted).toBe(true);
    expect((await callMcp('saul_library_list', {})).items).toHaveLength(0);
    expect((await readingTrace()).events).toEqual([]);
    expect((await callMcp('saul_library_list', { deleted: true })).items).toHaveLength(1);
    await expect(
      cli('alpha', 'library', 'read', JSON.stringify({ id: libraryId })),
    ).rejects.toThrow();
    expect(JSON.parse(await apply(await proposal('restore'))).deleted).toBe(false);
    await apply(await proposal('unbookmark'));
    expect((await getFirstHistory(popup)).unread).toBe(true);
    await library.click();
    await expect(library).not.toBeChecked();
    await expect(lockedOrganize).toBeVisible();
    await library.click();
    await expect(organize).not.toBeChecked();
    await library.click();
    await expect(library).not.toBeChecked();
    await expect(cli('alpha', 'library', 'list')).rejects.toThrow(/Read Library/);

    await panel.getByText('Revoke pairing').first().click();
    await expect(alpha).toHaveCount(0);
    await expect(shares('alpha')).rejects.toThrow(/enable it/);
    expect(await shares('beta')).toEqual([]);
    await panel.getByRole('button', { name: 'Add agent' }).click();
    await panel.getByText('Pair manually', { exact: true }).click();
    await panel.getByLabel('Public pairing code').fill(await cli('alpha', 'pair', 'alpha'));
    await panel.getByRole('button', { name: 'Pair for sharing' }).click();
    await expect(alpha.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(read('alpha', { cursor: first.cursor })).rejects.toThrow(/expired/);
    await expect(personal('alpha', ['explanations'])).rejects.toThrow(/reading permissions/);
    await popup.evaluate(() => chrome.storage.local.set({ saul_local_tools_enabled: true }));
    await expect(cli('beta', 'tabs', 'list')).rejects.toThrow(/not allowed/);
    await expect(
      link.relay({ id: 'legacy', method: 'saul_tabs_list', params: {} }),
    ).resolves.toHaveProperty('result');
  } finally {
    link.child.kill();
    rmSync(home, { recursive: true, force: true });
  }
});

test('paired settings edits and authorized model calls use reviewed settings and immutable text @capture-workspace', async ({
  reviewShot,
  reviewScreenshots,
  sandbox,
  fixtureServer,
}) => {
  test.setTimeout(90000);
  const { worker, popup, context } = await sandbox.launch();
  await installSharedSummary(worker, connections, [preset, work]);
  const actionId = sample.action.id;
  await worker.evaluate(
    (action) => {
      const state = (globalThis as unknown as { summaryConnectionFixture: Fixture })
        .summaryConnectionFixture;
      state.library.actions = [action];
    },
    { ...sample.action, target: { ...sample.action.target, presetId: preset.id } },
  );
  const { home, link, cli, callMcp, shares } = await clients(worker);
  try {
    await popup.goto(popup.url().replace('popup.html', 'library.html') + '#settings');
    await settingsSection(popup, 'Preferences');
    const panel = popup.getByRole('region', { name: 'Agent access' });
    await expect(panel.getByLabel('Public pairing code')).toBeHidden();
    await panel.locator('summary.preference-row').click();
    await panel.getByText('Pair manually', { exact: true }).click();
    await panel.getByLabel('Public pairing code').fill(await cli('alpha', 'pair', 'alpha'));
    await panel.getByRole('button', { name: 'Pair for sharing' }).click();
    await expect(
      panel.getByRole('group', { name: 'alpha' }).getByRole('button', { name: 'Pause' }),
    ).toBeVisible();
    await link.start();
    await panel.getByText('Permissions', { exact: true }).click();
    const grant = async (label: RegExp, on = true) => {
      const field = panel.getByRole('checkbox', { name: label });
      await field.click();
      await expect(field).toBeChecked({ checked: on });
    };
    const edit = {
      kind: 'action',
      actionId,
      patch: { presetId: work.id, instructions: 'Compare two claims.' },
    };
    const proposal = async () => callMcp('saul_settings_preview', { edit });
    const before = await callMcp('saul_preflight', {});
    expect(before.actions).toBeUndefined();
    const chooser = panel.getByRole('combobox', { name: 'Preset' });
    const applyPreset = panel.getByRole('button', { name: 'Apply permission preset' });
    await chooser.selectOption('Prepare');
    await applyPreset.click();
    await expect(panel.getByLabel('Read settings and prompts', { exact: true })).toBeChecked();
    await chooser.selectOption('Run');
    expect((await callMcp('saul_preflight', {})).grants.runActions).toBe(false);
    await expect(panel.getByText(/Replaces permissions/)).toContainText('Charges may apply');
    await reviewShot(panel, 'preset-review.png');
    await applyPreset.click();
    await expect(panel.getByLabel('Run Actions', { exact: true })).toBeChecked();
    const check = JSON.parse(await cli('alpha', 'preflight', '--both'));
    expect(check.saul.grants).toMatchObject({
      articles: true,
      settings: true,
      runActions: true,
      editSharedActions: false,
      library: false,
    });
    expect(check.saul.actions).toContainEqual(
      expect.objectContaining({ id: actionId, scope: 'shared' }),
    );
    expect(JSON.stringify(check.saul)).not.toContain('instructions');
    expect(check.ez.code).toBeTruthy();
    await chooser.selectOption('Read');
    await applyPreset.click();
    await expect(panel.getByLabel('Run Actions', { exact: true })).not.toBeChecked();
    await grant(/^Read open articles/, false);
    await expect(chooser).toHaveValue('');

    const apply = (review: string, change = edit) =>
      cli('alpha', 'settings', 'apply', JSON.stringify({ edit: change, review }));
    await grant(/^Read settings and prompts$/);
    await grant(/^Edit Saul settings$/);
    const localCreate = {
      kind: 'createAction' as const,
      scope: 'local' as const,
      name: 'Local brief',
      presetId: work.id,
      instructions: 'One sentence.',
    };
    const initial = await callMcp('saul_settings_read', {});
    const noCreate = await callMcp('saul_settings_preview', { edit: localCreate });
    await expect(
      cli(
        'alpha',
        'settings',
        'apply',
        JSON.stringify({ edit: localCreate, review: noCreate.review }),
      ),
    ).rejects.toThrow(/Create local Actions/);
    await grant(/^Create local Actions/);
    const previewLocal = await callMcp('saul_settings_preview', { edit: localCreate });
    const savedLocal = await callMcp('saul_settings_apply', {
      edit: localCreate,
      review: previewLocal.review,
    });
    const afterCreation = await callMcp('saul_settings_read', {});
    expect(
      'actions' in afterCreation &&
        afterCreation.actions.some((a) => a.scope === 'local' && a.id === savedLocal.actionId),
    ).toBe(true);
    expect(
      'defaultActionId' in initial &&
        'defaultActionId' in afterCreation &&
        initial.defaultActionId === afterCreation.defaultActionId,
    ).toBe(true);
    const shared = await proposal();
    expect(shared.scope).toBe('shared');
    const create = {
      kind: 'createAction' as const,
      scope: 'shared' as const,
      name: 'Brief',
      instructions: 'Short answer.',
      presetId: work.id,
    };
    const creation = await callMcp('saul_settings_preview', { edit: create });
    expect(creation.scope).toBe('shared');
    await expect(
      cli(
        'alpha',
        'settings',
        'preview',
        JSON.stringify({ edit: { ...create, template: '{{page url}}' } }),
      ),
    ).rejects.toThrow();

    await expect(
      cli('alpha', 'settings', 'apply', JSON.stringify({ edit: create, review: creation.review })),
    ).rejects.toThrow(/Create shared Actions/);
    await expect(apply(shared.review)).rejects.toThrow(/Edit shared Actions/);
    await grant(/^Create shared Actions/);
    const prior = await callMcp('saul_preflight', {});
    expect(prior.actions?.some((a) => a.name === create.name)).toBe(false);
    const createPreview = await callMcp('saul_settings_preview', { edit: create });
    await expect(
      cli(
        'alpha',
        'settings',
        'apply',
        JSON.stringify({
          edit: { ...create, instructions: 'Unreviewed' },
          review: createPreview.review,
        }),
      ),
    ).rejects.toThrow(/changed/);
    const created = await callMcp('saul_settings_apply', {
      edit: create,
      review: createPreview.review,
    });
    expect(created.actionId).toBeTruthy();
    expect(await callMcp('saul_settings_read', { actionId: created.actionId })).toMatchObject({
      action: {
        scope: 'shared',
        template: '{{text}}',
        includeContext: false,
        instructions: create.instructions,
        target: { presetId: work.id },
      },
    });
    await expect(
      cli(
        'alpha',
        'settings',
        'apply',
        JSON.stringify({ edit: create, review: createPreview.review }),
      ),
    ).rejects.toThrow();
    const noEdit = await proposal();
    await expect(apply(noEdit.review)).rejects.toThrow(/Edit shared Actions/);
    await grant(/^Edit shared Actions/);
    const stale = await proposal();
    const local = { kind: 'responseLanguage', value: 'French' };
    const localProposal = await callMcp('saul_settings_preview', { edit: local });
    expect(
      (await callMcp('saul_settings_apply', { edit: local, review: localProposal.review })).saved,
    ).toBe(true);
    await expect(apply(stale.review)).rejects.toThrow(/changed/);
    const current = await proposal();
    await expect(
      apply(current.review, { ...edit, patch: { ...edit.patch, instructions: 'Changed' } }),
    ).rejects.toThrow(/changed/);
    expect(JSON.parse(await apply(current.review))).toMatchObject({ scope: 'shared', saved: true });
    await popup.reload();
    await settingsSection(popup, 'Preferences');
    await panel.locator('summary.preference-row').click();
    await panel.getByText('Permissions', { exact: true }).click();
    expect(await callMcp('saul_settings_read', { actionId })).toMatchObject({
      action: { target: { presetId: work.id }, instructions: edit.patch.instructions },
    });
    expect(await generations(worker)).toHaveLength(0);
    const source = await context.newPage();
    await source.goto(fixtureServer.origin + '/article#paired');
    const tabId = await worker.evaluate(
      async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)!.id!,
      source.url(),
    );
    const input = { tabId, expectedUrl: source.url(), actionId };
    const denied = () => cli('alpha', 'actions', 'preview', JSON.stringify(input));
    await expect(denied()).rejects.toThrow(/Run Actions/);
    await grant(/^Run Actions$/);
    await expect(panel.getByLabel('Run Actions', { exact: true })).toHaveAccessibleDescription(
      /charges may apply.*Calls/,
    );
    await expect(denied()).rejects.toThrow(/open articles/);
    await worker.evaluate(async (tabId) => {
      const entries = (await chrome.storage.local.get('saul_integrations_v1'))
        .saul_integrations_v1 as { entries: [{ id: string }] };
      await (globalThis as unknown as Relay).saulFixtureContextMenu(
        'saul-share-' + entries.entries[0].id,
        tabId,
      );
    }, tabId);
    await expect.poll(async () => (await shares('alpha')).length).toBe(1);
    const sharedPreview = await callMcp('saul_actions_preview', {
      shareId: (await shares('alpha'))[0]!.shareId,
      actionId,
    });
    const runArgs = ({ review, captureId }: ToolResults['saul_actions_preview']) => ({
      review,
      captureId,
      actionId,
    });
    expect(await generations(worker)).toHaveLength(0);
    const run = await callMcp('saul_actions_run', runArgs(sharedPreview));
    await expect
      .poll(() => callMcp('saul_actions_status', { runId: run.runId }))
      .toMatchObject({ status: 'completed', output: expect.stringContaining('lead') });
    const actionTrace = () => callMcp('saul_actions_traces', { runId: run.runId });
    expect((await actionTrace()).events).toContainEqual(
      expect.objectContaining({ runId: run.runId, kind: 'page.saved' }),
    );
    expect((await callMcp('saul_actions_traces', { runId: 'b'.repeat(64) })).events).toEqual([]);
    await callMcp('saul_actions_run', runArgs(sharedPreview));
    expect(await generations(worker)).toHaveLength(1);
    await grant(/^Read open articles/);
    await expect(
      cli('alpha', 'actions', 'run', JSON.stringify(runArgs(sharedPreview))),
    ).rejects.toThrow(/changed/);
    await grant(/^Read Library/);
    await grant(/^Organize Library/);
    if (reviewScreenshots) {
      await popup.bringToFront();
      await panel.getByText('Permissions', { exact: true }).click();
      await reviewShot(panel, 'integrations-agent-simple-light.png');
      await panel.getByText('Permissions', { exact: true }).click();
      for (const colorScheme of ['light', 'dark'] as const) {
        await popup.setViewportSize({ width: colorScheme === 'light' ? 390 : 1024, height: 850 });
        await popup.emulateMedia({ colorScheme });
        await expect.poll(() => panel.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy();
        await reviewShot(panel, 'integrations-permissions-' + colorScheme + '.png');
      }
    }
    const preview = await callMcp('saul_actions_preview', input);
    await expect(
      cli(
        'alpha',
        'actions',
        'run',
        JSON.stringify({ ...runArgs(preview), captureId: crypto.randomUUID() }),
      ),
    ).rejects.toThrow(/changed/);
    expect(await generations(worker)).toHaveLength(1);
    await source.close();
    await worker.evaluate(() => {
      (globalThis as unknown as { digestFixture: { hold: boolean } }).digestFixture.hold = true;
    });
    const started = await callMcp('saul_actions_run', runArgs(preview));
    await expect
      .poll(() => generations(worker))
      .toMatchObject([
        {},
        {
          model: work.model,
          systemPrompt: edit.patch.instructions,
          userPrompt: expect.stringContaining('Gradient descent'),
        },
      ]);
    expect((await callMcp('saul_actions_stop', { runId: started.runId })).status).toBe('cancelled');
    await grant(/^Run Actions$/, false);
    await expect(
      cli('alpha', 'actions', 'traces', JSON.stringify({ runId: run.runId })),
    ).rejects.toThrow(/Run Actions/);
    await expect(
      cli('alpha', 'actions', 'status', JSON.stringify({ runId: started.runId })),
    ).rejects.toThrow(/Run Actions/);
  } finally {
    link.child.kill();
    rmSync(home, { recursive: true, force: true });
  }
});
