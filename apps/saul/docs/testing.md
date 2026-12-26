# Testing

- **Default evidence** — Built extension, disposable Chromium, isolated native storage and local article/model fixtures.
- **Live evidence** — Explicit opt-in. Record the installed revision, account eligibility, model discovery and inference separately.

## Routine local browser checks

From `apps/saul`, use `pnpm test:user --smoke` for selection → Explain → saved
History, or `pnpm test:user` for hands-on review. Close the disposable browser
or press Ctrl+C to finish. Use focused Playwright specs for restart or platform
coverage. [CI](../../../docs/ci.md#main-and-manual-runs) runs the full suite.

On macOS read `$CODEX_HOME/practices/macos-browser-testing.md` (default
`~/.codex/practices`) before launch. Even headless Chrome can appear in the Dock.
Keep crash notifications and the [startup probe](../tests/e2e/browser-preflight.ts)
enabled. On launch failure, inspect `results/browser-preflight/startup-error.log`
before retrying Playwright.

## Commands

| Goal                                            | Command from `apps/saul`                                        |
| ----------------------------------------------- | --------------------------------------------------------------- |
| Browser app gate                                | `pnpm check`                                                    |
| Check or install pinned Chromium                | `pnpm test:e2e:check-browser`, `pnpm test:e2e:install`          |
| Rebuild and run browser checks                  | `pnpm test:e2e` or `pnpm test:e2e:headed`                       |
| Reproduce Chromium PR smoke                     | `pnpm test:e2e --grep @smoke`. [PR gate](../../../docs/ci.md)   |
| Run a fixture-only change against a known build | `pnpm test:e2e:reuse tests/e2e/<spec>`                          |
| Run optional live GitHub fixture                | `SAUL_LIVE_GITHUB=1 pnpm exec playwright test -g 'live GitHub'` |
| Reproduce performance evidence                  | `pnpm benchmark`. [Benchmarks](benchmarks/README.md)            |

- **Build provenance** — Rebuild when built sources changed or the revision is uncertain. Both E2E paths accept Playwright filters and run the startup probe.
- **Browser cache** — Reuse Playwright’s default cache. If overridden, use the same absolute `PLAYWRIGHT_BROWSERS_PATH` for install, check and test.
- **Concurrent work** — Use distinct `SAUL_TEST_RUN` names. Playwright replaces prior results for the same name. See [run naming and reports](../tests/e2e/artifacts.ts).
- **Desktop use** — Local headless runs use two workers. Pass `--workers=1` for lower peak load. Headed, benchmark and CI runs default to one. Copy assertions use [fixture buffers](../tests/e2e/clipboard.ts). Test system clipboard integration separately.

## PDF summaries

Choose [URL attachment](../tests/e2e/pdf-attachment.spec.ts) for provider-side
delivery or [PDF.js extraction](../tests/e2e/pdf-summary.spec.ts) for local
coverage and [download limits](../tests/pdf.test.ts).

For the supplied 49-page example, set `SAUL_PDF_EXAMPLE` to the file under
`.artifacts/saul/pdf-capture/` or `SAUL_PDF_EXAMPLE_URL` to the public URL.
Run `pnpm exec playwright test tests/e2e/pdf-summary.spec.ts -g Herzlinger`.
This checks the extracted request text. Cookie-authenticated access needs separate verification.

## Test layers

| Layer          | Evidence                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest         | Contracts, provider streams, runner, settings, tab operations and native framing/CLI/MCP/installer. Process checks use real Node hosts and private sockets with synthetic extension replies. |
| Playwright     | Real extension contexts and isolated SQLite, browser behavior, restart, migrations, tabs and settings. [Harness](../tests/e2e/support.ts), [fixtures](../tests/e2e/fixtures.ts)              |
| Manual sandbox | Layout, reading flow, keyboard behavior and interaction quality                                                                                                                              |

The [deep dive fixture](../tests/e2e/deep-dives.spec.ts) intercepts ChatGPT.
Verify live markup, account sign-in and background submission separately.

- **MCP pointer fidelity** — The host loads delivered HTML under CSP in an opaque frame. Use `matchWorkspaceWindow(host)` after creating tabs/windows to align native bounds with pointer coordinates.

## Artifacts and debugging

- **Location and retention** — [Artifact policy](../../../docs/artifacts.md#layout-and-retention).
- **Review captures** — Request the [`reviewShot` fixture](../tests/e2e/fixtures.ts) and call `await reviewShot(page, 'example.png')`. It captures only with `SAUL_CAPTURE_REVIEW=1` or an explicit test opt-in such as the supplied PDF example. Use `reviewScreenshots` for capture-only preparation. Keep image assertions in memory. Assertions and failure diagnostics always run. Successful traces are discarded. `make ss` keeps the JSON result and raw attachments. Direct browser runs also write an HTML report.

```sh
pnpm exec playwright show-report ../../.artifacts/saul/e2e/latest/report
pnpm exec playwright show-trace ../../.artifacts/saul/e2e/latest/results/<case>/browser/trace-1.zip
```

## Debug by symptom

| Symptom                                              | Check                                                                                                                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared history unavailable                           | [Native history](../native/storage/history.mts) and [helper installation](../../../docs/setup.md). Persistence errors reach the caller.                                              |
| ChatGPT connection unavailable                       | [Signed owner and client compatibility](../../../contracts/credentials.md#retirement-and-removal)                                                                                    |
| Cold start, missing save response or invalid context | [Runtime and trust boundaries](architecture.md#trust-boundaries), [offscreen creation lock](../src/platform/chrome/offscreen.ts). Invalidated contexts release listeners and timers. |
| Invalid settings                                     | [Explicit settings recovery](product.md#settings-and-models). The latest invalid record stays under `saul_user_settings_recovery_backup`. History stays intact.                      |
| SPA result or marker on wrong route                  | Current main-frame `sender.tab.url`, route subscription reset and [anchor policy](architecture.md#persistence-and-anchors)                                                           |
| Raw term tags in history                             | Use `AnnotatedTextView` instead of `responseRaw`.                                                                                                                                    |
| `EPERM` from socket or Chrome                        | Reproduce with required local execution permissions.                                                                                                                                 |
| pnpm store mismatch                                  | Inspect `storeDir` in `node_modules/.modules.yaml`. Reuse the intended store or reinstall.                                                                                           |

## Hands-on checks

Record the build, journeys and gaps. Review [reading](product.md#reading) and
[card positioning](../tests/e2e/positioning.spec.ts) with pointer and keyboard.
Check [History navigation](../tests/e2e/inspection.spec.ts) in both modes,
settings conflicts and unsaved drafts, notices across restart and
[tab proposal recovery](mcp-app.md#proposal-and-approval-lifetime).

## Evidence limits

- **Offline only** — Browser fixtures cover plan handling and retired-route regressions. [Native credential checks](../../ez/docs/verification.md#repeatable-offline-gate) cover signed storage and protocol. Personal registration, real provider output and other browsers require separate acceptance.
- **Board acceptance** — Headed macOS Chrome is required for the native Chrome naming journey. Linux CI also skips the shared window labels and duplicate removal Apply journey because native pointer delivery remains unverified there. [Board tests](../tests/e2e/mcp-app.spec.ts)
- **Harness guidance** — [Browser-testing skill](../../../.agents/skills/saul-browser-testing/SKILL.md).

## Explicit live summary check

- **Prerequisites** — Verified installed Chrome client, signed owner and a saved plan preset. This check uses plan allowance.
- **Outcome** — Summarize public pages. Confirm terminal completion, saved reopen and English–Chinese HTML export.

## TypeScript and delivered helper checks

- **Compiler boundaries** — Extension, shared modules, Node helpers, board, JXA, tooling and tests have separate contexts. `pnpm typecheck` prepares the emitted runtime. [Source/output decision](../../../docs/architecture.md#typescript-maintenance)
- **Delivered checks** — `pnpm test` builds and exercises `.build/native/*.mjs`, adjacent assets, retained generations and emitted JXA. Pure unit checks import source.
- **Development entry points** — `pnpm saul`, `pnpm mcp`, `pnpm native:install`. Each builds before use.

## Connections

When the credential helper closes, expand **Details** in Settings to see what
Chrome reported. If Chrome reports `Native host has exited`, fully quit Chrome,
reopen it, and retry. When Chrome reports a missing host, check the [signed
credential helper installation](../../../docs/setup.md#shared-saul-credentials-on-macos).

To diagnose a caller rejection on macOS, reproduce the failure and run:

```sh
log show --last 5m --predicate 'subsystem == "local.saul.credentials" AND category == "Caller"'
```

The helper logs the stage and macOS status code locally. Code `-67034` means the
running program differs from the code on disk, which can occur when Chrome is
updated while open. The browser’s generic exit message also covers other causes.

Use [sign-in recovery](../tests/e2e/connections.spec.ts) for browser closure
and [coordinator tests](../tests/connection-setup.test.ts) for the
[shared recovery cases](../../../contracts/fixtures/connection-setup.json).

## Browser annotation checks

Use [store and runner tests](../tests/browser-annotations.test.ts) for revisions,
retention and atomic replies. Use [browser journeys](../tests/e2e/browser-annotations.spec.ts)
for capture, navigation and restart. Review keyboard picking, Escape, focus
and narrow and wide editor states in both themes.

## Dated evidence

- **Scope** — Results apply only to the recorded baseline.

### Metadata review — 2026-10-20

- **Checked** — Value alignment, long labels, keyboard disclosure and 360/440/1000 px light/dark layouts across Settings, reading, board and errors.
- **Conditions** — Disposable fixtures and approved local sockets. Personal Chrome stayed loaded. [Original review](https://github.com/qianyizhang/Saul/blob/0fe5829ade6b6a6be6ae3629c6fb79ef1a45feb9/apps/saul/docs/testing.md#metadata-review--2026-10-20)

### Annotations — 2026-11-16

- **At `f601ca1`** — Side-panel capture, scoped agents, replies, restart, navigation races, atomic revisions and retention. Regressions covered conflicts, deletion, concurrent invocations, queued cancellation, failed batch admission and native image/PDF serialization.
- **Review** — Light/dark editor captures. Personal installation, installed Codex image delivery, live inference and Linux/Windows acceptance were outside verification.

### PDF URL attachment — 2026-10-29

- **Observed** — One live public Herzlinger PDF completed with GPT-6 Luna, medium effort and a document-specific bilingual summary. Saul sent the URL without PDF bytes.
- **Limits** — One eligible saved plan account. Page coverage and other models, URLs and accounts were outside verification.

### Direct OAuth route probe — 2026-10-21

| Route                                                                                                    | Observed outcome                       |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Models                                                                                                   | HTTP 200                               |
| Responses on GPT-6 Luna                                                                                  | Completed with `OK`                    |
| Speech (`gpt-4o-mini-tts` / coral), embeddings (`text-embedding-3-small`), chat completions (GPT-6 Luna) | HTTP 401 `no_matching_rule`            |
| 1024×1024 low-quality image (`gpt-image-2.5-flare`)                                                      | HTTP 401 `hardened_oauth_rule_missing` |

- **Conditions** — One refreshed, plan-enabled token across all routes. Realtime/private routes and live playback were outside verification. No audio or image resulted.

### Tab board timing — 2026-10-19

- **Conditions** — Three dry runs over 175 live tabs in eight windows with native names.
- **Observed** — `6e43593` 2543/2545/2530 ms. Optimized 576/570/583 ms, 77% lower median. One single-tab move reported 29 changed indices before and one required move after.
- **Limits** — Dry run only. No mutation, draft replacement or host timing.
