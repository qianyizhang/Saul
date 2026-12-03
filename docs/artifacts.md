# Artifacts and retained references

## Layout and retention

| Output                       | Location from repository root                             | Retention                                                            |
| ---------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------- |
| Browser test reports         | `.artifacts/saul/e2e/<run>/{results,report}/`             | After review, remove spent runs                                      |
| Browser benchmark candidates | `.artifacts/saul/benchmark/<run>/{results,report}/`       | Promote accepted measurements before cleanup                         |
| Native captures and reviews  | `.artifacts/ez/<run>/`                                    | After review, remove spent runs                                      |
| Cross-app diagnostics        | `.artifacts/shared/<run>/`                                | After review, remove spent runs                                      |
| Durable measurements         | [Saul benchmarks](../apps/saul/docs/benchmarks/README.md) | Tracked evidence                                                     |
| Hosted CI                    | [Workflows](ci.md)                                        | Failure diagnostics for seven days, installable bundles for fourteen |

- **Disposable outputs** — Root `.artifacts/` only. Git and formatting ignore it. Keep source, credentials, user data, signing state and sole durable copies outside it.
- **Major outcomes** — Keep one bundle per outcome. Its README records the result, source revision, final checks, limits and retention. Routine passing checks need no saved logs or checksum receipts.
- **Durable evidence** — Promote the minimum result, command, conditions, source and limitations into the owning tracked doc. Scrub private content and identifiers.
- **Browser runs** — `latest` is replaced on rerun. Set `SAUL_TEST_RUN=<scope>` to isolate results and reports. [Test commands](../apps/saul/docs/testing.md#commands)
- **Review at 30 days** — Keep older bundles only for a named use and next review date. Check readers and preserve evidence supporting live claims before removing spent material.

## Screenshot review

Run `make ss` from the root to build and capture both apps with offline fixtures.
Open `.artifacts/shared/screenshots/index.html` to review the result.

| Goal                    | Command                                                        |
| ----------------------- | -------------------------------------------------------------- |
| Saul or EZ only         | `make ss APP=saul` or `make ss APP=ez`                         |
| One surface             | `make ss SURFACE=side-panel` or `make ss SURFACE=quick-lookup` |
| List available surfaces | `make ss SURFACE=list`                                         |

The gallery compares each named PNG with its last successful capture. **New**
has no prior capture. **Updated** links to the previous PNG. **Unchanged**
means the PNG bytes match. Scoped runs keep other surfaces' comparison history.
Failed captures are reported in the gallery and make exits with an error.
Keep the `images/` folder with the gallery to preserve the comparison history.

Saul uses [Playwright](../apps/saul/docs/testing.md#artifacts-and-debugging) and
the pinned Chromium. EZ captures the production SwiftUI views in its
[offline preview](../apps/ez/docs/ui-qa.md). The EZ images cover view content.
Window chrome, native menus and OS compositing need a live visual check. The
offscreen notebook capture can render the selected History row as a solid fill.

### Visual QA rubric

Review each current gallery entry before handing the gallery to a human reviewer.
Start with the intended surface, fixture, theme and viewport. Open the original
PNG when a thumbnail obscures text, control edges or apparent clipping.

| Check                     | What to look for                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capture integrity         | The expected fixture and viewport appear once. Key content is visible. Retake tiled, stale, incomplete or unreliable captures.                      |
| Task and recovery         | The primary action, selected item and current state are clear. Empty, busy, blocked and failed states explain the next useful action.               |
| Readability and reflow    | Text, controls and focus indicators remain legible in both themes. Check clipping, collisions and wrapping at the panel's narrowest captured width. |
| Hierarchy and consistency | Related controls stay together. Labels distinguish different choices. Visual emphasis matches the action's importance and risk.                     |
| Evidence limits           | Confirm suspected behavior in the real flow. Use keyboard, assistive technology or composited window checks where the question requires them.       |

Record one verdict and a short observation per entry. Use **Pass** for a clear
frame, **Fix** for a task or readability defect, **Polish** for avoidable friction,
and **Retake** when the capture cannot establish the UI state. For **Fix** and
**Retake**, link the PNG and record what would verify the finding. Summarize
repeated issues once and link their affected frames.

## Historical references

| Reference                                                                                                                                                   | Evidence                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [Behavior Atlas](https://github.com/qianyizhang/Saul/blob/bc6e18e964e68d752ea4ebb6d4dcbdded08e1431/design/behavior-atlas/README.md)                         | Point-in-time maps and accepted comparisons                                                                                                  |
| [Architecture consolidation](architecture-consolidation.md)                                                                                                 | Ownership decisions, import measurements and delivery checks from `e741632` through `4cf42ec`                                                |
| [Archived runtime explainer](https://github.com/qianyizhang/Saul/blob/57a4558bd1d0427754ca0b93fef054561f5a8e05/docs/explainers/runtime-lifecycle/README.md) | Provenance and checks at `57a4558bd1d0427754ca0b93fef054561f5a8e05`. Open `docs/explainers/runtime-lifecycle/index.html` from that revision. |

- **Keep** — Unique evidence, original baseline, checks and limits. Compact routine records in their owning doc.
- **Freeze** — Preserve old diagrams, anchors, examples, comparisons and technical details. Label historical bundles in the README and direct entry page. Use the [living owners](architecture.md#documentation-ownership) for current behavior.
- **Reproduce or reconstruct** — A regenerated view still describes the old baseline. A new review requires a new source baseline. Disposable captures use the same retention rules.

## Periodic cleanup

| Goal                                      | Root command                   |
| ----------------------------------------- | ------------------------------ |
| Preview directories, count and bytes      | `pnpm artifacts:clean`         |
| Clear all disposable outputs after review | `pnpm artifacts:clean --apply` |

- **Before clearing** — Stop writers and close reports. The command cannot detect active writers.
- **Scope guards** — Fixed `.artifacts/` target. Refuses a symlink root or tracked contents. Skips nested symlink targets. Retains the empty root. Cleanup is manual.

## Outside this cleanup boundary

- **Toolchain outputs** — Leave `apps/saul/.output`, `apps/saul/.wxt`, `apps/saul/.build/native`, `apps/ez/.build`, `apps/ez/dist`, `node_modules` and `.cache` to their build workflows. Installed apps may depend on a built path. [Helper delivery](architecture.md#typescript-maintenance)
- **Installed and recovery state** — Keep the loaded root `.output/chrome-mv3`, signing pin, Keychain, installed helper directories and original EZ checkout outside cleanup. [Installation and migration](migration.md#installed-identities-and-artifacts)

Restore the historical Behavior Atlas under a scratch directory from the pinned
revision if you need its source or linked fixtures:

```sh
git archive bc6e18e964e68d752ea4ebb6d4dcbdded08e1431 design/behavior-atlas   | tar -x -C /path/to/existing/scratch
```
