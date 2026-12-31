import type { ToolName, ToolArgs } from '../../shared/protocol/protocol.mts';
import { validateToolResult } from '../../shared/protocol/results.mts';
import { expect } from './fixtures.ts';
import type { FrameLocator, Page } from '@playwright/test';
import { execFile, execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { BOARD_URI } from '../../.build/native/board-resource.mjs';
import { createBoardService } from '../../native/board-service.mts';
import { createWorkspace } from '../../native/workspace.mts';
import {
  createWindowNames,
  withWindowNames,
  type WindowNames,
} from '../../native/window-names.mts';
import type { TabSnapshot } from '../../shared/protocol/protocol.mts';
import type { ExtensionSandbox, FixtureServer } from './support.ts';

const hostBundle = build({
  entryPoints: [fileURLToPath(new URL('./mcp-host.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  logLevel: 'silent',
}).then((result) => result.outputFiles[0]!.text);
const execute = promisify(execFile);
const deliveredWindowNames = fileURLToPath(
  new URL('../../.build/native/window-names.jxa', import.meta.url),
);

function deliveredBoard(logRoot: string) {
  const output = execFileSync(process.execPath, [resolve('.build/native/mcp.mjs')], {
    input:
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'resources/read',
        params: { uri: BOARD_URI },
      }) + '\n',
    encoding: 'utf8',
    env: { ...process.env, MCP_APP_LOG_ROOT: logRoot },
    maxBuffer: 4 * 1024 * 1024,
    timeout: 10000,
  });
  const reply = JSON.parse(output);
  if (reply.error) throw new Error(reply.error.message);
  return reply.result.contents[0].text as string;
}

export async function matchWorkspaceWindow(host: Page) {
  // Attaching fixture tabs can reset the native window to the context's default
  // size. Opaque frames then miss real input outside that smaller hit-test area,
  // even though screenshots use the page's larger emulated viewport.
  const viewport = host.viewportSize();
  if (!viewport) throw new Error('Workspace input requires a fixed test viewport.');
  const session = await host.context().newCDPSession(host);
  try {
    const { windowId } = await session.send('Browser.getWindowForTarget');
    await session.send('Browser.setWindowBounds', {
      windowId,
      bounds: { left: 0, top: 0, ...viewport },
    });
  } finally {
    await session.detach();
  }
}

export function workspaceCapture(host: Page, ui: FrameLocator) {
  return {
    async screenshot({ path }: { path: string }) {
      // Expand the fixture frame for an uncropped capture; do not alter app styles or controls.
      const height = await ui.locator('body').evaluate(() => {
        window.scrollTo(0, 0);
        return document.documentElement.scrollHeight;
      });
      const frame = host.locator('iframe');
      const viewport = host.viewportSize();
      const originalHeight = await frame.evaluate((node, height) => {
        const original = node.style.height;
        node.style.height = `${height}px`;
        return original;
      }, height);
      let expanded = false;
      try {
        // Chrome can leave the bottom of an offscreen opaque iframe unpainted
        // even in a full-page screenshot. Bring the whole frame into view.
        const pageHeight = await host.evaluate(() => document.documentElement.scrollHeight);
        if (viewport && pageHeight > viewport.height) {
          await host.setViewportSize({ ...viewport, height: pageHeight });
          expanded = true;
          await expect(frame).toBeInViewport({ ratio: 1 });
        }
        await ui.locator('body').evaluate(() => window.scrollTo(0, 0));
        await host.evaluate(() => window.scrollTo(0, 0));
        await host.screenshot({ path, fullPage: true });
      } finally {
        if (expanded && viewport) await host.setViewportSize(viewport);
        await frame.evaluate((node, original) => {
          node.style.height = original;
        }, originalHeight);
      }
    },
  };
}

export async function workspaceInputGeometry(host: Page, ui: FrameLocator) {
  const session = await host.context().newCDPSession(host);
  try {
    return {
      window: await session.send('Browser.getWindowForTarget'),
      host: await host.evaluate(() => ({
        innerWidth,
        innerHeight,
        outerWidth,
        outerHeight,
        screenWidth: screen.width,
        screenHeight: screen.height,
      })),
      iframe: await host.locator('iframe').boundingBox(),
      control: await ui.locator('#apply').evaluate((control) => {
        const rect = control.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return {
          rect: rect.toJSON(),
          hit: hit ? `${hit.tagName}#${hit.id}` : null,
          disabled: (control as HTMLButtonElement).disabled,
        };
      }),
    };
  } finally {
    await session.detach();
  }
}

// Keep pointer dispatch and SDK dispatch separately observable when a real click
// fails in an opaque iframe. This listener never changes focus or event handling.
export async function observeWorkspaceInput(ui: FrameLocator) {
  await ui.locator('body').evaluate((body) => {
    const events: { type: string; target: string; x: number; y: number }[] = [];
    const documentWithEvents = body.ownerDocument as Document & {
      boardInputEvents?: typeof events;
    };
    documentWithEvents.boardInputEvents = events;
    for (const type of ['pointerdown', 'pointerup', 'click'])
      body.addEventListener(
        type,
        (event) => {
          const pointer = event as MouseEvent;
          const target =
            event.target instanceof Element
              ? event.target.closest('button') || event.target
              : undefined;
          events.push({
            type,
            target: target
              ? `${target.tagName}#${target.id}: ${target.textContent?.slice(0, 80)}`
              : 'unknown',
            x: pointer.clientX,
            y: pointer.clientY,
          });
          if (events.length > 12) events.shift();
        },
        true,
      );
  });
  return () =>
    ui
      .locator('body')
      .evaluate(
        (body) =>
          (body.ownerDocument as Document & { boardInputEvents?: unknown[] }).boardInputEvents,
      );
}

export async function openWorkspace(
  sandbox: ExtensionSandbox,
  fixtureServer: FixtureServer,
  proposalDelay = 0,
  nativeNaming = false,
) {
  const { context, popup, worker } = await sandbox.launch();
  const article = await context.newPage();
  await article.goto(fixtureServer.origin + '/article');
  await article.evaluate(() => {
    document.title = '<img src=x onerror=alert(1)> Research';
  });
  const reader = await context.newPage();
  await reader.goto(fixtureServer.origin + '/long');
  const host = await context.newPage();
  const session = 'a'.repeat(16);
  const rawCall = async (name: string, args: Record<string, unknown> = {}) => {
    if (name === 'saul_sessions')
      return {
        sessions: [{ session, extensionId: 'b'.repeat(32), pid: 1, connectedAt: 'fixture' }],
      };
    const params = { ...args };
    delete params.session;
    return popup.evaluate(
      async ({ name, params }) => {
        if (
          ['saul_tabs_edit', 'saul_tabs_undo', 'saul_summary_open', 'saul_summary_status'].includes(
            name,
          )
        ) {
          const reply = await chrome.runtime.sendMessage({
            type: 'WORKSPACE_TABS',
            action: 'command',
            method: name,
            args: params,
          });
          if (!reply.success) throw new Error(reply.error);
          return reply.result;
        }
        const fixture = await import(
          /* @vite-ignore */ chrome.runtime.getURL('browser-tools-fixture.js')
        );
        return fixture.handleTabCall(name, params);
      },
      { name, params },
    );
  };
  let names: WindowNames | undefined;
  if (nativeNaming) {
    const cdp = await context.browser()!.newBrowserCDPSession();
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    const browserPid = processInfo.find((p) => p.type === 'browser')!.id;
    await cdp.detach();
    names = createWindowNames({
      browserPid,
      // This fixture imports the Node source; the JXA script is emitted with the helper.
      execFile: (file, args, options) =>
        execute(
          file,
          file === '/usr/bin/osascript'
            ? [...args.slice(0, 2), deliveredWindowNames, ...args.slice(3)]
            : args,
          { ...options, encoding: 'utf8' },
        ),
    });
    const before = (await rawCall('saul_tabs_list')) as TabSnapshot;
    const native = await names.read(before);
    if (native.status !== 'available')
      throw new Error(native.message || `Native naming ${native.status}`);
    await names.apply(before, [
      { windowId: before.windows[0]!.id, title: 'Native imported reading' },
    ]);
  }
  const decorated = names ? withWindowNames(rawCall, names) : rawCall;
  const call = async <K extends ToolName>(name: K, args?: ToolArgs[K]) =>
    validateToolResult(
      name,
      await (name === 'saul_sessions' ? rawCall(name, { ...args }) : decorated(name, { ...args })),
    );
  const workspace = createWorkspace({ call });
  const service = createBoardService({
    workspace,
    resourceUri: BOARD_URI,
    logRoot: sandbox.diagnosticsRoot,
  });
  const messages: unknown[] = [];
  const workspaceCalls: string[] = [];
  const pending = new Set<Promise<unknown>>();
  sandbox.drainOnBrowserClose(async () => {
    // The browser has stopped admitting requests, but Node callbacks can
    // still write diagnostics after their initiating page has closed.
    await Promise.allSettled(pending);
  });
  await host.exposeFunction('workspaceCall', (name: string, args: unknown) => {
    const request = (async () => {
      workspaceCalls.push(name);
      if (name === 'saul_workspace_propose' && proposalDelay)
        await new Promise((resolve) => setTimeout(resolve, proposalDelay));
      return service.call(name, args);
    })();
    pending.add(request);
    void request.then(
      () => pending.delete(request),
      () => pending.delete(request),
    );
    return request;
  });
  await host.exposeFunction('recordMessage', (message: unknown) => {
    messages.push(message);
  });
  const html = deliveredBoard(sandbox.diagnosticsRoot);
  await host.route('**/saul-app', (route) =>
    route.fulfill({
      contentType: 'text/html',
      headers: {
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; frame-src 'self'",
      },
      body: '<!doctype html><title>MCP App host fixture</title><iframe title="Saul workspace" sandbox="allow-scripts" style="width:100%;height:900px;border:0"></iframe>',
    }),
  );
  await host.goto(fixtureServer.origin + '/saul-app');
  await host.addScriptTag({ content: await hostBundle });
  await host.evaluate(() => window.fixtureHost.connect());
  await host.locator('iframe').evaluate((iframe, content) => {
    (iframe as HTMLIFrameElement).srcdoc = content;
  }, html);
  const ui = host.frameLocator('iframe');
  await expect(ui.getByRole('heading', { name: 'Tab board', exact: true })).toBeVisible();
  await expect(ui.locator('.tab-title').filter({ hasText: /^Research$/ })).toHaveCount(1);
  await expect(ui.locator('#board')).not.toContainText('<img src=x onerror=alert(1)>');
  await expect(ui.locator('#board img')).toHaveCount(0);
  return {
    ui,
    worker,
    host,
    context,
    popup,
    call,
    rawCall,
    names,
    workspace,
    session,
    messages,
    workspaceCalls,
    service,
    article,
    reader,
  };
}
