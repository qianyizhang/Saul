import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Diagnostic } from 'typescript';

// These are the projects run by the workspace gate and Saul's compiler/build scripts.
const checkedProjects = [
  'tsconfig.json',
  'apps/saul/tsconfig.json',
  'apps/saul/tsconfig.board.json',
  'apps/saul/tsconfig.shared.json',
  'apps/saul/tsconfig.native.json',
  'apps/saul/tsconfig.jxa.json',
  'apps/saul/tsconfig.tools.json',
  'apps/saul/tsconfig.tests.json',
  'apps/saul/tests/e2e/tsconfig.json',
];
const javascript = /\.[cm]?jsx?$/;
const typescript = /\.[cm]?tsx?$/;
const toolConfigs = new Set(['eslint.config.mjs', 'apps/saul/eslint.config.mjs']);

export function trackedPathErrors(paths: readonly string[], ignored = new Set<string>()): string[] {
  const tracked = new Set(paths);
  return paths.flatMap((path) => {
    if (ignored.has(path)) return [`${path}: remove repository-ignored files from the Git index.`];
    const source = path.replace(/\.d\.([cm]?ts)$/, '.$1');
    if (source !== path && (tracked.has(source) || tracked.has(source + 'x')))
      return [`${path}: keep types with the TypeScript implementation.`];
    if (javascript.test(path) && !toolConfigs.has(path))
      return [
        `${path}: author maintained JavaScript-family source in a checked TypeScript project.`,
      ];
    return [];
  });
}

export async function typeCoverageErrors(
  root: string,
  paths: readonly string[],
  projects = checkedProjects,
): Promise<string[]> {
  const { default: ts } = await import('typescript');
  const covered = new Set<string>();
  const errors: string[] = [];
  for (const config of projects) {
    const report = (diagnostic: Diagnostic) =>
      errors.push(`${config}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`);
    const project = ts.getParsedCommandLineOfConfigFile(
      resolve(root, config),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: report,
      },
    );
    if (!project) continue;
    project.errors.forEach(report);
    if (!project.options.strict) {
      errors.push(`${config}: enable strict TypeScript checking.`);
      continue;
    }
    if (project.options.noCheck) {
      errors.push(`${config}: enable compiler diagnostics by removing noCheck.`);
      continue;
    }
    for (const file of project.fileNames) covered.add(file);
  }
  for (const path of paths) {
    if (typescript.test(path) && !covered.has(resolve(root, path)))
      errors.push(
        `${path}: include this source in a strict TypeScript project run by the workspace checks.`,
      );
  }
  return errors;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const pathsOnly = args[0] === '--paths-only';
  if (args.length > Number(pathsOnly))
    throw new Error('Usage: check-tracked-files.mts [--paths-only]');
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trimEnd();
  const tracked = (...args: string[]) =>
    execFileSync('git', ['ls-files', '--cached', '-z', ...args], { cwd: root, encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
  const paths = tracked();
  // Exclude personal Git ignore settings so CI and local hooks agree.
  const ignored = new Set(tracked('--ignored', '--exclude-per-directory=.gitignore'));
  const errors = trackedPathErrors(paths, ignored);
  if (!pathsOnly && !errors.length) errors.push(...(await typeCoverageErrors(root, paths)));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(
      pathsOnly
        ? 'Verified tracked paths.'
        : 'Verified tracked paths and TypeScript project coverage.',
    );
  }
}
