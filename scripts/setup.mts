#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { writeFile, readdir, unlink, rmdir } from 'node:fs/promises';
import { errorCode } from '../apps/saul/shared/model/value.mts';
import { errorMessage } from '../apps/saul/native/transport.mts';
import { spawn } from 'node:child_process';
import { access, cp, lstat, mkdir, readFile, realpath, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import {
  installationPlan,
  verifyInstallation,
} from '../apps/saul/native/installation/installer.mts';
import { verifyArtifactTree, verifyBuildInfo } from './build-identity.mts';
import {
  nativeBuildCurrent,
  nativeBuildFingerprint,
} from '../apps/saul/scripts/native-build-state.mts';

interface SetupOptions {
  components?: string;
  removeSkill?: boolean;
  prepare?: boolean;
  skipBuild?: boolean;
  verify?: boolean;
  codex?: boolean;
  migrateLegacy?: boolean;
  extensionId?: string;
  installDir?: string;
  extensionDir?: string;
  updateExtension?: boolean;
  manifestDir?: string;
  applicationsDir?: string;
  dryRun?: boolean;
}
type Command = { command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv };

const root = fileURLToPath(new URL('../', import.meta.url));
const choices = ['extension', 'chatgpt', 'tabs', 'actions', 'ez', 'skill'];
export const help = `Selective setup (run from any directory)

  node scripts/setup.mts --components extension --dry-run
  node scripts/setup.mts --components extension,chatgpt --extension-id ID
  node scripts/setup.mts --components ez
  node scripts/setup.mts --components extension,chatgpt,tabs,ez --extension-id ID

Components:
  extension  Chrome extension; reading and history require the chatgpt helper
  chatgpt    Node helper for shared history, ChatGPT sign-in, inference and summaries
  tabs       Optional Node helper for external tab tools and native window names
  actions    Optional Node helper for custom Summarize actions
  ez         Independent native macOS app (no Node runtime dependency)
  skill      Install or update the saul-ez skill under ~/.agents/skills

Options:
  --remove-skill           Remove only an unchanged managed skill (--components skill)
  --dry-run                Show the complete plan without checks or writes
  --prepare                Install build dependencies and build selected artifacts only
  --skip-build             Install already prepared artifacts
  --verify                 Check installed artifacts only; no writes or live inference
  --extension-id ID         Actual 32-letter ID from chrome://extensions (helpers)
  --extension-dir DIR       Stable unpacked extension directory (defaults to ~/.saul/extension)
  --update-extension       Replace the bundle at an explicit existing --extension-dir
  --install-dir DIR         Helper installation root (defaults to ~/.saul)
  --manifest-dir DIR        Chrome NativeMessagingHosts override
  --applications-dir DIR    EZ installation directory (defaults to ~/Applications)
  --codex                   Explicitly register the tabs helper with Codex
  --migrate-legacy          Confirm the one-time disconnected helper migration window

Chrome loading/reloading remains a user action. --codex requires tabs.
Node 24/pinned pnpm build browser artifacts; Apple tools build EZ.
EZ installation requires its existing pinned signing identity; see docs/setup.md.
No credential migration, automatic sign-in, app launch, or background sync.`;

export function createPlan(
  options: SetupOptions,
  {
    repo = root,
    home = homedir(),
    platform = process.platform,
    node = process.execPath,
  }: { repo?: string; home?: string; platform?: string; node?: string } = {},
) {
  const components = [
    ...new Set(
      (options.components ?? '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
  if (
    options.removeSkill &&
    (components.join(',') !== 'skill' || options.prepare || options.verify || options.skipBuild)
  )
    throw Error('Use --remove-skill with --components skill alone.');
  if (!components.length || components.some((v) => !choices.includes(v)))
    throw new Error(`Select --components from ${choices.join(',')}.`);
  if (
    options.prepare &&
    (options.skipBuild || options.verify || options.codex || options.migrateLegacy)
  )
    throw new Error(
      '--prepare cannot combine with --skip-build, --verify, --codex or --migrate-legacy.',
    );
  if (options.verify && (options.skipBuild || options.codex || options.migrateLegacy))
    throw new Error('--verify cannot combine with --skip-build, --codex or --migrate-legacy.');
  if (options.migrateLegacy && !components.some((v) => ['tabs', 'chatgpt', 'actions'].includes(v)))
    throw new Error('--migrate-legacy requires a helper component.');
  if (options.codex && !components.includes('tabs'))
    throw new Error('--codex requires the tabs component.');
  if (
    options.updateExtension &&
    (!options.extensionDir ||
      !components.includes('extension') ||
      options.prepare ||
      options.verify)
  )
    throw new Error(
      '--update-extension requires an explicit --extension-dir and an extension install.',
    );
  if (components.includes('ez') && platform !== 'darwin')
    throw new Error('EZ requires macOS; select browser components on this platform.');
  const hasHelper = components.some((v) => ['chatgpt', 'tabs', 'actions'].includes(v));
  if (hasHelper && !options.prepare && !/^[a-p]{32}$/.test(options.extensionId ?? ''))
    throw new Error(
      'Helpers need --extension-id from chrome://extensions. Prepare/load the extension first.',
    );
  const browser = join(repo, 'apps/saul');
  const native = join(repo, 'apps/ez');
  const helperRoot = resolve(options.installDir ?? join(home, '.saul'));
  const extensionDir = resolve(options.extensionDir ?? join(helperRoot, 'extension'));
  const extensionPrefix = extensionDir.endsWith(sep) ? extensionDir : extensionDir + sep;
  const extensionSource = join(browser, '.output/chrome-mv3');
  // Refuse targets that would replace source, home, or the helper runtime tree.
  for (const protectedPath of [
    resolve(repo),
    home,
    helperRoot,
    join(helperRoot, 'bridge'),
    join(helperRoot, 'bin'),
    join(browser, '.output/chrome-mv3'),
  ]) {
    if (protectedPath === extensionDir || protectedPath.startsWith(extensionPrefix)) {
      // Read-only checks may inspect an established extension loaded from the
      // build output itself. This exception never authorizes installation there.
      if (options.verify && options.extensionDir && extensionDir === extensionSource) continue;
      throw new Error(
        'Extension destination must be a dedicated directory outside source and helper runtime.',
      );
    }
  }
  const applicationsDir = resolve(options.applicationsDir ?? join(home, 'Applications'));
  const hosts = components
    .filter((v) => ['chatgpt', 'tabs', 'actions'].includes(v))
    .map((component) => ({
      ...installationPlan({
        extensionId: options.extensionId ?? 'a'.repeat(32),
        installDir: helperRoot,
        manifestDir: options.manifestDir,
        platform,
        home,
        chatgpt: component === 'chatgpt',
        component: component as 'tabs' | 'chatgpt' | 'actions',
      }),
    }));
  const commands: Command[] = [];
  const add = (command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) =>
    commands.push({ command, args, cwd, env });
  if (!options.verify) {
    if (!options.skipBuild && components.some((v) => v !== 'ez' && v !== 'skill'))
      add('pnpm', ['install', '--frozen-lockfile'], repo);
    if (!options.skipBuild && components.includes('extension')) add('pnpm', ['build'], browser);
    else if (!options.skipBuild && hasHelper) add('pnpm', ['build:native'], browser);
    if (components.includes('ez')) {
      if (options.prepare) add('make', ['app'], native);
      else {
        if (options.skipBuild)
          throw new Error(
            'EZ uses its verified build/install transaction; --skip-build is for browser components only.',
          );
        add('make', ['install'], native, { EZ_APPLICATIONS_DIR: applicationsDir });
      }
    }
    if (!options.prepare) {
      if (hosts.length)
        add(
          node,
          [
            join(browser, '.build/native/install.mjs'),
            '--extension-id',
            options.extensionId!,
            '--install-dir',
            helperRoot,
            '--manifest-dir',
            dirname(hosts[0].manifestPath),
            '--components',
            hosts.map((host) => host.component).join(','),
            ...(options.migrateLegacy ? ['--migrate-legacy'] : []),
          ],
          browser,
        );
      if (options.codex)
        add(
          'codex',
          ['mcp', 'add', 'saul-tabs', '--', node, join(helperRoot, 'bridge/mcp.mjs')],
          repo,
        );
    }
  }
  return {
    mode: options.verify ? 'verify' : options.prepare ? 'prepare' : 'install',
    components,
    ...(components.includes('skill') && {
      skillRoot: join(home, '.agents', 'skills'),
      removeSkill: !!options.removeSkill,
    }),
    repo,
    browser,
    native,
    node,
    commands,
    hosts,
    extensionDir,
    updateExtension: Boolean(options.updateExtension),
    extensionSource,
    appSource: join(native, 'dist/EZ.app'),
    app: join(applicationsDir, 'EZ.app'),
    codex: Boolean(options.codex),
  };
}

export function runCommand(
  command: string,
  args: string[],
  {
    cwd,
    env = {},
    capture = false,
    input,
    trimOutput = true,
  }: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    capture?: boolean;
    input?: string;
    trimOutput?: boolean;
  } = {},
): Promise<string> {
  return new Promise((resolveResult, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      shell: false,
      stdio: [
        input === undefined ? (capture ? 'ignore' : 'inherit') : 'pipe',
        capture ? 'pipe' : 'inherit',
        capture ? 'pipe' : 'inherit',
      ],
    });
    let out = '';
    let err = '';
    child.stdout?.setEncoding('utf8').on('data', (value) => {
      out += value;
    });
    child.stderr?.setEncoding('utf8').on('data', (value) => {
      err += value;
    });
    child.once('error', reject);
    child.stdin?.on('error', reject);
    child.stdin?.end(input);
    child.once('close', (code) =>
      code === 0
        ? resolveResult(trimOutput ? out.trim() : out)
        : reject(new Error(`${command} failed (${code}). ${err.trim()}`)),
    );
  });
}

async function installedExtension(destination: string) {
  const entry = await lstat(destination);
  if (!entry.isDirectory() || (await realpath(destination)) !== destination)
    throw new Error('Select the real directory of the loaded extension.');
  const manifest = JSON.parse(await readFile(join(destination, 'manifest.json'), 'utf8'));
  if (manifest.manifest_version !== 3) throw new Error('Installed extension is not Chrome MV3.');
  const info = JSON.parse(await readFile(join(destination, 'build-info.json'), 'utf8'));
  if (info.app !== 'saul') throw new Error('The selected directory does not contain a Saul build.');
  return manifest;
}

export async function installExtension(source: string, destination: string, update = false) {
  const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
  if (manifest.manifest_version !== 3)
    throw new Error('Prepared artifact is not a Chrome MV3 extension.');
  await mkdir(dirname(destination), { recursive: true });
  const staging = `${destination}.setup`;
  try {
    await mkdir(staging);
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') throw error;
    throw new Error(`Extension setup is running or was interrupted. Inspect ${staging}.`, {
      cause: error,
    });
  }
  const bundle = join(staging, 'bundle');
  const backup = join(staging, 'previous');
  let restore = false;
  try {
    await cp(source, bundle, { recursive: true, errorOnExist: true });
    if (update) {
      const previous = await installedExtension(destination);
      if (previous.key !== manifest.key)
        throw new Error(
          'The extension manifest key changed. Keep the existing extension identity.',
        );
      await rename(destination, backup);
      restore = true;
    } else {
      try {
        await lstat(destination);
        throw new Error('Extension destination already exists. Use an explicit update.');
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') throw error;
      }
    }
    await rename(bundle, destination);
    restore = false;
  } finally {
    if (restore) await rename(backup, destination);
    await rm(staging, { recursive: true, force: true });
  }
}

async function skill(plan: ReturnType<typeof createPlan>) {
  const root = plan.skillRoot!;
  const source = join(plan.repo, '.agents/skills/saul-ez/SKILL.md');
  const body = await readFile(source);
  const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');
  if (plan.mode === 'prepare') return source;
  if (plan.mode === 'install' && !plan.removeSkill) await mkdir(root, { recursive: true });
  const base = await realpath(root);
  const dir = join(base, 'saul-ez');
  const file = join(dir, 'SKILL.md');
  const stamp = join(dir, '.installed-sha256');
  const existing = await lstat(dir).catch((error: unknown) => {
    if (errorCode(error) !== 'ENOENT') throw error;
    return null;
  });
  if (existing) {
    const stop = Error('Preserving unmanaged or edited saul-ez skill. Review ' + dir);
    if (!existing.isDirectory() || (await readdir(dir)).length !== 2) throw stop;
    for (const path of [file, stamp]) {
      const info = await lstat(path);
      if (!info.isFile() || info.nlink !== 1) throw stop;
    }
    const previous = await readFile(file);
    if (digest(previous) !== (await readFile(stamp, 'utf8'))) throw stop;
    if (plan.removeSkill) {
      await unlink(file);
      await unlink(stamp);
      await rmdir(dir);
      return dir;
    }
    if (previous.equals(body)) return dir;
    if (plan.mode === 'verify') throw Error('Update the installed saul-ez skill.');
  } else {
    if (plan.mode === 'verify' || plan.removeSkill)
      throw Error('No managed saul-ez skill installed.');
    await mkdir(dir);
  }
  await writeFile(file, body, { flag: existing ? 'w' : 'wx' });
  await writeFile(stamp, digest(body), { flag: existing ? 'w' : 'wx' });
  return dir;
}
export async function executePlan(
  plan: ReturnType<typeof createPlan>,
  { run = runCommand, log = console.log } = {},
) {
  if (plan.components.includes('skill')) {
    const path = await skill(plan);
    log(
      (plan.removeSkill
        ? 'Removed'
        : plan.mode === 'verify'
          ? 'Verified'
          : plan.mode === 'prepare'
            ? 'Prepared'
            : 'Installed') +
        ' saul-ez skill at ' +
        path,
    );
    if (plan.components.length === 1) return;
  }
  if (plan.mode === 'verify') {
    if (plan.components.includes('extension')) {
      const manifest = JSON.parse(await readFile(join(plan.extensionDir, 'manifest.json'), 'utf8'));
      if (manifest.manifest_version !== 3)
        throw new Error('Installed extension manifest is invalid.');
      const info = await verifyBuildInfo(
        join(plan.extensionSource, 'build-info.json'),
        plan.repo,
        'saul',
      );
      await verifyArtifactTree(plan.extensionSource, plan.extensionDir);
      log(
        `Saul ${info.version} · Build ${info.build.slice(0, 12)} matches the current prepared build.`,
      );
    }
    for (const host of plan.hosts) {
      const manifest = JSON.parse(await readFile(host.manifestPath, 'utf8'));
      if (
        manifest.name !== host.manifest.name ||
        !manifest.allowed_origins?.includes(host.manifest.allowed_origins[0])
      )
        throw new Error(`Host registration mismatch: ${host.component}`);
      if ((await realpath(manifest.path)) !== (await realpath(host.manifest.path)))
        throw new Error(`Host registration mismatch: ${host.component}`);
    }
    if (plan.hosts.length) {
      if (!(await nativeBuildCurrent(plan.browser, await nativeBuildFingerprint(plan.browser))))
        throw new Error(
          'Prepared helper build is absent or stale. Run build:native before verification.',
        );
      for (const host of plan.hosts)
        verifyInstallation(host.root, host.component as 'tabs' | 'chatgpt' | 'actions', {
          source: join(plan.browser, '.build/native'),
        });
    }
    if (plan.components.includes('ez')) {
      const info = await verifyBuildInfo(
        join(plan.appSource, 'Contents/Resources/build-info.json'),
        plan.repo,
        'ez',
      );
      await run('codesign', ['--verify', '--strict', plan.app], { cwd: plan.native });
      await verifyArtifactTree(plan.appSource, plan.app);
      log(
        `EZ ${info.version} · Build ${info.build.slice(0, 12)} matches the current prepared build.`,
      );
    }
    log(
      'Installed artifact checks passed. Browser connection, live OAuth/inference and running app versions were not tested.',
    );
    return;
  }
  // Check prerequisites before the first installation action.
  if (plan.mode === 'install' && plan.components.includes('extension')) {
    if (plan.updateExtension) await installedExtension(plan.extensionDir);
    else {
      try {
        await lstat(plan.extensionDir);
        throw new Error(
          'Extension destination already exists. Preserve the loaded path; setup will not replace it.',
        );
      } catch (error) {
        if (errorCode(error) !== 'ENOENT') throw error;
      }
    }
  }
  if (plan.components.some((v) => v !== 'ez' && v !== 'skill')) {
    const version = await run(plan.node, ['--version'], { capture: true });
    if (!version.startsWith('v24.')) throw new Error(`Use Node 24; found ${version}.`);
    if (plan.commands.some((c) => c.command === 'pnpm')) {
      const pkg = JSON.parse(await readFile(join(plan.repo, 'package.json'), 'utf8'));
      const pnpm = await run('pnpm', ['--version'], { capture: true });
      if (`pnpm@${pnpm}` !== pkg.packageManager)
        throw new Error(`Use ${pkg.packageManager}; found pnpm ${pnpm}.`);
    }
  }
  if (plan.components.includes('ez')) {
    await run('xcrun', ['--find', 'swift'], { capture: true });
    if (plan.mode === 'install') await access(join(plan.native, '.local/signing-identity'));
  }
  if (plan.codex) {
    const registrations = JSON.parse(
      await run('codex', ['mcp', 'list', '--json'], { capture: true }),
    );
    if (registrations.some((item: { name?: string }) => item.name === 'saul-tabs'))
      throw new Error(
        'saul-tabs is already registered. Omit --codex to preserve it; inspect it explicitly before changing registration.',
      );
  }
  for (const { command, args, cwd, env } of plan.commands) await run(command, args, { cwd, env });
  if (plan.components.includes('extension')) {
    if (plan.updateExtension) {
      await verifyBuildInfo(join(plan.extensionSource, 'build-info.json'), plan.repo, 'saul');
      await installExtension(plan.extensionSource, plan.extensionDir, true);
      log(
        `Saul updated at ${plan.extensionDir}. Reload it in chrome://extensions and refresh affected pages.`,
      );
    } else if (plan.mode === 'install') {
      await installExtension(plan.extensionSource, plan.extensionDir);
      log(`Saul copied to ${plan.extensionDir}. Load it in chrome://extensions.`);
    } else {
      log(`Saul built at ${plan.extensionSource}.`);
    }
  }
  if (plan.hosts.length && plan.mode === 'install')
    log(
      'Helpers installed. Enable the selected connection in Saul Settings. Helpers use the installation-time Node executable.',
    );
  if (plan.mode === 'prepare') log('Preparation complete; nothing was installed or registered.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let prompt;
  try {
    const { values } = parseArgs({
      options: {
        components: { type: 'string' },
        'remove-skill': { type: 'boolean' },
        'extension-id': { type: 'string' },
        'extension-dir': { type: 'string' },
        'update-extension': { type: 'boolean' },
        'install-dir': { type: 'string' },
        'manifest-dir': { type: 'string' },
        'applications-dir': { type: 'string' },
        'dry-run': { type: 'boolean' },
        prepare: { type: 'boolean' },
        'skip-build': { type: 'boolean' },
        verify: { type: 'boolean' },
        codex: { type: 'boolean' },
        'migrate-legacy': { type: 'boolean' },
        help: { type: 'boolean' },
      },
    });
    if (values.help) console.log(help);
    else {
      if (!values.components && process.stdin.isTTY && process.stdout.isTTY) {
        console.log(help);
        prompt = createInterface({ input: process.stdin, output: process.stdout });
        values.components = await prompt.question('Components (comma-separated): ');
      }
      const options = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
          value,
        ]),
      );
      const plan = createPlan(options);
      if (options.dryRun) console.log(JSON.stringify(plan, null, 2));
      else await executePlan(plan);
    }
  } catch (error) {
    console.error(`Setup stopped: ${errorMessage(error)}`);
    process.exitCode = 1;
  } finally {
    prompt?.close();
  }
}
