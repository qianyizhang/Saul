# Offline checks

Run `make check` from `apps/ez` after [toolchain setup](../README.md#development-setup-and-gates).
The [Makefile](../Makefile) defines the gate. [Verification](../docs/verification.md)
covers the SwiftPM sandbox workaround, packaging and live acceptance.

| Goal | Command |
| --- | --- |
| Run core and app state in reverse order to expose dependencies | `make test CHECK_ARGS='--reverse'` |
| List [core](EZChecks/) or [state](EZStateChecks/) cases | `make test-core CHECK_ARGS='--list'` or `make test-state CHECK_ARGS='--list'` |
| Reproduce a state failure | `make test-state CHECK_ARGS='--filter "deletion"'` |
| Check the [credential owner](../../../native/credentials/Tests) | `make test-credentials CHECK_ARGS='--filter "auth: overlapping"'` |
| Exercise installer rollback with disposable bundles and mock signing | `make test-install` |
| Check build failure handling and UI style rules | `make test-tooling` |

## Adding a case

Register a `CheckCase` with the [shared runner](../../../native/credentials/Tests/Support/CheckRunner.swift).
Use its disposable directory and synthetic credentials. Seed configuration before
creating AppModel to avoid personal defaults. Close sessions and shut down models
with `defer`. Keep fixtures out of shipped resources.

- **State** — Drive the production AppModel through [controlled adapters](Fixtures/FixtureComposition.swift).
  Supply an execution adapter for Send. Reuse [shared outcomes](../../../contracts/fixtures/attempts.json)
  for behavior common to Saul and EZ.
- **Concurrency** — Use [session-local HTTP fixtures](../../../native/credentials/Tests/Support/HTTPFixture.swift)
  and bounded signals to coordinate overlapping operations. An unregistered request
  fails locally. A stuck case terminates the executable to protect later cases.
- **Failures** — Set up the failure outside the assertion. Match the expected
  error type and meaningful status or details with `expectThrows` or `expectAsyncThrows`.

## Native sessions

- **Background UI** — `make test-ui` checks symbols, [row clicks](../docs/ui-qa.md#row-click-targets),
  shortcuts, selectors, long drafts and reader navigation in transparent windows.
  They ignore physical mouse input and cannot take keyboard focus.
- **Foreground UI** — `make test-ui-foreground` runs the complete suite in its original order.
  It takes focus and opens real windows, panels, menus and sheets. Reserve desktop time
  for chooser focus, [draft editing](../../../design/keyboard.md#editing-a-draft) and
  other native input checks. Use `CHECK_ARGS='--list'` to see either suite without opening windows.
- **Services** — `make test-services` needs the macOS pasteboard server. The
  [callback check](Services/) uses private pasteboards. Verify menu discovery,
  cold launch and focus return separately in the installed app.
- **Visual review** — `make surface-preview` packages the [offline preview](../docs/design.md#offline-preview).
  Use [native journeys](../docs/ui-qa.md) to assess layout and keyboard behavior.
