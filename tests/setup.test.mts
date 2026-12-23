import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPlan, executePlan, installExtension, runCommand } from '../scripts/setup.mts';
import { appSourceFingerprint, createBuildInfo } from '../scripts/build-identity.mts';

const environment = {
  repo: '/fixture/repo',
  home: '/fixture/home',
  platform: 'darwin',
  node: '/fixture/node',
};
const id = 'a'.repeat(32);

test('make -n prints installer commands without executing them', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-install-make-'));
  try {
    const bin = join(dir, 'bin');
    const invoked = join(dir, 'node-was-called');
    await mkdir(bin);
    await cp(new URL('../Makefile', import.meta.url), join(dir, 'Makefile'));
    await writeFile(join(bin, 'node'), '#!/bin/sh\ntouch "$SAUL_INSTALL_MARKER"\n', {
      mode: 0o700,
    });
    execFileSync('make', ['-n', 'install', 'APP=saul'], {
      cwd: dir,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SAUL_INSTALL_MARKER: invoked },
    });
    await assert.rejects(readFile(invoked), { code: 'ENOENT' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an explicit extension update keeps the load path and rejects identity changes', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'workspace-extension-update-')));
  try {
    const source = join(dir, 'source');
    const target = join(dir, 'target');
    await mkdir(source);
    const manifest = (key: string) => JSON.stringify({ manifest_version: 3, key });
    await writeFile(join(source, 'manifest.json'), manifest('existing-key'));
    await writeFile(join(source, 'build-info.json'), '{"app":"saul"}');
    await writeFile(join(source, 'old.js'), 'original');
    await installExtension(source, target);
    await rm(join(source, 'old.js'));
    await writeFile(join(source, 'new.js'), 'updated');
    await installExtension(source, target, true);
    assert.equal(await readFile(join(target, 'new.js'), 'utf8'), 'updated');
    await assert.rejects(readFile(join(target, 'old.js')), { code: 'ENOENT' });

    await writeFile(join(source, 'manifest.json'), manifest('different-key'));
    await assert.rejects(installExtension(source, target, true), /manifest key changed/);
    assert.equal(await readFile(join(target, 'manifest.json'), 'utf8'), manifest('existing-key'));
    const alias = join(dir, 'alias');
    await symlink(target, alias);
    await assert.rejects(installExtension(source, alias, true), /real directory/);
    assert.throws(
      () => createPlan({ components: 'extension', updateExtension: true }, environment),
      /explicit --extension-dir/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('extension, helpers and native app are independently selectable; Codex is explicit', () => {
  const extension = createPlan({ components: 'extension' }, environment);
  assert.deepEqual(extension.components, ['extension']);
  assert.deepEqual(
    extension.commands.map((c) => c.command),
    ['pnpm', 'pnpm'],
  );
  assert.equal(extension.hosts.length, 0);
  const native = createPlan({ components: 'ez' }, environment);
  assert.deepEqual(
    native.commands.map((c) => c.command),
    ['make'],
  );
  assert.equal(native.commands[0].env.EZ_APPLICATIONS_DIR, '/fixture/home/Applications');
  const helpers = createPlan(
    { components: 'chatgpt,tabs', extensionId: id, skipBuild: true },
    environment,
  );
  assert.equal(helpers.commands.length, 1);
  assert.equal(helpers.hosts[0].manifest.name, 'com.saul.chatgpt');
  assert.equal(helpers.hosts[1].manifest.name, 'com.saul.tabs');
  assert(!helpers.commands.some((c) => c.command === 'codex'));
  const connected = createPlan({ components: 'tabs', extensionId: id, codex: true }, environment);
  assert.equal(connected.commands.at(-1)!.command, 'codex');
});

test('unsupported combinations and missing helper identity fail before execution', () => {
  for (const options of [
    { components: 'unknown' },
    { components: 'tabs' },
    { components: 'extension', codex: true },
    { components: 'ez', skipBuild: true },
    { components: 'extension', prepare: true, verify: true },
    { components: 'extension', extensionDir: '/fixture/home' },
    { components: 'extension', extensionDir: '/', updateExtension: true },
  ])
    assert.throws(() => createPlan(options, environment));
  assert.throws(() => createPlan({ components: 'ez' }, { ...environment, platform: 'linux' }));
  assert.doesNotThrow(() =>
    createPlan({ components: 'extension' }, { ...environment, platform: 'linux' }),
  );
});

test('custom actions are an independent third helper selection with their own registration', () => {
  const plan = createPlan({ components: 'actions', extensionId: id, skipBuild: true }, environment);
  assert.equal(plan.hosts.length, 1);
  assert.equal(plan.hosts[0].component, 'actions');
  assert.equal(plan.hosts[0].manifest.name, 'com.saul.actions');
  assert.equal(plan.hosts[0].manifest.path, '/fixture/home/.saul/bin/saul-action-host');
  assert(plan.commands[0].args.includes('actions'));
  assert(!plan.commands.some((c) => c.command === 'codex'));
  assert.throws(() => createPlan({ components: 'actions' }, environment));
});

test('prepare builds without installing or registering; verification has no install commands', () => {
  const plan = createPlan({ components: 'extension,chatgpt,tabs,ez', prepare: true }, environment);
  assert.deepEqual(
    plan.commands.map((c) => [c.command, c.args[0]]),
    [
      ['pnpm', 'install'],
      ['pnpm', 'build'],
      ['make', 'app'],
    ],
  );
  assert.equal(
    createPlan({ components: 'extension,ez', verify: true }, environment).commands.length,
    0,
  );
});

test('tab preparation builds the board and both helpers share one activation transaction', () => {
  const prepared = createPlan({ components: 'tabs', prepare: true }, environment);
  assert.deepEqual(
    prepared.commands.map((c) => [c.command, c.args[0]]),
    [
      ['pnpm', 'install'],
      ['pnpm', 'build:native'],
    ],
  );
  const migration = createPlan(
    { components: 'chatgpt,tabs', extensionId: id, migrateLegacy: true, skipBuild: true },
    environment,
  );
  assert.equal(migration.commands.length, 1);
  assert(migration.commands[0].args.includes('chatgpt,tabs'));
  assert(migration.commands[0].args.includes('--migrate-legacy'));
  assert.throws(() =>
    createPlan({ components: 'tabs', prepare: true, migrateLegacy: true }, environment),
  );
  assert.throws(() => createPlan({ components: 'extension', migrateLegacy: true }, environment));
});

test('extension copy retains bytes, verifies artifact, and refuses to replace existing data or symlinks', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'workspace-install-')));
  try {
    const source = join(dir, 'apps/saul/.output/chrome-mv3');
    const target = join(dir, 'installed');
    await mkdir(source, { recursive: true });
    await writeFile(join(dir, 'apps/saul/build-inputs.json'), '["input"]');
    await writeFile(join(dir, 'input'), 'source');
    await writeFile(join(source, 'manifest.json'), JSON.stringify({ manifest_version: 3 }));
    await writeFile(join(source, 'payload'), 'fixture');
    await writeFile(
      join(source, 'build-info.json'),
      JSON.stringify(
        createBuildInfo('saul', '0.0.0', await appSourceFingerprint(dir, 'saul'), 'fixture'),
      ),
    );
    await installExtension(source, target);
    assert.equal(await readFile(join(target, 'payload'), 'utf8'), 'fixture');
    await assert.rejects(installExtension(source, target), /already exists/);
    const alias = join(dir, 'alias');
    await symlink(target, alias);
    await assert.rejects(installExtension(source, alias), /already exists/);
    const plan = createPlan(
      { components: 'extension', extensionDir: target, verify: true },
      { ...environment, repo: dir, home: join(dir, 'home') },
    );
    await executePlan(plan, {
      log() {},
      run() {
        throw new Error('Verification must not execute installers');
      },
    });
    const loadedBuild = createPlan(
      { components: 'extension', extensionDir: source, verify: true },
      { ...environment, repo: dir, home: join(dir, 'home') },
    );
    await executePlan(loadedBuild, {
      log() {},
      run: async () => {
        throw new Error('Read-only verification must not run installers');
      },
    });
    assert.throws(
      () =>
        createPlan(
          { components: 'extension', extensionDir: source },
          { ...environment, repo: dir, home: join(dir, 'home') },
        ),
      /outside source/,
    );
    const verify = () =>
      executePlan(plan, {
        log() {},
        run: async () => {
          throw new Error('Verification must not execute installers');
        },
      });
    await writeFile(join(target, 'payload'), 'changed');
    await assert.rejects(verify(), /differs.*payload/);
    await cp(join(source, 'payload'), join(target, 'payload'));
    await rm(join(target, 'payload'));
    await assert.rejects(verify(), /differs.*payload/);
    await cp(join(source, 'payload'), join(target, 'payload'));
    await writeFile(join(target, 'extra'), 'unexpected');
    await assert.rejects(verify(), /differs.*extra/);
    await rm(join(target, 'extra'));
    await writeFile(join(dir, 'input'), 'edited after building');
    await assert.rejects(verify(), /build is stale/);
    const update = createPlan(
      { components: 'extension', extensionDir: target, updateExtension: true, skipBuild: true },
      { ...environment, repo: dir, home: join(dir, 'home') },
    );
    await assert.rejects(
      executePlan(update, { run: async () => 'v24.0.0', log() {} }),
      /build is stale/,
    );
    assert.equal(await readFile(join(target, 'payload'), 'utf8'), 'fixture');
    await writeFile(join(source, 'manifest.json'), '{}');
    await assert.rejects(installExtension(source, join(dir, 'bad')), /not a Chrome MV3/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('native verification requires both a valid signature and the current prepared payload', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-native-verify-'));
  try {
    const source = join(dir, 'apps/ez/dist/EZ.app');
    const applications = join(dir, 'Applications');
    await mkdir(join(source, 'Contents/Resources'), { recursive: true });
    await writeFile(join(dir, 'apps/ez/build-inputs.json'), '["source"]');
    await writeFile(join(dir, 'source'), 'current');
    await writeFile(
      join(source, 'Contents/Resources/build-info.json'),
      JSON.stringify(
        createBuildInfo('ez', '0.1.0', await appSourceFingerprint(dir, 'ez'), 'fixture'),
      ),
    );
    await writeFile(join(source, 'Contents/executable'), 'new');
    await mkdir(applications);
    await cp(source, join(applications, 'EZ.app'), { recursive: true });
    const plan = createPlan(
      { components: 'ez', verify: true, applicationsDir: applications },
      { ...environment, repo: dir },
    );
    const calls: string[] = [];
    const run = async (command: string) => {
      calls.push(command);
      return '';
    };
    await executePlan(plan, { run, log() {} });
    assert.deepEqual(calls, ['codesign']);
    await writeFile(join(plan.app, 'Contents/executable'), 'old but signed');
    await assert.rejects(executePlan(plan, { run, log() {} }), /differs.*executable/);
    await writeFile(join(dir, 'source'), 'edited after building');
    await assert.rejects(executePlan(plan, { run, log() {} }), /build is stale/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('missing prerequisites and an existing Codex registration stop before installation', async () => {
  const plan = createPlan(
    { components: 'tabs', extensionId: id, skipBuild: true, codex: true },
    environment,
  );
  const calls: [string, string[]][] = [];
  await assert.rejects(
    executePlan(plan, {
      log() {},
      run: async (command, args) => {
        calls.push([command, args]);
        return command === '/fixture/node' ? 'v24.21.0' : '[{"name":"saul-tabs"}]';
      },
    }),
    /already registered/,
  );
  assert.equal(calls.length, 2);
  await assert.rejects(executePlan(plan, { log() {}, run: async () => 'v25.0.0' }), /Use Node 24/);
});

test('helper registration verification rejects mismatched extension identity without executing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-host-'));
  try {
    const plan = createPlan(
      {
        components: 'chatgpt',
        extensionId: id,
        verify: true,
        installDir: join(dir, 'runtime'),
        manifestDir: dir,
      },
      environment,
    );
    await writeFile(
      plan.hosts[0].manifestPath,
      JSON.stringify({ ...plan.hosts[0].manifest, allowed_origins: [] }),
    );
    await assert.rejects(
      executePlan(plan, {
        log() {},
        run() {
          throw new Error('Must not run');
        },
      }),
      /registration mismatch/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an existing extension destination stops the whole install before other components change', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-existing-'));
  try {
    const plan = createPlan(
      { components: 'extension,chatgpt,ez', extensionId: id, extensionDir: dir },
      environment,
    );
    await assert.rejects(
      executePlan(plan, {
        log() {},
        run() {
          throw new Error('No command should run before destination validation');
        },
      }),
      /destination already exists/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('helper installation preserves argument boundaries and stops before Codex registration on failure', async () => {
  const plan = createPlan(
    {
      components: 'chatgpt,tabs',
      extensionId: id,
      skipBuild: true,
      codex: true,
      installDir: "/fixture/Saul's files",
      manifestDir: '/fixture/Native Hosts',
    },
    { ...environment, node: '/node with spaces/node' },
  );
  const calls: [string, string[]][] = [];
  await assert.rejects(
    executePlan(plan, {
      log() {},
      run: async (command, args) => {
        calls.push([command, args]);
        if (args[0] === '--version') return 'v24.21.0';
        if (command === 'codex') return '[]';
        assert(args.includes("/fixture/Saul's files"));
        assert(args.includes('/fixture/Native Hosts'));
        throw new Error('Installer refused conflict');
      },
    }),
    /Installer refused conflict/,
  );
  assert.equal(calls.filter(([command]) => command === '/node with spaces/node').length, 2);
  assert(!calls.some(([command, args]) => command === 'codex' && args[1] === 'add'));
});

test('EZ installation invokes only the native installer and preserves the chosen application directory', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'workspace-native-'));
  try {
    await mkdir(join(repo, 'apps/ez/.local'), { recursive: true });
    await writeFile(join(repo, 'apps/ez/.local/signing-identity'), 'fixture');
    const plan = createPlan(
      { components: 'ez', applicationsDir: join(repo, 'My Applications') },
      { ...environment, repo },
    );
    const calls: [string, string[]][] = [];
    await executePlan(plan, {
      log() {},
      run: async (command, args, options) => {
        calls.push([command, args]);
        if (command === 'make') {
          assert.deepEqual(args, ['install']);
          assert.equal(options?.cwd, join(repo, 'apps/ez'));
          assert.equal(options?.env?.EZ_APPLICATIONS_DIR, join(repo, 'My Applications'));
        }
        return '';
      },
    });
    assert.deepEqual(
      calls.map(([command]) => command),
      ['xcrun', 'make'],
    );
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});

test('wrong pnpm and missing native signing setup fail before any install command', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'workspace-prerequisite-'));
  try {
    await writeFile(join(repo, 'package.json'), JSON.stringify({ packageManager: 'pnpm@11.0.3' }));
    const calls: [string, string[]][] = [];
    const run: typeof runCommand = async (command, args) => {
      calls.push([command, args]);
      return command === 'pnpm' ? '10.0.0' : 'v24.21.0';
    };
    await assert.rejects(
      executePlan(
        createPlan({ components: 'extension', prepare: true }, { ...environment, repo }),
        { run, log() {} },
      ),
      /pnpm@11.0.3/,
    );
    assert(calls.every(([, args]) => args[0] === '--version'));
    calls.length = 0;
    await assert.rejects(
      executePlan(createPlan({ components: 'ez' }, { ...environment, repo }), { run, log() {} }),
      /ENOENT/,
    );
    assert.deepEqual(
      calls.map(([command]) => command),
      ['xcrun'],
    );
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});

test('the CLI dry run needs no executable on PATH and creates no installation directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'workspace-dry-run-'));
  try {
    const destination = join(directory, 'not-created');
    const output = execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL('../scripts/setup.mts', import.meta.url)),
        '--components',
        'extension',
        '--extension-dir',
        destination,
        '--dry-run',
      ],
      { encoding: 'utf8', env: { ...process.env, PATH: '' } },
    );
    assert.equal(JSON.parse(output).extensionDir, destination);
    await assert.rejects(readFile(join(destination, 'manifest.json')), { code: 'ENOENT' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('subprocess execution preserves literal arguments and rejects unsuccessful commands', async () => {
  const values = ['two words', "a'quote", '$literal'];
  const output = await runCommand(
    process.execPath,
    ['-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', '--', ...values],
    { capture: true },
  );
  assert.deepEqual(JSON.parse(output), values);
  await assert.rejects(
    runCommand(process.execPath, ['-e', 'process.stderr.write("fixture error"); process.exit(3)'], {
      capture: true,
    }),
    /failed \(3\).*fixture error/,
  );
});

test('skill-only setup follows the skills root, checks ownership on update and removal and leaves sibling skills alone', async () => {
  const repo = await mkdtemp(join(tmpdir(), 'skill-setup-'));
  try {
    const home = join(repo, 'home');
    const root = join(home, '.mirasim', 'skills');
    await mkdir(root, { recursive: true });
    await mkdir(join(home, '.agents'));
    await symlink(root, join(home, '.agents', 'skills'));
    const source = join(repo, '.agents', 'skills', 'saul-ez');
    await mkdir(source, { recursive: true });
    await writeFile(join(root, 'other'), 'untouched');
    const plan = createPlan({ components: 'skill' }, { ...environment, repo, home });
    const path = join(root, 'saul-ez', 'SKILL.md');
    const run = async (p = plan) =>
      executePlan(p, {
        log() {},
        run: async () => {
          throw Error('Unexpected app install');
        },
      });
    const remove = { ...plan, removeSkill: true };
    for (const body of ['first', 'next']) {
      await writeFile(join(source, 'SKILL.md'), body);
      await run();
      await run({ ...plan, mode: 'verify' });
      assert.equal(await readFile(path, 'utf8'), body);
    }
    await writeFile(path, 'mine');
    await assert.rejects(run(), /Preserving/);
    await assert.rejects(run(remove), /Preserving/);
    await writeFile(path, 'next');
    await run(remove);
    await assert.rejects(readFile(path), { code: 'ENOENT' });
    await symlink(source, join(root, 'saul-ez'));
    await assert.rejects(run(remove), /Preserving/);
    assert.equal(await readFile(join(root, 'other'), 'utf8'), 'untouched');
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
});
