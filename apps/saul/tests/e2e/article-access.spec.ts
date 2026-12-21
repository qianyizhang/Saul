import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Worker } from '@playwright/test';
import { nativeDecoder, encodeNative } from '../../native/transport.mts';
import { test, expect } from './fixtures';
import { settingsSection } from './driver';
import { reviewScreenshots } from './artifacts';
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
test('paired CLI and MCP read an immutable article, isolate shares and stop on revoke', async ({
  sandbox,
  fixtureServer,
}, info) => {
  test.setTimeout(90000);
  const { worker, popup, context } = await sandbox.launch();
  const home = mkdtempSync('/tmp/saul-pair-');
  const env = {
    ...process.env,
    HOME: home,
    SAUL_RUNTIME_DIR: join(home, 'run'),
    MCP_APP_LOG_ROOT: join(home, 'logs'),
  };
  let link = await connect(worker, env);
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
  try {
    const article = await context.newPage();
    const target = fixtureServer.origin + '/member-article';
    await article.route(target, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: (await route.request().allHeaders()).cookie?.includes('fixture=member')
          ? '<title>Member article</title><article>Signed-in reader</article>'
          : '<article>Public teaser</article>',
      }),
    );
    await context.addCookies([
      { url: fixtureServer.origin, name: 'fixture', value: 'member', httpOnly: true },
    ]);
    await article.goto(target);
    await expect(article.locator('article')).toHaveText('Signed-in reader');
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
    await popup.getByText('Integrations', { exact: true }).click();
    const panel = popup.getByRole('region', { name: 'Agent access' });
    await panel.getByText('Pair an integration', { exact: true }).click();
    for (const name of ['alpha', 'beta']) {
      const code = await cli(name, 'pair', name);
      expect(code).toBe(await cli(name, 'pair', name));
      expect(statSync(join(home, '.saul', 'integrations', name + '.pem')).mode & 0o777).toBe(0o600);
      await panel.getByLabel('Public pairing code').fill(code);
      await panel.getByRole('button', { name: 'Pair for sharing' }).click();
      await expect(panel.getByRole('checkbox', { name, exact: true })).toBeChecked();
    }
    await link.start();
    await expect(
      link.relay({ id: 'test', method: 'saul_tabs_list', params: {} }),
    ).resolves.toHaveProperty('error');
    await expect(cli('beta', 'tabs', 'list')).rejects.toThrow(/not allowed/);
    const allow = panel.getByLabel('Read open articles').first();
    await allow.click();
    await expect(allow).toBeChecked();
    const inventory = async () =>
      (JSON.parse(await cli('alpha', 'tabs', 'list')) as ToolResults['saul_tabs_list']).tabs.find(
        (t) => t.url === article.url(),
      )!;
    const tab = await inventory();
    expect(tab.documentId).toBeTruthy();
    const ref = { tabId: tab.id, expectedUrl: tab.url, documentId: tab.documentId };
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
    await article.reload();
    await expect(read('alpha', ref)).rejects.toThrow(/changed/);
    // Frozen content must survive a tab switch, reload and close. An unrelated
    // longer hidden root must never substitute for a shorter visible teaser.
    const fresh = await inventory();
    const next = { ...ref, documentId: fresh.documentId };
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
    expect((await read('alpha', next)).text).toBe(teaser);
    await article.evaluate(() => {
      document.querySelector('article')!.textContent = 'a'.repeat(119999) + '🎨tail';
    });
    let long = await read('alpha', next);
    expect(long.truncated).toBe(true);
    let count = long.text.length;
    while (long.cursor) {
      long = await read('alpha', { cursor: long.cursor });
      count += long.text.length;
    }
    expect(count).toBe(119999);
    await article.close();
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
        params: { name: 'saul_document_read', arguments: { shareId: share!.shareId } },
      }) + '\n',
    );
    const shared = JSON.parse(await output).result.structuredContent;
    expect(shared.text).toBe(first.text);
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
    if (reviewScreenshots)
      await popup.screenshot({ path: info.outputPath('agent-access.png'), fullPage: true });
    await panel.getByRole('button', { name: 'Stop sharing' }).click();
    await expect.poll(async () => (await shares('alpha')).length).toBe(0);
    await expect(read('alpha', { cursor: shared.cursor })).rejects.toThrow(/expired/);
    const alpha = panel.getByLabel('alpha', { exact: true });
    await alpha.click();
    await expect(alpha).not.toBeChecked();
    await expect(read('alpha', { cursor: first.cursor })).rejects.toThrow(/enable it/);
    await alpha.click();
    await expect(alpha).toBeChecked();
    await expect(read('alpha', { cursor: first.cursor })).rejects.toThrow(/expired/);
    await panel.getByText('Manage pairing').first().click();
    await panel.getByText('Revoke pairing').first().click();
    await expect(panel.getByLabel('alpha', { exact: true })).toHaveCount(0);
    await expect(shares('alpha')).rejects.toThrow(/enable it/);
    expect(await shares('beta')).toEqual([]);
    await panel.getByLabel('Public pairing code').fill(await cli('alpha', 'pair', 'alpha'));
    await panel.getByRole('button', { name: 'Pair for sharing' }).click();
    await expect(alpha).toBeChecked();
    await expect(read('alpha', { cursor: first.cursor })).rejects.toThrow(/expired/);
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
