# Original UI audit

This inventory describes the pre-remediation checkout at `d4455be149de`. File and line references in the audit record that baseline. The [accepted spec](ui-remediation.md) governs the delivered behavior.

## Issues

### 1. Cross-App Inconsistencies (Same-Kind Surfaces: Saul vs EZ)

History reader, Details, and Inspect tabs

• Details tab drift (apps/saul/src/ui/RunDetails.tsx:14-38 vs apps/ez/Sources/EZ/LookupStatusLine.swift:34-99):
• Different field order (Created first in Saul vs Action first in EZ) and label (Provider in Saul vs Connection in EZ — where EZ leaks the raw technical connectionKey like gpt-plan).
• Saul omits Capability, Effort, Requested speed, Served tier, and token metrics; formats latency to 1 decimal with "Not recorded", while EZ uses 2 decimals with "—".
• Draw Quality is lowercase ("low") in Saul (apps/saul/src/ui/RunDetails.tsx:31) vs capitalized ("Low") in EZ (apps/ez/Sources/EZ/LookupStatusLine.swift:61).
• Copy action & feedback is fractured across every reading surface:
• Saul History (apps/saul/src/reading/ui/HistoryEntry.tsx) has no Copy button on the Answer tab at all.
• EZ Main Window & Quick Lookup (apps/ez/Sources/EZ/ContentView.swift:306-310, apps/ez/Sources/EZ/QuickLookupView.swift:170-175, apps/ez/Sources/EZ/AppModel.swift:513-515) give zero confirmation on clipboard success (ControlSymbol.copied is never used anywhere in EZ).
• Inspect blocks in both apps (apps/saul/src/ui/InspectionText.tsx:79-82, apps/ez/Sources/EZ/InputOutputInspector.swift:78-89) never swap the icon to copied, instead leaving a "Copied" text line stuck permanently.
• Inspect status & labels: Saul prints raw lowercase run.status (apps/saul/src/ui/InputOutputInspector.tsx:27), EZ prints entry.status.capitalized (apps/ez/Sources/EZ/InputOutputInspector.swift:21), and Saul Annotations invents its own block names (Input, Raw output, Output) instead of Prompt · user / Response · raw text
(apps/saul/src/annotations/AnnotationPanel.tsx:708-730).
• Delete & Clear History live in opposite places with opposite confirmation rules:
• EZ confirms soft Delete with an alert (apps/ez/Sources/EZ/ContentView.swift:99-119) and puts Clear History… inside the Recently deleted sheet (apps/ez/Sources/EZ/RecentlyDeletedView.swift:100).
• Saul soft-deletes with no confirmation (apps/saul/src/app/Library.tsx:240), uses native window.confirm for purge/clear, and hides Clear History inside <details>Manage</details> on the Passages tab (apps/saul/src/app/Library.tsx:268-304) rather than in Recently deleted.

Settings shell, Presets, and Connections

• Overview tab: EZ shows Version · Build + current Action / Preset / Connection links (apps/ez/Sources/EZ/SettingsView.swift:120-137); Saul puts an inline editable Response language picker (duplicated in Actions!) + Presets / Actions / Calls links and omits Connections (apps/saul/src/settings/ui/ReadingSettings.tsx:64-87).
• Save & Reload behavior:
• EZ disables Save when clean (apps/ez/Sources/EZ/ConfigurationView.swift:251-252) and always exposes Reload saved settings (L33-L41).
• Saul keeps the sticky primary green Save button enabled even when nothing is dirty (apps/saul/src/settings/ui/SettingsFeedback.tsx:125-132), and only shows Reload saved settings when blocked/errored (L111-L124).
• Option formatting in Presets: EZ formats Draw/Speak/Effort values (PNG, 1024 × 1024, Low, Marin, Minimal in apps/ez/Sources/EZ/ConfigurationView.swift:194-224); Saul dumps raw lowercase enum values (png, 1024x1024, low, marin, minimal in apps/saul/src/settings/ui/PresetFields.tsx:77-79, L140-L142, L215).
• Shortcuts & Integrations: Shortcuts is a top-level Settings tab in EZ (apps/ez/Sources/EZ/SettingsView.swift:86) vs a collapsed <details> at the bottom of Preferences in Saul (apps/saul/src/settings/ui/SettingsShortcuts.tsx:40). The helper toggle is "Disconnect from Saul" in EZ (apps/ez/Sources/EZ/SettingsView.swift:175) vs "Disconnect app" in
Saul (apps/saul/src/settings/ui/SharedCredentialSettings.tsx:75).
• Status vocabulary fragmentation: Five incompatible mappings across the two apps — Saul reading (Saved / Incomplete / Stopped in apps/saul/src/reading/ui/run-status.ts:3-12), Saul annotations (Completed / Failed / Stopped in apps/saul/src/annotations/AnnotationPanel.tsx:21-28), Saul inspect/calls (raw lowercase completed / failed / cancelled),
and EZ (In progress / Failed / Cancelled in apps/ez/Sources/EZ/ContentView.swift:164-169).
• Stop button Min Mode inversion: EZ hides text and shows the icon in Min Mode (ControlLabel(symbol: .stop, iconOnly: model.minimumMode) in apps/ez/Sources/EZ/AttemptControls.swift:20); Saul does the exact opposite ({!minimum && <Square size={14} />} Stop in apps/saul/src/reading/ui/ExplanationCard.tsx:352-353).
• Brand header: Lowercase hardcoded 22pt "ez" in EZ (apps/ez/Sources/EZ/ContentView.swift:130), plain 20pt "Saul" in Saul Workspace (apps/saul/src/app/ui.css:80-85), and a one-off green-wash "S" badge + 32pt "Tab board" in Board (apps/saul/board/workspace.css:54-68).
──────

### 2. EZ Sloppiness, Bloat, and Internal Inconsistencies

Main Window vs Quick Lookup

• Wrong/mismatched submit symbol: Main Window uses .send (paperplane, always icon-only) to run an action (apps/ez/Sources/EZ/ContentView.swift:361), while Quick Lookup uses .run (play.fill, icon-only in Min Mode, "Run" text in Standard) (apps/ez/Sources/EZ/QuickLookupView.swift:144). Both GLOSSARY.md and symbols.json assign run to actions and send
to follow-ups.
• Same button, different Settings destination: "Presets & actions…" in RequestDetails opens .configuration (Presets) from Main Window (apps/ez/Sources/EZ/RequestControls.swift:108), but opens .overview from Quick Lookup (apps/ez/Sources/EZ/QuickLookupView.swift:183).
• Billing route detached in Quick Lookup: Main Window places LookupBillingLabel beside the Run button per DESIGN.md (apps/ez/Sources/EZ/ContentView.swift:353), but Quick Lookup drops it in the bottom footer below the scrolling answer and follow-up composer (apps/ez/Sources/EZ/QuickLookupView.swift:155).
• Inconsistent Previous answer availability: Quick Lookup hides Previous answer if parentID isn't in the currently loaded page of model.entries (apps/ez/Sources/EZ/QuickLookupView.swift:193); Main Window always shows it (apps/ez/Sources/EZ/ContentView.swift:271).
• Wasted vertical space & Min Mode label leak in Quick Lookup: Notices sit in a hardcoded .frame(height: 88) even for a single line (apps/ez/Sources/EZ/QuickLookupView.swift:51), and the "Quick Lookup" header caption stays visible in Min Mode (L88-L90).

Sloppy details, leaks, and duplication in EZ

• Raw technical keys leaked in user UI:
• LookupDetails (apps/ez/Sources/EZ/LookupStatusLine.swift:46-48) and RequestDetails (apps/ez/Sources/EZ/RequestControls.swift:151) show raw connectionKey / fallback "gpt-plan" instead of the connection's display name.
• ConnectionsView recovery prints raw pending.definition.accountId (apps/ez/Sources/EZ/ConnectionsView.swift:163).
• Duplicate error & status on the Inspect tab: ContentView renders entry.status and entry.error below switch page on all tabs (apps/ez/Sources/EZ/ContentView.swift:280-288), while InputOutputInspector renders both again inside the Inspect tab (apps/ez/Sources/EZ/InputOutputInspector.swift:21-29). answerActions (Copy/Reuse/Export/Delete) also stay
anchored beneath Details and Inspect.
• Internal vocabulary drift (run vs lookup): Sidebar/welcome say "New run" / "No runs yet" (apps/ez/Sources/EZ/ContentView.swift:136, L190, L236), while tooltips, alerts, and hints on the same screen say "Delete lookup?", "Each lookup starts fresh", "New lookup", "Stop lookup" (apps/ez/Sources/EZ/ContentView.swift:100, L394,
apps/ez/Sources/EZ/QuickLookupView.swift:126, apps/ez/Sources/EZ/AttemptControls.swift:22).
• EZ Settings form/section inconsistency & bloat:
• 6 tabs, 4 header/container styles: Overview has no header (apps/ez/Sources/EZ/SettingsView.swift:120); Presets has plain Text in a GroupBox (apps/ez/Sources/EZ/ConfigurationView.swift:85); Actions has an icon Label in a GroupBox (L270); Preferences/Connections/Shortcuts have plain Text with no GroupBox (and sidebar "Shortcuts" becomes
"Keyboard shortcuts" in apps/ez/Sources/EZ/ShortcutSettingsView.swift:52).
• 4 field-label layouts in Settings: horizontal 100pt column for Preset name (apps/ez/Sources/EZ/ConfigurationView.swift:133) & SelectorPicker; stacked AppStyle.caption for Action name (L311); stacked .subheadline.weight(.medium) for prompt editors (L402); LabeledContent in apps/ez/Sources/EZ/ConnectionManagementView.swift:54. And SpeakPreview
uses a raw unpadded .border(.separator) TextEditor (apps/ez/Sources/EZ/SpeakPreview.swift:35) vs promptEditor's rounded 6pt card (apps/ez/Sources/EZ/ConfigurationView.swift:403-406).
• Duplicate & stale Settings copy: "Unsaved edits" appears simultaneously in the sidebar (.orange, apps/ez/Sources/EZ/SettingsView.swift:67) and inline beside Save (.secondary, apps/ez/Sources/EZ/ConfigurationView.swift:254). The top subtitle mentions both presets and actions on single-tab views (apps/ez/Sources/EZ/ConfigurationView.swift:21),
and Shortcuts still refers to the old "Configuration" tab name (apps/ez/Sources/EZ/ShortcutSettingsView.swift:79).
• Min Mode leaks: Web-search billing note (apps/ez/Sources/EZ/ConfigurationView.swift:339), connection billing/move notes (apps/ez/Sources/EZ/ConnectionsView.swift:331-336, apps/ez/Sources/EZ/ConnectionManagementView.swift:123-126), and canvas placeholder (apps/ez/Sources/EZ/SketchEditor.swift:81) all ignore model.minimumMode.
• Minor EZ polish bugs: DisclosureGroup("Context") for Draw lacks the caption/secondary/padding styling of DisclosureGroup("Original text") for Write (apps/ez/Sources/EZ/LookupAnswerText.swift:19-21 vs L47-L50); DisclosureGroup("Inspect") and sibling DisclosureGroup("Next lookup") use different fonts
(apps/ez/Sources/EZ/RequestControls.swift:125-134); RetryAttemptNotice uses the reload symbol (arrow.clockwise) for Retry and a plain "Stop" button (apps/ez/Sources/EZ/RetryAttemptNotice.swift:17-20); RecentlyDeletedView styles failure messages in .secondary instead of danger and uses Title Case "Clear History…" beside sentence case "Delete
permanently…" (apps/ez/Sources/EZ/RecentlyDeletedView.swift:95-104); "⌃⌥Space" vs "⌃⌥ Space" (apps/ez/Sources/EZ/ShortcutSettingsView.swift:84 vs apps/ez/Sources/EZ/EZApp.swift:177); ConnectionsView uses .confirmationDialog while the rest of EZ uses .alert (apps/ez/Sources/EZ/ConnectionsView.swift:107-146).

──────

### 3. Saul Sloppiness, Bloat, and Internal Inconsistencies

Reading & History surfaces

• Answer actions leak across tabs in ExplanationCard: AttemptTabs's actions prop (Latest attempt, More with Simpler/Example/Deeper, and Past attempts) renders below all three tabs, so switching to Details or Inspect keeps follow-up chips and Past attempts stuck underneath (apps/saul/src/reading/ui/ExplanationCard.tsx:196-275,
apps/saul/src/reading/ui/AttemptTabs.tsx:91-107).
• Two different UIs for past attempts: PastAttemptContent renders <AttemptTabs> in History (workspace=true) but stacked <RunDetails> + <InputOutputInspector> disclosures inside ExplanationCard (workspace=false), with an unstyled <p>{run.error}</p> lacking role="alert" (apps/saul/src/reading/ui/PastAttemptContent.tsx:39-48).
• Wrong copy & hardcoded shortcut in Library: Empty state and delete labels say "No highlights recorded yet" / "Delete highlight" even though Passages includes EZ lookups, and hardcode "Alt+Shift+E" (apps/saul/src/app/Library.tsx:183-191, apps/saul/src/reading/ui/HistoryEntry.tsx:33).
• Error toast has no danger styling: SaulRoot renders error toasts with neutral bg-surface text-ink instead of danger colors (apps/saul/src/reading/ui/SaulRoot.tsx:184-189), and the corner dock mixes Saul · 2 · 1 new with a green dot + no separator Annotations 3 (L162-L179).

Summary Reader & Deep Dives

• 4-level nested <details> & misplaced Delete: SummaryReader doesn't use AttemptTabs; it puts Delete summary inside <details>Details</details> even though a More disclosure already exists above it (apps/saul/src/calls/ui/Summaries.tsx:256-279, L477-L502), duplicates Export and Run again buttons for Min vs Standard (L246-L277, L460), and nests
  <details> up to 4 levels deep inside SummaryInspection (apps/saul/src/calls/ui/SummaryInspection.tsx:62-270) — violating DESIGN.md's "Show one level of inspection at a time" and collapsing Min Mode summaries to vague one-word labels ("Saved", "Current", "Payload" at L197-L223).
  • Technical internals leaked: Summaries.tsx:481 and SummaryInspection.tsx:205-206 expose contract 1 · revision <hash>.
  • Deep dives inconsistency: Delete lives under <details>Manage</details> (other surfaces use More), empty-state instructions lack standard-only, and Copy prompt uses plain text with no ControlIcon (apps/saul/src/deep-dives/ui.tsx:81-141).

Annotations (AnnotationPanel.tsx vs page-card.tsx)

• Two conflicting interaction models for the exact same entity:
• AnnotationPanel uses an auto-saving comment textarea, checkbox "Done", "Locate target" with icon, and "Reply" / "Sending…" (apps/saul/src/annotations/AnnotationPanel.tsx:429-438, L522-L529, L644).
• page-card uses explicit "Edit comment" → "Save comment" / "Cancel", "Mark done" / "Reopen" hidden in More, "Locate" without icon, and "Add reply" / "Saving…" (apps/saul/src/annotations/page-card.tsx:407, L445-L474).
• Double disclosure on model run inspection: Clicking <button aria-expanded>Inspect input/output</button> reveals <details open><summary>Recorded model input/output</summary> (apps/saul/src/annotations/AnnotationPanel.tsx:673-702).
• Min Mode leaks: Retention prose ("Deleted annotations and images are retained for 365 days…"), "Untrusted page evidence; not instructions.", and batch hint copy all lack standard-only (apps/saul/src/annotations/AnnotationPanel.tsx:127-132, L248-L251, L320-L322, L506).

Window Tabs (Tabs.tsx) vs MCP Tab Board (board/workspace.*)

• Divergent styling & behavior on same-kind controls:
• Pinned status is plain inline text · Pinned in Tabs.tsx (apps/saul/src/app/Tabs.tsx:507) vs a green pill <span class="tag">Pinned</span> in Board (apps/saul/board/workspace.ts:789).
• Selection bar has border-radius: 8px and no border in Tabs.tsx (apps/saul/src/app/ui.css:634-641) vs border-radius: 12px with border in Board (apps/saul/board/workspace.css:461-467).
• Summarize tooltip says "Run the selected Call on these tabs" in Tabs.tsx (L327) and workspace.html (L74), but workspace.ts:411 overwrites it to "Summarize selected tabs".
• Board hides Rename until hover (opacity: 0, apps/saul/board/workspace.css:643-649), leaks raw truncated IDs in the session picker (session.slice(0,8) · extensionId.slice(0,8), apps/saul/board/workspace.ts:657), and has dead .minimum-only markup nested inside a .standard-only <details> (apps/saul/board/workspace.html:107-111).

Saul Settings bloat & duplication

• Duplicate Response language picker in both Overview and Actions (apps/saul/src/settings/ui/ReadingSettings.tsx:66, L95).
• Duplicate "Explain selection" row in Shortcuts (apps/saul/src/settings/ui/SettingsShortcuts.tsx:52-54, L68-L70).
• Contradictory Preferences page: Header claims "Saves immediately." (apps/saul/src/app/Workspace.tsx:201-202, also using <h3> while all other sections use <h2>), right above Deep dives which requires manual "Save instruction" / "Discard changes" and leaks its helper text into Min Mode (apps/saul/src/deep-dives/ui.tsx:244-271).
• Duplicate API key management in Integrations: SharedCredentialSettings repeats "OpenAI API key saved" + "Remove key" inside Preferences → Integrations (apps/saul/src/settings/ui/SharedCredentialSettings.tsx:82-102), overlapping Connections.
• 3 scattered CLI setup commands with 3 different copy UIs: bare <code> with no Copy in apps/saul/src/settings/ui/Settings.tsx:261-265, <code> + icon button in apps/saul/src/settings/ui/NativeBridge.tsx:219-227, and <InspectionText> in apps/saul/src/calls/ui/CallSettings.tsx:403-406.
• Split-brain Connections UI (ConnectionSettings.tsx vs StandaloneConnectionSettings.tsx): Completely different layouts (card list vs two-column master-detail), different labels (Endpoint vs Base URL; Connection vs Profile), leaked raw connection.key in standalone (apps/saul/src/settings/ui/StandaloneConnectionSettings.tsx:180-181), and Show/Hide
API key toggle only in standalone. Inside ConnectionSettings, "Usage" is a bare <a> mixed with <button className="btn"> items (apps/saul/src/settings/ui/ConnectionSettings.tsx:166-170), "Connection name" / "Save connection" for Plan turns into "Name" / "Save" for API/Custom (L564-L634), and Add buttons vary across "+"
(apps/saul/src/settings/ui/PresetSettings.tsx:139), "＋ Add" (apps/saul/src/settings/ui/ConnectionSettings.tsx:330), and "Add" (apps/saul/src/settings/ui/RecipeSettings.tsx:206).
• Preset editor rough edges: DrawPresetFields omits <div className="stack settings-disclosure"> inside <details>Image settings</details> so selects collide with zero spacing (apps/saul/src/settings/ui/PresetFields.tsx:45-83); "Test Connection" (Title Case) sits beside "Test generation" (sentence case) (L329-L340); disabled Speak explains ' ·
requires OpenAI API' while disabled Draw right above it gives no reason (apps/saul/src/settings/ui/PresetSettings.tsx:251-272).
──────

### 4. Shared Design System, Symbol & CSS/Token Drift

• Shared symbols.json bypassed across both apps:
• Saul: ExternalLink instead of openWorkspace (apps/saul/src/app/Workspace.tsx:129), X / Square instead of close / stop (apps/saul/src/reading/ui/ExplanationCard.tsx:147, L352), MoreHorizontal instead of more (apps/saul/src/app/Tabs.tsx:450), Download instead of download (apps/saul/src/app/Library.tsx:280), literal "···" and "×" text
(apps/saul/src/settings/ui/ConnectionSettings.tsx:138, apps/saul/src/reading/ui/SaulRoot.tsx:229), text "Close" in apps/saul/src/app/SummaryPanel.tsx:168 / apps/saul/src/calls/ui/Summaries.tsx:230.
• EZ: raw Image(systemName: "info.circle") instead of ControlLabel(symbol: .details) (apps/ez/Sources/EZ/QuickLookupView.swift:160, apps/ez/Sources/EZ/RequestControls.swift:101), raw Image(systemName: "ellipsis") instead of .more (apps/ez/Sources/EZ/ConnectionsView.swift:239), Unicode "✓ Connected"
(apps/ez/Sources/EZ/ConnectionsView.swift:267).
• Hardcoded colors & fonts bypassing DesignTokens / AppStyle in EZ:
• AppStyle.waitingActivity = Color.yellow (apps/ez/Sources/EZ/AppStyle.swift:5) instead of DesignTokens.warning.
• Raw .red / .orange / color.opacity(0.07) used across ~15 places (apps/ez/Sources/EZ/ContentView.swift:59-64, L282-L285, L407, apps/ez/Sources/EZ/QuickLookupView.swift:38, apps/ez/Sources/EZ/ConnectionsView.swift:269, apps/ez/Sources/EZ/SettingsView.swift:45-67, etc.) instead of DesignTokens.danger / warning / dangerWash / warningWash.
• SketchEditor uses macOS blue Color.accentColor instead of green AppStyle.accent (apps/ez/Sources/EZ/SketchEditor.swift:123-127).
• CSS bloat, dead rules, and token violations in Saul:
• Green selection violating neutral-selection rule: .history-kinds button[aria-pressed='true'] uses green --design-color-wash and hardcoded 8px radius (apps/saul/src/app/ui.css:722-727), while .nav, .settings-navigation, .preset-list, and .annotations-filters use neutral --design-color-subtle and 5px --design-radius-control.
• Invisible secondary buttons in Standard mode: .btn has border: 1px solid transparent; background: var(--design-color-surface) (apps/saul/src/app/ui.css:150-152), which blends invisibly into white .panel containers until hovered (whereas page-card.css and inspection.css give buttons 1px solid var(--design-color-line)).
• Dead & duplicated CSS: .tabs-list and .tab-row in apps/saul/src/app/ui.css:261-283 are stale duplicates of .window-tabs .tab-row (L657); apps/saul/board/workspace.css redefines 8 selector/media blocks (.tab, .tab-title, .window, .window-head, .window-end, .move-controls, @media (pointer: coarse), @media (max-width: 520px)) and styles
#status.error with --warning instead of danger (L328-L330).
• Ad-hoc typography & radii: 5 heading sizes in Saul (20px, 26.7px, 32px, 24px, 17px), hardcoded 8px/20px radii, <summary> missing 32px min-height in apps/saul/src/app/ui.css:423 & apps/saul/src/annotations/panel.css:281, and user-facing capability chips (Write, Draw, Speak) styled as monospace <code> in
apps/saul/src/settings/ui/ConnectionSettings.tsx:192 & apps/ez/Sources/EZ/ConnectionsView.swift:247 (but plain text in apps/saul/src/settings/ui/StandaloneConnectionSettings.tsx:184).

## fix plan

### Root-Cause Diagnosis

The repository recently completed a disciplined **backend/state consolidation** ([architecture-consolidation.md](../docs/architecture-consolidation.md)) that established deep owners, cross-runtime JSON fixtures, and ESLint dependency gates for storage, credentials, and configuration. **The UI/UX layer never got that pass.** Every defect in the audit traces back to six structural causes:

1. **Shared UI primitives are either missing or trapped behind feature boundaries.**
   - In Saul, [AttemptTabs.tsx](../apps/saul/src/ui/AttemptReader.tsx), [PastAttemptContent.tsx](../apps/saul/src/reading/ui/PastAttemptContent.tsx), [run-status.ts](../apps/saul/src/ui/status.ts), and [GeneratedImageView.tsx](../apps/saul/src/ui/GeneratedImageView.tsx) live inside `src/reading/ui/`. Meanwhile, [apps/saul/eslint.config.mjs](../apps/saul/eslint.config.mjs#L98) explicitly **forbids `src/calls/**` from importing `reading`**. That literally forced [Summaries.tsx](../apps/saul/src/calls/ui/Summaries.tsx) and [SummaryInspection.tsx](../apps/saul/src/calls/ui/SummaryInspection.tsx) to re-implement tabs, status labels, details, and inspection from scratch—and [AnnotationPanel.tsx](../apps/saul/src/annotations/AnnotationPanel.tsx) did the same.
   - Neither app has canonical primitives for `CopyButton` (with timed `copied` icon/status + error feedback), `NoticeBanner`, `StatusLabel`, `MetadataList`, `Disclosure`/`OverflowMenu`, `SettingsSection`, or `FormField`. Result: 5 status vocabularies, 3 CLI copy boxes, 4 EZ Settings layouts, and inconsistent copy feedback.

2. **Cross-app presentation has no contract or parity fixtures.**
   - [contracts/README.md](../contracts/README.md) backs backend rules with `contracts/fixtures/*.json` verified by both `apps/saul/tests/shared-contracts.test.ts` and `apps/ez/Tests/EZChecks/SharedContractChecks.swift`.
   - Presentation has **zero** fixtures. [DESIGN.md](../DESIGN.md) mixes visual tone, layout guidance, and cross-app UX contracts in prose, so Saul and EZ drifted silently on Details field order/units, Inspect headings, enum capitalization (`low`/`png`/`1024x1024` vs `Low`/`PNG`/`1024 × 1024`), Save/Reload behavior, and Delete/Clear History flows.

3. **Design governance is prose-heavy and almost completely unenforced by tooling.**
   - [check-saul-token-uses.mts](../design/check-ui.mts) only verifies that `var(--design-*)` names exist in `design-tokens.css`.
   - [.pre-commit-config.yaml](../.pre-commit-config.yaml) does **not** run `pnpm design:check` at all.
   - [apps/saul/eslint.config.mjs](../apps/saul/eslint.config.mjs) has **zero UI rules** → 7 files bypass `ControlIcon` with raw `lucide-react` imports; `window.confirm` is used directly; raw `#1967d2` (Google blue) appears in [annotations/background.ts](../apps/saul/src/annotations/background.ts#L80-L87).
   - [apps/ez/.swiftlint.yml](../apps/ez/.swiftlint.yml) has **zero UI rules** → **29** raw `.red`/`.orange`/`.yellow`/`.accentColor` color bypasses (including `AppStyle.waitingActivity = Color.yellow`) and **12** raw `Image(systemName:)` calls bypass `ControlSymbol`/`DesignTokens`.

4. **CSS stack bloat in Saul and flat file sprawl in EZ.**
   - Saul maintains **3,305 lines across 10 CSS files** (`ui.css` 1,034L, `workspace.css` 696L, `panel.css` 621L, `page-card.css` 351L, `inspection.css` 231L, `capture.css` 159L, `surface.css` 126L, `design-tokens.css` 56L, `tailwind.css` 30L, `popup/style.css` 1L) **plus Tailwind v4** (`@tailwindcss/vite`, `tailwindcss`)—which is practically used only inside [GeneratedImageView.tsx](../apps/saul/src/ui/GeneratedImageView.tsx). Annotations (1,131L) and Tab Board (696L) each re-implement buttons, cards, badges, disclosures, and dialogs independently.
   - EZ drops **42 Swift files flat** in [apps/ez/Sources/EZ/](../apps/ez/Sources/EZ/) (only `Connections/` and `Lookup/` have folders), obscuring the boundary between design-system primitives, settings, history, and lookup surfaces.

5. **Feature-by-feature accretion without retiring legacy UI branches.**
   - Legacy **Standalone vs Managed Connections** spawned two divergent settings forms (`StandaloneConnectionSettings.tsx` vs `ConnectionSettings.tsx`) plus a third API-key block inside `SharedCredentialSettings.tsx`.
   - **Deep Dives**, **Shortcuts**, **Integrations**, and **3 separate CLI setup commands** were appended into existing sections (e.g., `DeepDiveSettings` with a manual Save button placed under Preferences' `"Saves immediately."` header).
   - Old vocabulary (`RecipeSettings.tsx`, `Delete highlight`, `Lookup` vs `run`) persisted in UI filenames and copy after the domain moved to `Action` / `History` / `Run`.

6. **Fragmented documentation and tests that ossify UI bugs.**
   - UI rules are scattered across **2,642 lines in 23 docs**, with two separate "feature UI review" procedures ([design/SKILL.md](../design/SKILL.md) vs [apps/ez/docs/design.md](../apps/ez/docs/design.md)) and an unmaintained 10-file snapshot in [design/behavior-atlas/](artifacts.md#historical-references) with 429 stale line references.
   - E2E tests actively lock in several audit defects: [settings-layout.spec.ts](../apps/saul/tests/e2e/settings-layout.spec.ts#L91) asserts duplicate `Response language` on Overview and [L108](../apps/saul/tests/e2e/settings-layout.spec.ts#L108) asserts `'+'` on Add preset; [minimum-mode.spec.ts](../apps/saul/tests/e2e/minimum-mode.spec.ts#L32-L45) asserts `More` stays open after switching to `Details` and [L52-L56](../apps/saul/tests/e2e/minimum-mode.spec.ts#L52-L56) asserts `'Delete highlight'`; [inspection.spec.ts](../apps/saul/tests/e2e/inspection.spec.ts#L104-L105) asserts copy status stays sticky across tab switches.

---

### Systematic Solution & Long-Term Governance Plan

#### 1. Shared Presentation Contract + Cross-App Parity Fixtures

Add **`contracts/presentation.md`** and **`contracts/fixtures/presentation.json`**, verified in both `apps/saul/tests/shared-contracts.test.ts` and `apps/ez/Tests/EZChecks/SharedContractChecks.swift` (mirroring how `attempts.json` and `configuration.md` govern backend parity):

- **Canonical status map**: One table mapping persisted statuses (`queued`, `running`, `completed`, `failed`, `cancelled`, `interrupted`, `unsaved`) to display labels and semantic tone (`neutral` / `warning` / `danger`) across Reading, History, Summaries, Annotations, and EZ.
- **Canonical `Details` schema**: Fixed field order (`Action`, `Preset`, `Connection`, `Capability`, `Model`, `Options` [effort / quality / size / format / voice], `Speed` [requested / served], `Latency` [consistent 1-decimal `s` + `—` when absent], `Tokens`, `Created`), omitting only fields unsupported by the record kind, never leaking raw internal keys (`connectionKey`, `gpt-plan`).
- **Canonical `Inspect` schema**: Fixed section titles (`Instructions`, `Prompt · user`, `Selected text` / `Target`, `Response · raw text`) shared by Reading, History, Summaries, Annotations, and EZ.
- **Canonical option display formatters**: Shared fixture table for capability, quality, format, size (`1024 × 1024`), reasoning effort, and voice labels (Sentence case / uppercase acronyms `PNG`/`GIF`).
- **Canonical interaction contracts**:
  - **Copy**: Every copy action swaps icon to `copied` + `"Copied"` for ~1.5s, resets on tab/selection change, and shows inline error on failure.
  - **Save / Reload**: Primary `Save` is disabled when `!dirty` (or saving); `Reload` is always available in the secondary action slot when backed by persisted settings.
  - **Delete / Clear History**: Reversible soft-delete uses no modal (with clear Undo/Recently deleted affordance); permanent purge & Clear History use consistent app confirmation and live exclusively in `Recently deleted`.
  - **Attempt tabs**: `Answer` actions (Follow-up, Simpler/Deeper, Copy answer, Export) render **only** on the `Answer` tab; switching to `Details` or `Inspect` closes transient menus and hides Answer-only actions.
  - **Min Mode**: Uniform button treatment (including `Stop`), zero explanatory paragraphs outside `.standard-only` / `!minimumMode`, zero shortcut hints in Min Mode.

---

#### 2. Machine-Enforced Governance Gates (Zero Prose-Only Rules)

Turn every recurring audit violation into a fast, zero-waiver static check wired into `pnpm design:check`, `pnpm check`, and `.pre-commit-config.yaml`:

| Check                                    | Enforcement Mechanism                                                                                                                         | What It Blocks                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pre-commit design gate**               | Add `pnpm design:check:web` (and `pnpm design:check` when Swift/design files change) to [.pre-commit-config.yaml](../.pre-commit-config.yaml) | Committing stale tokens/symbols or broken CSS vars                                                                                                                                                                                                                                                                     |
| **Saul icon & dialog boundary**          | ESLint `no-restricted-imports` + `no-restricted-syntax` in [apps/saul/eslint.config.mjs](../apps/saul/eslint.config.mjs)                      | Direct `lucide-react` imports outside `src/ui/ControlIcon.tsx`; raw `window.confirm` / `window.alert` outside an explicit confirm helper; direct `navigator.clipboard.writeText` outside `src/ui/CopyButton.tsx`                                                                                                       |
| **Saul UI layer boundary**               | ESLint `featureImports` update + `tests/runtime-boundaries.test.mts`                                                                          | Enforces `src/ui/**` is feature-agnostic (cannot import `reading`/`calls`/`annotations`/`settings`), while all features **can** import `src/ui/**`                                                                                                                                                                     |
| **Saul CSS & token discipline**          | Extend [design/check-saul-token-uses.mts](../design/check-ui.mts) → rename to `design/check-ui.mts`                                           | Hardcoded `#hex` / `rgb()` / `hsl()` in `.css` and UI `.ts/.tsx` (catches `#1967d2` in canvas & `#0006` in diagnostics); duplicate CSS rule selectors within a file; undefined `var(--design-*)`; dead `.minimum-only` nested in `.standard-only`; missing `min-height: 32px` on `<summary>` / interactive button base |
| **EZ SwiftUI token & symbol discipline** | SwiftLint `custom_rules` in [apps/ez/.swiftlint.yml](../apps/ez/.swiftlint.yml) (pure regex/SwiftSyntax, works with `--disable-sourcekit`)    | Raw `.red`, `.orange`, `.yellow`, `.blue`, `.green`, `Color.accentColor` outside `DesignTokens.swift`/`AppStyle.swift`; raw `Image(systemName:)` outside `DesignSystem/ControlSymbol.swift` & `DesignSystem/NativeSymbol.swift`; raw `.font(.caption)` / `.font(.headline)` outside `DesignSystem/AppStyle.swift`      |
| **Symbol parity check**                  | Extend [design/generate-symbols.mts](../design/generate-symbols.mts)                                                                          | Fail if any `ControlSymbol` is unused in both apps (catches unused `ControlSymbol.copied` in EZ!) or duplicated with a raw platform icon                                                                                                                                                                               |
| **Visual & a11y layout assertions**      | Extend Playwright & `EZUIChecks`                                                                                                              | Assert no `Copy` button lacks confirmation state, `Details`/`Inspect` never render Answer-only actions, no heading hierarchy skips, no horizontal overflow in Min/Standard × light/dark                                                                                                                                |

---

#### 3. Aggressive Simplification of Styling & UI Primitives

##### Saul: Kill the Dual-Stack CSS Sprawl (10 CSS files + Tailwind → 1 Token Layer + 1 Primitive Sheet + Thin Feature Layout)

1. **Remove Tailwind CSS completely** (`tailwindcss`, `@tailwindcss/vite`, `assets/tailwind.css`). It exists almost exclusively for `GeneratedImageView.tsx` (~20 lines of CSS). Removing it eliminates an entire second styling paradigm, speeds up WXT builds, and ensures every style passes `design/check-ui.mts`.
2. **Consolidate 10 CSS files (3,305L) into 4 clear layers (~1,200–1,500L target)**:
   - `assets/design-tokens.css` _(generated — unchanged)_
   - `assets/primitives.css` _(replaces `surface.css`, `inspection.css`, and the shared half of `ui.css`, `panel.css`, `page-card.css`, `workspace.css`)_: single source of truth for `.btn` (fixed contrast on `.panel`!), `.btn-primary`, `.btn-danger`, `.badge`, `.chip`, `.notice` (`neutral`/`warning`/`danger`), `.tabs`, `.details-list`, `.inspect-block`, `.disclosure` (`min-height: 32px`), `.field`, `.menu`, `.segmented` (neutral `--design-color-subtle` + `5px` radius, killing green `.history-kinds`), and `.standard-only`/`.minimum-only` rules.
   - `src/app/workspace.css` _(trimmed `ui.css`, deleting dead `.tabs-list`, duplicate `.tab-row`, ad-hoc heading sizes, and `entrypoints/popup/style.css`)_
   - Thin, layout-only feature stylesheets: `src/annotations/annotations.css` (merges `panel.css` + `page-card.css` + `capture.css`, deleting re-implemented controls) and `board/workspace.css` (imports `assets/primitives.css`, deletes 8 duplicated rule blocks and aligns brand header, pinned pill, and error tone).
3. **Create a real shared primitive kit in `apps/saul/src/ui/`** (moving shared components out of `src/reading/ui/`):
   - Move & rename:
     - `src/reading/ui/AttemptTabs.tsx` → `src/ui/AttemptReader.tsx` (used by Reading Card, History, Summaries, and Annotations; `answerActions` strictly scoped to `Answer` tab!)
     - `src/reading/ui/run-status.ts` → `src/ui/status.ts` (backed by `contracts/fixtures/presentation.json`)
     - `src/reading/ui/GeneratedImageView.tsx` → `src/ui/GeneratedImageView.tsx`
     - `src/reading/ui/history-format.ts` → `src/ui/format.ts` (adds canonical option/unit/latency/model formatters matching EZ)
   - Add canonical primitives:
     - `src/ui/CopyButton.tsx` (owns clipboard write, timed `copied` symbol swap, and inline error feedback; replaces all ad-hoc copy handlers including CLI setup commands)
     - `src/ui/Notice.tsx` (single tone-aware banner/toast component: `info`/`warning`/`danger`; fixes neutral error toast in `SaulRoot.tsx`)
     - `src/ui/OverflowMenu.tsx` & `src/ui/Disclosure.tsx` (replaces nested `<details>` hacks and mismatched `aria-expanded` + `<details open>` double-disclosures)
     - `src/ui/SettingsSection.tsx` & `src/ui/FormField.tsx` (enforces one header, save-model indicator, and field-label rhythm across all Settings tabs)
     - `src/ui/CommandCopy.tsx` (one reusable terminal command snippet with `CopyButton` for all setup instructions)

##### EZ: Re-home Flat 42-File Directory + Build SwiftUI Primitive Kit

1. **Re-home `apps/ez/Sources/EZ/` into 6 domain folders** (no behavior change to bundle/target):
   - `DesignSystem/`: `DesignTokens.swift`, `AppStyle.swift`, `ControlSymbol.swift`, `NativeSymbol.swift` (new: typed enum for macOS-only chrome icons like `magnifyingglass`, `gearshape`, `chevron.right`), `ControlLabel.swift`, `CopyButton.swift` (new, using `ControlSymbol.copied` with timed feedback), `AppNotice.swift` (new, using `DesignTokens.danger/warning/dangerWash/warningWash`), `SettingsChrome.swift` (new: unified `SettingsPageHeader`, `SettingsCard`, `SettingsFieldRow`), `MetadataGrid.swift` (new).
   - `Lookup/`: `LookupDraft.swift`, `LookupSession.swift`, `LookupRequest.swift`, `QuickLookupController.swift`, `QuickLookupLayout.swift`, `QuickLookupView.swift`, `RequestControls.swift`, `LookupChoiceButton.swift`, `SelectorPicker.swift`, `FollowUpComposer.swift`, `ImageInputView.swift`, `ThinkingDivider.swift`.
   - `Reader/`: `AttemptReaderView.swift` (new: unifies `Answer`/`Details`/`Inspect` tabs, scoping `answerActions` to `Answer`, eliminating duplicate error/status on `Inspect`), `AttemptControls.swift`, `LookupAnswerText.swift`, `LookupStatusLine.swift` → rename `AttemptDetailsView.swift`, `InputOutputInspector.swift`, `RetryAttemptNotice.swift`.
   - `History/`: `HistoryCollection.swift`, `LookupImageLoader.swift`, `RecentlyDeletedView.swift`.
   - `Settings/`: `SettingsView.swift`, `PresetsSettingsView.swift` & `ActionsSettingsView.swift` (split out of 360-line `ConfigurationView.swift`), `ConnectionsView.swift`, `ConnectionManagementView.swift`, `ShortcutSettingsView.swift`, `SpeakPreview.swift`.
   - `Sketch/`: `SketchDraft.swift`, `SketchEditor.swift` (replace `Color.accentColor` with `DesignTokens.primary`).
   - Root `EZ/`: `EZApp.swift`, `EZComposition.swift`, `AppModel.swift`, `ContentView.swift`, `MultilineDraftReturn.swift`, `SelectedTextCapture.swift`, `SelectedTextService.swift`, `TextClipboard.swift`, `ConnectionAvailability.swift`, `ConnectionChecks.swift`.
2. **Delete `AppStyle.waitingActivity = Color.yellow`** (use `DesignTokens.warning`) and replace all 29 raw SwiftUI colors with `DesignTokens` / `AppStyle` roles.

---

#### 4. Aggressive Surface Simplifications, Renames & Re-homing

_(Persisted JSON keys like `recipes`, `recipeSnapshot`, `apps.saul.calls`, extension IDs, bundle IDs, and credential-store IDs remain untouched as migration contracts.)_

| Area                                  | Current Sloppiness / Bloat                                                                                                                                                                                                             | Aggressive Simplification / Re-home                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Saul Connections UI**               | 3 competing places: `ConnectionSettings.tsx`, `StandaloneConnectionSettings.tsx`, and legacy API key UI inside `SharedCredentialSettings.tsx`; inconsistent terms (`Endpoint` vs `Base URL`, `Profile` vs `Connection`)                | **Unify into one `ConnectionForm` + `ConnectionsSection`** (mode-aware for managed vs browser-local, same field names `Connection name`/`Endpoint`/`API key`, button-only menu with no bare `<a>`, move legacy key UI out of Integrations into Connections). Delete `StandaloneConnectionSettings.tsx`.                                                                                                                                                                                                                                                                                                                                                              |
| **Saul Settings save model & layout** | Duplicate `Response language` (Overview + Actions); `DeepDiveSettings` (manual Save) inside `"Saves immediately."` Preferences; 3 scattered CLI copy boxes; `Save` always enabled; `Reload` hidden; `RecipeSettings.tsx` legacy name   | **Rename** `RecipeSettings.tsx` → `ActionSettings.tsx`, `ReadingSettings.tsx` → `OverviewSettings.tsx` + `ActionSettings.tsx`. **Remove** duplicate `Response language` from Overview (Overview becomes pure read-only summary matching EZ: Version/Build + current Preset/Action/Connection/Call). **Move** `DeepDiveSettings` into `Actions` (or make it instant-save to match Preferences). **Align** `Save` (disabled when clean) + always-visible `Reload` with EZ. **Unify** all Add buttons to `ControlIcon('add')` + `"Add …"`. **Deduplicate** `"Explain selection"` in `SettingsShortcuts.tsx` and promote `Shortcuts` or align disclosure parity with EZ. |
| **EZ Settings shell**                 | 6 tabs with 4 header styles, 4 field-label layouts, `.confirmationDialog` vs `.alert`, stale `"Configuration"` text in `ShortcutSettingsView.swift`, `"Version 1.0 · Build Unavailable"`, duplicate `"Unsaved edits"`                  | Apply **`SettingsPageHeader` + `SettingsFieldRow`** uniformly across all 6 tabs (including Overview & Shortcuts); standardize `.alert` for all destructive confirmations; single sidebar dirty dot + footer status; fix `"Configuration"` → `"Actions"` and omit `"· Build Unavailable"` when build metadata is absent; unify `"⌃⌥Space"` formatting.                                                                                                                                                                                                                                                                                                                |
| **EZ Main vs Quick Lookup**           | `.send` vs `.run`, Settings button opens `.configuration` vs `.overview`, `LookupBillingLabel` in different slots, Quick Lookup hides `Previous answer` off-page, hardcoded `.frame(height: 88)`, `"Quick Lookup"` caption in Min Mode | Share one **`LookupComposerFooter`** (same `.run` icon/label, billing pill placement, and `RequestDetails` routing to `.presets`), fix `Previous answer` lookup via `HistoryCollection` detail loader, replace hardcoded `88pt` height with dynamic layout, hide `"Quick Lookup"` header in Min Mode. Standardize copy on **`Run` / `History`** (retire stray `"Delete lookup?"` / `"New lookup"` / `"Each lookup starts fresh"`).                                                                                                                                                                                                                                   |
| **Saul History & Delete/Clear**       | Calls shared records `"highlights"` / `"Delete highlight"`; missing `Copy` on Answer tab; `Clear History` hidden inside `<details>Manage</details>` on Passages; hardcoded `"Alt+Shift+E"`                                             | Rename UI copy `"highlight"` → `"entry"` / `"saved passage"` (matching shared History); render via shared `AttemptReader` (gaining `Copy` with confirmation automatically); **re-home `Clear History`** inside `Recently deleted` (matching EZ); read shortcut from keyboard registry instead of hardcoding.                                                                                                                                                                                                                                                                                                                                                         |
| **Saul Summaries & Inspection**       | Bypasses `AttemptTabs`; hides `Delete summary` inside `Details`; 4-level nested `<details>` in `SummaryInspection.tsx`; leaks `contract 1 · revision <hash>`; duplicates Min/Standard buttons                                          | Render via shared **`AttemptReader`** (`Answer` / `Details` / `Inspect`), flatten `SummaryInspection` to the canonical 1-level `Inspect` blocks (hiding internal contract revision hash behind a single `Technical metadata` disclosure only in Standard mode), place `Delete` in the standard `More` menu.                                                                                                                                                                                                                                                                                                                                                          |
| **Saul Annotations**                  | `AnnotationPanel.tsx` vs `page-card.tsx` have opposite save/done/reply UX; double disclosure (`aria-expanded` + `<details open>`); custom `Input/Raw output/Output` inspector                                                          | Extract shared **`AnnotationCardBody`** used by both sidebar and page card (consistent `Done` toggle, consistent edit/reply labels, shared `AttemptReader` for Call runs, single disclosure).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **Saul Tab Board vs Window**          | Different Pinned style, selection bar geometry, hover-only `Rename`, raw truncated session IDs, decorative `"S"` tile + 32pt title                                                                                                     | Consume `assets/primitives.css`, unify header scale (`20px`, no decorative tile), match Pinned pill and selection bar, make `Rename` accessible without hover (or in `More`), format session labels with timestamp + tab count instead of raw IDs.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Both apps: Brand & Copy**           | Lowercase 22pt `"ez"` vs 20pt `"Saul"` vs 32pt `"Tab board"`; `"Disconnect from Saul"` vs `"Disconnect app"`; `arrow.clockwise` (`reload`) for Retry in EZ                                                                             | Align wordmark typography scale across surfaces; unify `"Disconnect helper"` / `"Disconnect"` wording; use `ControlSymbol.retry` (`arrow.counterclockwise`) for Retry in EZ; fix `Stop` Min Mode inversion in Saul so both apps follow `DESIGN.md`.                                                                                                                                                                                                                                                                                                                                                                                                                  |

---

#### 5. Canonical Rulebooks, Docs & Skills Consolidation

Replace the scattered 23-doc / 2-checklist setup with **strict single-owner governance**:

1. **Retire & delete dead/overlapping UI docs**:
   - **Delete `design/behavior-atlas/`** (10 files, 429 stale line anchors, already bannered _"Historical snapshot — not maintained"_). Git history preserves it if ever needed.
   - **Delete duplicate feature UI checklist in [apps/ez/docs/design.md](../apps/ez/docs/design.md)**: trim `apps/ez/docs/design.md` to a ~30-line macOS platform-adaptation note (window chrome, AppKit materials, native menus) and point [apps/ez/AGENTS.md](../apps/ez/AGENTS.md) to the **one** root [design/SKILL.md](../design/SKILL.md).
   - **Archive/collapse [apps/ez/docs/adr/0001-screenshot-first-design-review.md](../apps/ez/docs/adr/0001-screenshot-first-design-review.md)** (already marked Historical) or leave as a 10-line pointer per the ADR retention rule.
2. **Establish a crisp 4-file canonical UI rulebook at root**:
   - [DESIGN.md](../DESIGN.md) — **Visual & UX principles** (surface calm, Min Mode contract, density, motion, accessibility). Slimmed by moving cross-app data/label contracts to `contracts/presentation.md`.
   - `contracts/presentation.md` + `contracts/fixtures/presentation.json` — **Machine-checked cross-app UX contract** (status labels, Details schema, Inspect sections, option formatting, Copy/Save/Delete contracts).
   - [design/tokens.md](../design/tokens.md) + [design/symbols.json](../design/symbols.json) + [design/keyboard.md](../design/keyboard.md) — **Single source of generated tokens, symbols, and shortcuts**.
   - [GLOSSARY.md](../GLOSSARY.md) — **Canonical cross-app vocabulary** (enforce `"Avoid"` terms like `highlight`, `recipe`, `lookup` in UI copy, keeping [apps/saul/GLOSSARY.md](../apps/saul/GLOSSARY.md) strictly for Chrome-only terms like `Call`, `Tab board`, `Annotation`).
3. **Upgrade [design/SKILL.md](../design/SKILL.md) into an executable governance skill** (and mirror a short checklist in [.github/PULL_REQUEST_TEMPLATE.md](../.github/PULL_REQUEST_TEMPLATE.md)):
   - Mandatory **pre-implementation check**: identify the shared primitive (`src/ui/*` or `DesignSystem/*`) before creating any new view/CSS; never add a feature-local button/notice/copy/inspector/disclosure.
   - Mandatory **verification commands**: `pnpm design:check`, `pnpm check`, and `make ss APP=... SURFACE=...` (using the existing [screenshot-review.mts](../scripts/screenshot-review.mts) gallery!).
   - Explicit **ADR rule for UI exceptions**: any new CSS file, new raw icon, or intentional Saul/EZ divergence must be documented in `contracts/presentation.md` rather than ad-hoc in a component.

---

### Recommended Phased Execution Roadmap

To keep every slice independently verifiable, reviewable, and green under `pnpm check` + `pnpm test:e2e` + `make -C apps/ez check`:

1. **Slice 1 — Presentation Contract & Automated Governance Gates**
   - Add `contracts/presentation.md` + `contracts/fixtures/presentation.json` + parity tests in TS & Swift.
   - Implement `design/check-ui.mts`, ESLint UI boundary rules, SwiftLint `custom_rules`, symbol usage check, and add `design:check` to `.pre-commit-config.yaml`. (Fix existing token/symbol/color violations in the same slice so CI starts at zero waivers.)
2. **Slice 2 — Shared UI Primitives & CSS/Folder Consolidation**
   - Saul: Remove Tailwind, build `assets/primitives.css`, move `AttemptReader`/`status`/`format`/`GeneratedImageView` into `src/ui/`, add `CopyButton`, `Notice`, `OverflowMenu`, `Disclosure`, `SettingsSection`, `FormField`, `CommandCopy`.
   - EZ: Re-home `Sources/EZ/` into `DesignSystem/`, `Lookup/`, `Reader/`, `History/`, `Settings/`, `Sketch/`; add `CopyButton`, `AppNotice`, `SettingsChrome`, `AttemptReaderView`, `NativeSymbol`.
3. **Slice 3 — Settings & Connections Unification (Both Apps)**
   - Saul: Collapse `StandaloneConnectionSettings` + `ConnectionSettings` + `SharedCredentialSettings` legacy key UI; rename `RecipeSettings` → `ActionSettings`, split `ReadingSettings`; deduplicate `Response language` & shortcuts; re-home `DeepDiveSettings`; align Save/Reload and option formatting.
   - EZ: Split `ConfigurationView.swift`; unify all 6 Settings tabs on `SettingsChrome`; unify `.alert`, build label, and shortcut formatting. Update ossified e2e assertions (`settings-layout.spec.ts`).
4. **Slice 4 — Reader, History, Summaries, Annotations, Tab Board & Quick Lookup Parity**
   - Migrate Reading Card, History, Summaries, Annotations, and EZ Main/Quick Lookup onto shared `AttemptReader` / `AttemptReaderView` + `CopyButton` + canonical `Details`/`Inspect`.
   - Fix EZ Main vs Quick Lookup composer/footer/Previous-answer/Min-Mode parity; unify `AnnotationPanel` & `page-card`; re-home `Clear History` to `Recently deleted`; align Tab Board with `primitives.css`. Update ossified e2e assertions (`minimum-mode.spec.ts`, `inspection.spec.ts`).
5. **Slice 5 — Docs, Skills & Visual Sign-Off**
   - Delete `design/behavior-atlas/`, consolidate `DESIGN.md` / `design/SKILL.md` / `apps/ez/docs/design.md` / PR template, run `pnpm check` + `pnpm test:e2e` + `make ss APP=all SURFACE=all` and inspect the full before/after screenshot gallery.

---

### Decisions to Confirm Before Starting

1. **Tailwind removal in Saul**: Are you happy removing `tailwindcss` + `@tailwindcss/vite` completely so Saul has one pure token + `primitives.css` stack? (Recommended — eliminates dual-stack drift for ~20 lines of CSS in `GeneratedImageView.tsx`.)
2. **Deleting `design/behavior-atlas/`**: OK to delete the 10-file historical snapshot (preserving it in Git history) rather than keeping stale line anchors around?
3. **Execution pace**: Would you like me to start immediately on **Slice 1** (presentation contract, parity tests, and automated lint/design gates + cleaning up all current token/symbol/color bypasses), or adjust any priorities above first?
