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

- **Disposable outputs** — Root `.artifacts/` only. Git and formatting ignore it. The [tracked path check](../scripts/check-tracked-files.mts) rejects force-added outputs. Keep source, credentials, user data, signing state and sole durable copies outside it.
- **Major outcomes** — Keep one bundle per outcome. Its README records the result, source revision, final checks, limits and retention. Routine passing checks need no saved logs or checksum receipts.
- **Durable evidence** — Promote the minimum result, command, conditions, source and limitations into the owning tracked doc. Scrub private content and identifiers.
- **Browser runs** — `latest` is replaced on rerun. Set `SAUL_TEST_RUN=<scope>` to isolate results and reports. [Test commands](../apps/saul/docs/testing.md#commands)
- **Review at 30 days** — Keep older bundles only for a named use and next review date. Check readers and preserve evidence supporting live claims before removing spent material.

## Screenshot review

Run `make ss` from the root to build and capture both apps with offline fixtures.
The encoder uses `python3` with [Pillow and WebP support](https://pillow.readthedocs.io/en/stable/installation/basic-installation.html).
The browser build uses the repository's pinned Node, pnpm and Playwright Chromium.
EZ uses the macOS Swift toolchain and its offline preview.

Run `make ss SURFACE=view` in a separate terminal and open [UI Review](http://127.0.0.1:4394/).
The command serves the latest saved manifest on loopback, in the foreground.
Ctrl+C stops it. The viewer and exact links work from a fresh browser tab
whenever this command is running. Reload after a new capture. Review can stay
open while a capture runs in another terminal.

| Goal                          | Command                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| Capture both apps             | `make ss`                                                      |
| Capture one app               | `make ss APP=saul` or `make ss APP=ez`                         |
| Capture one surface           | `make ss SURFACE=side-panel` or `make ss SURFACE=quick-lookup` |
| List capture surfaces         | `make ss SURFACE=list`                                         |
| Open the viewer               | `make ss SURFACE=view`                                         |
| Promote selected After frames | `make ss PROMOTE=1 APP=ez SURFACE=notebook`                    |
| Recover an interrupted run    | `make ss SURFACE=recover`                                      |

In the viewer choose a case, then use **Previous**, **Next**, or the **Page**
picker. **Compare** switches between Saul/EZ, Light/Dark and Before/After.
The app or theme picker holds the other dimension fixed. Mode, layout and zoom
stay selected while you page. Some pages have a single matching frame.
**Copy exact link** records both frame IDs, including an absent side. An older
link continues to show the same pair after capture or promotion. Use **Show
current pair** to return to the current pointers. Retired captures are shown
as unavailable.

### Baseline and capture status

For each variant, its first usable capture initializes both **Before** and
**After**. Capture advances **After** for successful selected variants.
Promotion updates **Before** to the selected **After** frames without running a
fixture. Omit the app and surface filters to promote the entire collection.
Earlier links continue to resolve while their frame records and WebPs are kept.

**Capture status** shows recent unfinished or failed surfaces and their source
run. A failed run exits with an error after publishing usable captures from
successful producers, including successful browser specs in a partly failing
run. A failed spec's frames keep their previous pointers. The source run holds the Playwright JSON result, failure traces and original
PNGs. Standalone browser runs also write an HTML report. EZ stores each completed
PNG atomically, so a preview that fails later can still publish those images.
The manifest records the revision at each producer's start and flags a checkout
that changed while it ran.

If a capture is killed before its status is saved, confirm its producer
commands have exited, then run `make ss SURFACE=recover`. The command checks
the recorded owner process and marks unfinished surfaces as interrupted.

### Agent access and legacy evidence

Read `.artifacts/shared/screenshots/manifest.json` directly, or open **Manifest**
in the viewer. [The manifest and link contract](ui-review-spec.md#manifest-and-links)
describes how to resolve an exact pair. Images live in
`.artifacts/shared/screenshots/images/`. Each distinct encoded image occupies
one lossless WebP. Retina captures are reduced to logical pixels when the
scale is known and wide images are capped at 1,400 px. The whole page is kept.
Use the original PNG in the frame's source run for pixel-level inspection.
Headless EZ previews render view content. Window chrome, native menus and OS
compositing require a live review. The offscreen Notebook can render a selected
History row as a solid fill.

The completed legacy import retained `legacy.html` and its relative PNGs in
the screenshot directory. One misfiled typing capture remains in that archive.
Older cached PNGs may lack labels, revision and capture time. Keep the HTML and
its linked PNGs together. To import a pre-UI Review gallery, copy its screenshot
directory into a scratch checkout of `6086ed9` and run that revision’s
`make ss SURFACE=migrate`. If its old writer left a `.capture` directory,
confirm the writer has exited and move that directory aside in the scratch
checkout before importing.

Apply the [30-day review](#layout-and-retention) to the screenshot collection
and source runs. Keep the manifest and referenced WebPs together for links
still in use. Original PNGs needed by the legacy gallery or pixel review have
the same evidence retention rules. Before cleaning, stop the viewer and any
capture writers. [Periodic cleanup](#periodic-cleanup) covers all of these paths.

### Visual QA rubric

Review each affected page before handing the comparison to a human reviewer.
Start with the intended case, surface, fixture, theme and viewport. Open the
original PNG when review scaling obscures text, control edges or apparent clipping.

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
| [UI remediation](ui-remediation-history.md)                                                                                                                 | Original audit, accepted scope, finding dispositions and verification at the recorded revisions                                              |
| [Architecture consolidation](architecture-consolidation.md)                                                                                                 | Ownership decisions, import measurements and delivery checks from `e741632` through `4cf42ec`                                                |
| [Archived runtime explainer](https://github.com/qianyizhang/Saul/blob/57a4558bd1d0427754ca0b93fef054561f5a8e05/docs/explainers/runtime-lifecycle/README.md) | Provenance and checks at `57a4558bd1d0427754ca0b93fef054561f5a8e05`. Open `docs/explainers/runtime-lifecycle/index.html` from that revision. |

- **Keep** — Unique evidence, original baseline, checks and limits. Compact routine records in their owning doc.
- **Freeze** — Preserve old diagrams, anchors, examples, comparisons and technical details. Label historical bundles in the README and direct entry page. Use the [living owners](architecture.md#documentation-ownership) for current behavior.
- **Reproduce or reconstruct** — A regenerated view still describes the old baseline. A new review requires a new source baseline. Disposable captures use the same retention rules.

## Periodic cleanup

| Goal                                      | Root command                                     |
| ----------------------------------------- | ------------------------------------------------ |
| Preview directories, count and bytes      | `pnpm artifacts:clean`                           |
| Preview named browser runs                | `pnpm artifacts:clean --browser-run RUN`         |
| Remove the selected runs after review     | `pnpm artifacts:clean --browser-run RUN --apply` |
| Clear all disposable outputs after review | `pnpm artifacts:clean --apply`                   |

Repeat `--browser-run` to select more than one run. The command refuses to
remove runs referenced by UI Review, including historical captures and failed
capture records. Check review links elsewhere before applying.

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
