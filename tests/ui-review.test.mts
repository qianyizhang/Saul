import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCommand } from '../scripts/setup.mts';
import { describe, expect, it } from 'vitest';
import { describeCapture, sharedAnswer } from '../scripts/ui-review/catalog.mts';
import { comparison, variantId } from '../scripts/ui-review/model.mts';
import type { View } from '../scripts/ui-review/model.mts';
import {
  emptyManifest,
  promote,
  reportInterrupted,
  startRun,
  sourceRevision,
} from '../scripts/ui-review/store.mts';

const view: View = {
  caseId: sharedAnswer.id,
  pageId: 'answer',
  axis: 'app',
  app: 'saul',
  theme: 'dark',
  mode: 'min',
  layout: 'default',
  zoom: 'fit',
};
const saul = { app: 'saul', surface: 'popup' } as const;
const ez = { app: 'ez', surface: 'notebook' } as const;

function sharedManifest(otherFixture = false) {
  const manifest = emptyManifest();
  for (const [scope, name] of [
    [saul, 'cross-app-reader-answer-dark.png'],
    [ez, 'shared-native-answer-dark.png'],
  ] as const) {
    const { variant } = describeCapture(scope, name);
    if (otherFixture && scope === ez) variant.fixture = 'unrelated-answer';
    const id = variantId(variant);
    manifest.variants[id] = variant;
    manifest.before[id] = `${scope.app}-first`;
    manifest.after[id] = `${scope.app}-latest`;
  }
  return manifest;
}

describe('UI Review manifest', () => {
  it('uses the same fixture for the two app panes', () => {
    expect(comparison(sharedManifest(), view).map(({ frame }) => frame)).toEqual([
      'saul-latest',
      'ez-latest',
    ]);
    expect(comparison(sharedManifest(true), view).map(({ frame }) => frame)).toEqual([
      'saul-latest',
      null,
    ]);
  });

  it('leaves a missing mode, theme or page empty', () => {
    for (const filter of [
      { mode: 'standard' },
      { theme: 'light' },
      { pageId: 'inspect' },
    ] as const) {
      expect(
        comparison(sharedManifest(), { ...view, ...filter }).map(({ frame }) => frame),
      ).toEqual([null, null]);
    }
  });

  it('promotes only a requested surface without changing its After pointer', () => {
    const manifest = sharedManifest();
    const after = { ...manifest.after };
    expect(comparison(manifest, { ...view, axis: 'revision' }).map(({ frame }) => frame)).toEqual([
      'saul-first',
      'saul-latest',
    ]);
    expect(promote(manifest, [saul])).toBe(1);
    expect(promote(manifest, [saul])).toBe(0);
    expect(manifest.after).toEqual(after);
    expect(Object.values(manifest.before)).toEqual(['saul-latest', 'ez-first']);
    expect(manifest.promotions).toHaveLength(1);
  });

  it('recovers an unfinished app while preserving a completed peer and older pointers', () => {
    const manifest = sharedManifest();
    const before = { ...manifest.before };
    const after = { ...manifest.after };
    const run = startRun(manifest, 'abandoned', 'capture', [saul, ez], null);
    run.scopes[0].status = 'complete';
    run.scopes[0].count = 6;
    expect(reportInterrupted(manifest)).toBe(1);
    expect(reportInterrupted(manifest)).toBe(0);
    expect(run.scopes.map(({ status }) => status)).toEqual(['complete', 'interrupted']);
    expect(run.finishedAt).not.toBeNull();
    expect(manifest.before).toEqual(before);
    expect(manifest.after).toEqual(after);
  });

  it('orders a journey across its existing capture producers', () => {
    const overview = describeCapture(saul, '04-tabs.png');
    const review = describeCapture({ app: 'saul', surface: 'tab-board' }, 'workspace-preview.png');
    const apply = describeCapture({ app: 'saul', surface: 'tab-board' }, 'workspace-applied.png');
    expect(overview.reviewCase).toEqual(review.reviewCase);
    expect(review.reviewCase).toEqual(apply.reviewCase);
    expect([overview, review, apply].map(({ page }) => page.order)).toEqual([0, 2, 3]);
  });
});

it('fingerprints untracked paths with whitespace, newlines and quotes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'saul-review-revision-'));
  const git = (...args: string[]) => runCommand('git', args, { cwd: root, capture: true });
  try {
    await git('init', '-q');
    await git(
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.test',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'Fixture',
      '--allow-empty',
    );
    expect((await sourceRevision(root)).worktree).toBeNull();
    const unusualPath = join(root, ' leading whitespace, "quote", backslash \\ and\nnewline');
    await writeFile(unusualPath, 'first');
    const first = await sourceRevision(root);
    expect(first.worktree).toMatch(/^[a-f0-9]{64}$/);
    expect(await sourceRevision(root)).toEqual(first);
    await writeFile(unusualPath, 'edited');
    expect((await sourceRevision(root)).worktree).not.toBe(first.worktree);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
