# Changelog

## Unreleased

- Settings moves keyboard focus to the selected destination. Min Mode lines up
  with the other Preferences rows.

- Read answers and edit retained drafts separately in both windows. Find Details
  beside Copy. Quick Lookup fits short answers after streaming.
- Settings opens on Actions. Open a row to edit it. Shortcuts moved to Preferences
  and Credential helper moved to Connections.
- CLI help and MCP use the same operation descriptions. Authorized agents can
  distinguish the current lookup view, preset source and draft blockers.
- Agent access **Done** returns to the current lookup unless Settings has unsaved edits.
  Unchanged text keeps its submission status. `ez actions status` can recover
  the pairing’s latest run without a saved ID.

- Review each pairing by feature under **Permissions**. **Allow draft access** includes
  settings and prompts. Shared sign-in controls are under **Credential helper**.

- Agent access now rejects web search drafts and redundant bookmark changes.
  Settings previews ignore differences in preset ID capitalization. If permissions
  change after a Library write, verify the entry before retrying.

- Removed the Raycast script and `ez://lookup` URL handler. Use Quick Lookup or
  **Services → Look Up in EZ** to prepare a draft, then choose **Run**.

- Move individual entries or the visible shared Library to Recently deleted for
  up to 365 days. Permanent deletion is available for a selected deleted entry.

- Connections identifies setup started in Saul. An inactive reservation can be
  explicitly released while preserving the saved credential and definition.

- **New** opens a borderless Notebook editor. History opens on Answer, with
  Details and Inspect alongside it. Long recorded text supports Find and Copy.

- History previews center the input when there is no metadata, collapse saved
  line breaks to spaces, and truncate long input after two lines.

- The Notebook reader shows the complete query. Long queries use body text and
  scroll with the answer.

- Failed requests stay out of History. The current result still shows the
  error and offers Retry. Diagnostics go to macOS Unified Logging.

## 0.3.0 — 2026-11-16

- Search the Action and Preset catalogs from both lookup composers.
- Main answers expose Reuse, Export and Delete, with recorded details below.
  Edit opens the retained draft separately.
- Draw includes an editable Sketch canvas for Make meme and can return GIFs
  for supported image generation presets.

## 0.2.2 — 2026-11-06

- Keep the native sidebar toggle symbol-only in both display modes by applying
  everyday label styles inside the navigation columns.

## 0.2.1 — 2026-11-06

- Shared symbol sheet and generated native/web mappings. Copy and Send use familiar
  symbols; Min Mode controls match across the main window and Quick Lookup.
- Consistent Connections, Action, Reuse and Min Mode wording across both apps.

## Earlier development

- Typed Write/Draw actions in the shared composer, Quick Lookup and History.
  Connections have stable keys; presets bind connection/capability/model/options.
  Illustration saves PNGs with save-only recovery, Download and frozen inspection.
  Separate API Keychain credentials and billing; no automatic provider fallback.

- Full-row disclosure hit targets across reading views and Settings, with keyboard
  activation and accessible expansion state.

- Readable prose spell checks with paragraph-aligned Original / Corrected columns,
  highlighted edits, expandable explanations, and a compact reading layout.
  Comparison parsing accepts standalone and same-line section labels.

- Look Up in EZ macOS Service fills a draft from selected text without sending or
  changing the clipboard; existing drafts and active work are protected.

- Reading-focused answers with an optional draft composer, quieter request details,
  stable input hints, visible keyboard focus in long forms, and empty-search recovery.
- Configuration edits survive Settings section changes and require an explicit
  choice before unsaved edits are discarded; repeatable native UI QA journeys.

- Persistent local code-signing identity and `make install` upgrades with signature
  validation, running-app checks, and a retained previous bundle for rollback.
- Scroll selectors directly, shared lookup/action keyboard commands, and a Shortcuts
  settings tab with recording, conflict checks, saved overrides, and Chrome navigation.
- Bottom lookup status line with saved token usage, first-text latency, and average
  response throughput after TTFT; unknown metrics remain unavailable.
- Yellow waiting/green reasoning activity light without generation spinners, with
  a stationary Reduce Motion alternative; the light stops permanently once
  answer/refusal text arrives.
- Native macOS dictionary, spelling check, and quick-answer interface.
- Direct Sign in with ChatGPT, protected account profiles, and streamed Responses.
- Account model/effort discovery and capability-dependent Fast requests.
- Local JSONL history, search, Markdown export, and cancellation recovery.
- Swift package, offline contract checks, formatting, macOS CI, and contributor guidance.
- Checksum-pinned SwiftLint/ShellCheck/actionlint, installed commit/push gates,
  warnings-as-errors and complete concurrency checking, and native-script typechecking.
- Dedicated lookup/settings views, immediate preference saving, accessible action
  labels, and correctly dismissible storage warnings.
- In-app Keychain explanation and detailed credential/signing documentation.
- Staged bundle packaging that preserves the previous app on signing failure.
- Compact Quick Lookup panel, global shortcut, menu-bar access, and Raycast query entry.
- Editable actions with generated inputs, named model presets, temporary overrides,
  and original request snapshots retained in history.
- Canonical surface responsibilities and shared, offline native preview tooling.
- Nonblocking credential restoration keeps the window responsive during Keychain access.
