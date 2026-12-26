# Artifacts and retained references

## Layout and retention

Keep disposable work under root `.artifacts/`. Use `saul/e2e/<run>/` for
[browser tests](../apps/saul/docs/testing.md#commands), `saul/benchmark/<run>/`
for benchmark candidates, `ez/<run>/` for native captures and `shared/<run>/`
for cross-app diagnostics. [Git checks](../scripts/check-tracked-files.mts)
enforce [repository exclusions](../.gitignore). [Hosted CI](ci.md) has its own retention.

- **Routine checks** — Remove spent reports after review. Keep credentials, user data, signing state and source outside the disposable tree.
- **Major outcomes** — Keep one bundle with its result, revision, checks, limits and retention in the README. After 30 days, retain only for a named use and next review date.
- **Durable evidence** — Promote scrubbed results, commands, conditions, source and limitations to the owning doc or [Saul benchmarks](../apps/saul/docs/benchmarks/README.md) before cleanup.

## Screenshot review

Run `make ss` from the root to build and capture both apps with offline fixtures.
The encoder uses `python3` with [Pillow and WebP support](https://pillow.readthedocs.io/en/stable/installation/basic-installation.html).
The browser build uses the repository's pinned Node, pnpm and Playwright Chromium.
EZ uses the macOS Swift toolchain and its transparent offline preview.
For Saul, tag each producing test with `@capture-<surface>` for each surface it supplies.
`make ss` runs just those tests headlessly and reports any missing declared frame.
The full browser gate still runs all specs.

Serve [UI Review](http://127.0.0.1:4394/) in a separate terminal while reviewing
links. Reload after a capture. Ctrl+C stops the viewer.

| Goal                          | Command                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| Capture both apps             | `make ss`                                                      |
| Capture one app               | `make ss APP=saul` or `make ss APP=ez`                         |
| Capture one surface           | `make ss SURFACE=side-panel` or `make ss SURFACE=quick-lookup` |
| List capture surfaces         | `make ss SURFACE=list`                                         |
| Open the viewer               | `make ss SURFACE=view`                                         |
| Promote selected After frames | `make ss PROMOTE=1 APP=ez SURFACE=notebook`                    |
| Recover an interrupted run    | `make ss SURFACE=recover`                                      |

Compare apps, themes or revisions within a case. **Copy exact link** pins the
displayed frames, including a missing side. **Show current pair** follows
the latest pointers. Retired frames appear as unavailable.

### Baseline and capture status

The first usable capture sets **Before** and **After**. Recapture advances
**After** for successful selections. Promotion copies those pointers to
**Before**. Omitting filters promotes the entire collection.

A failed run can still publish successful browser specs and completed EZ
images. Check **Capture status** for incomplete surfaces and mixed revisions.
Use the source run for original PNGs, browser results and failure traces.
After an interruption, confirm producers have exited before running recovery.

### Agent access and legacy evidence

Open **Manifest** or read `.artifacts/shared/screenshots/manifest.json`.
Keep the manifest and linked WebPs together. The viewer and agents share
the [version 1 model](../scripts/ui-review/model.mts) and
[capture catalog](../scripts/ui-review/catalog.mts). Declare image names, pages,
themes, modes and viewports with the [Saul fixtures](../apps/saul/tests/e2e/review-captures.ts)
or [EZ previews](../apps/ez/Tests/review-captures.mts). Keep the journey and page IDs
stable when renaming an image. Compare the same fixture
and page, holding other dimensions constant. Never substitute another frame
for a missing counterpart. Exact links use `left` and `right` frame IDs or
`none`. Follow each frame’s `variant` and `image` in the manifest. WebP paths
are relative to the manifest, source paths to the repository. Each distinct
image has one content-addressed WebP. Fit the whole frame to logical pixels
up to 1,400 px wide, preserving aspect ratio without upscaling. Use source PNGs when scaling hides detail. Headless EZ captures omit
window chrome, native menus and OS compositing. A selected Notebook row can
appear as a solid fill.

The completed legacy import retained `legacy.html` and its relative PNGs in
the screenshot directory. One misfiled typing capture remains in that archive.
Older cached PNGs may lack labels, revision and capture time. Keep the HTML and
its linked PNGs together. To import a pre-UI Review gallery, copy its screenshot
directory into a scratch checkout of `6086ed9` and run that revision’s
`make ss SURFACE=migrate`. If its old writer left a `.capture` directory,
confirm the writer has exited and move that directory aside in the scratch
checkout before importing.

Retain legacy and pixel-review originals while in use. Follow
[periodic cleanup](#periodic-cleanup) for source runs and the collection.

When changing UI Review, compare **Shared saved answer** across apps in
Dark. Navigate Answer → Details → Inspect and back. Check zoom, pairing and
exact links against the manifest before and after partial capture and promotion.
Exercise missing frames, partial failures, legacy links, narrow and long pages,
image decoding and duplicate reuse.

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
| [UI remediation](https://github.com/qianyizhang/Saul/blob/070f271e12d57fb9a8846daf585d73d7f01e1ed2/docs/ui-remediation-history.md)                          | Original audit, accepted scope, finding dispositions and verification at the recorded revisions                                              |
| [Architecture consolidation](https://github.com/qianyizhang/Saul/blob/070f271e12d57fb9a8846daf585d73d7f01e1ed2/docs/architecture-consolidation.md)          | Ownership decisions, import measurements and delivery checks from `e741632` through `4cf42ec`                                                |
| [Archived runtime explainer](https://github.com/qianyizhang/Saul/blob/57a4558bd1d0427754ca0b93fef054561f5a8e05/docs/explainers/runtime-lifecycle/README.md) | Provenance and checks at `57a4558bd1d0427754ca0b93fef054561f5a8e05`. Open `docs/explainers/runtime-lifecycle/index.html` from that revision. |

The monorepo migration record is at `070f271:docs/migration.md`. For the
agent access plan through 4F, acceptance cases and prior art, see
`c8f3c24:docs/agent-native-campaign.md` and `c8f3c24:docs/research/`.
These describe source work. Installed and live acceptance require separate evidence.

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

Stop writers and close reports and the viewer first. The [cleaner](../scripts/clean-artifacts.mts)
checks the UI Review capture lock, but other writers can still be active.

Repeat `--browser-run` to select spent runs. Named cleanup protects UI Review
sources, including historical and failed captures. Check links in other reviews
yourself. **Full cleanup deletes the collection and its source runs too.**

## Outside this cleanup boundary

- **Toolchain outputs** — Leave `apps/saul/.output`, `apps/saul/.wxt`, `apps/saul/.build/native`, `apps/ez/.build`, `apps/ez/dist`, `node_modules` and `.cache` to their build workflows. Installed apps may depend on a built path. [Helper delivery](architecture.md#typescript-maintenance)
- **Installed and recovery state** — Keep the loaded root `.output/chrome-mv3`, signing pin, Keychain, installed helper directories and original EZ checkout outside cleanup. [Installation and migration](setup.md#existing-installations-and-repository-migration)

Restore the historical Behavior Atlas under a scratch directory from the pinned
revision if you need its source or linked fixtures:

```sh
git archive bc6e18e964e68d752ea4ebb6d4dcbdded08e1431 design/behavior-atlas   | tar -x -C /path/to/existing/scratch
```
