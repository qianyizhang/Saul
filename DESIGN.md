# Little Clarity design

## Overview

Little Clarity is quiet and reading-first. Saul and EZ share vocabulary, visual
roles and interaction rules; keep native controls and the host's appearance.
[Design tokens](design/tokens.md) own platform style values and the
[symbol registry](design/symbols.json) owns shared control symbols. The
[presentation contract](contracts/presentation.md) owns recorded facts, labels
and recovery behavior. This guide owns visual and interaction principles. Use the [design workflow](design/SKILL.md)
to change those inputs and verify the outputs.

## Colors and typography

Reserve green for the primary action, keyboard focus, links and meaningful activity.
Use neutral text and a subtle fill for everyday navigation, hover and selection. Pair light
roles with their `-dark` values. Dark neutrals stay achromatic. Use text with
warning and danger cues. Check normal text, including field names and placeholders,
at 4.5:1 and meaningful control/focus cues at 3:1 against adjacent colors.
Use the muted text role for secondary text. Check rendered controls as well as
the palette ([Saul contrast tests](apps/saul/tests/e2e/ui-layout.spec.ts),
[EZ style lint](apps/ez/scripts/check-ui-style.swift)).

Use one system sans family. Give subjects weight and space, set writing and answers
in the same body role, and use the control role for navigation, pickers and tabs.
Use captions for secondary facts. Support wrapping, selection, zoom and platform scaling.

Use images where they are part of the work: a source capture as evidence or a
generated image as a result. Keep decorative imagery out of reading and lookup
surfaces.

## Grid and scale

Align headings, rows and fields to one column edge. Stack fields when a second
column would crowd the value. Keep short navigation labels and badges intact.
Wrap the row before the label. Let names, prerequisites and errors wrap.

| Role                      | Use                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| Subject / compact subject | Full reader / narrow reader                                                                      |
| Title                     | Section heading, [Saved summaries](apps/saul/tests/e2e/summary-panel.spec.ts) or EZ Quick Lookup |
| Body / control / caption  | Answer / action or board title / secondary fact                                                  |
| Spacing                   | Use a 4 px grid, with half a step within a label pair and a full step between adjacent icons.    |
| Shape                     | Control for fields and buttons, panel for containers, pill for badges and switches               |
| Opacity in Saul           | Full strength for text, half for disabled controls and 35% for the source during drag            |

Use the [token scales](design/tokens.md) in stylesheets and native type roles in
EZ. Keep native symbol sizing and focus rings. [Web checks](design/check-ui.mts)
and [native checks](apps/ez/scripts/check-ui-style.swift) enforce these choices.

## Layout and first read

Make the subject, state and next useful action apparent. Separate the displayed
answer, editable draft and saved configuration. Put caveats beside their claim.
Let the layout explain how controls and content relate. Avoid unnecessary
secondary labels and descriptions, including headings and badges that repeat
information already visible. Keep the labels and status people need to act or recover.
Use generous measure for reading, tighter spacing in popups and lookup panels,
and dense rows for boards. Keep the primary action reachable at narrow widths.
Use tonal layers and quiet dividers; reserve shadows for overlays. Use soft
rectangles for controls and panels, pills for small status or floating cues.

Keep essential labels after typing. Name disclosures by their contents and give
them a full-row target. Opening one preserves focus context, draft and selection.
Stale saves retain the draft and require an explicit recovery path. Failed saves
remain visible in the affected reader and never appear saved or recoverable;
see [attempt guarantees](contracts/actions-and-attempts.md#execution).

## Notebook

A writing surface and its saved answer share a comfortable reading column. Keep
the editor borderless, with a persistent field name, several lines of breathing
room and a visible focus rule. Put run choices above the editor and the billing
route beside Send. Settings fields still need visible boundaries where many
editable values appear together.

Use the shared control-row height, spacing and radius for ordinary desktop
controls. Make the entire row clickable. Use a neutral fill for selected sidebar
items and reader controls. Underline the selected EZ reader tab or active Saul
inspection control to make the selection clear without relying on fill. Keep compact controls in narrow overlays
and dense boards, and preserve larger touch targets.

Show one level of inspection at a time. Place literal input fields, prompt and
response on one left edge with a name and Copy for each. Separate sections with
spacing or a quiet rule. Give long text a bounded reading area with Find and
full-text Copy. The native layout and compact panel adaptation are described in
[EZ surfaces](apps/ez/docs/surfaces.md#reading-and-inspection).

## Min Mode

Use [icons without captions](docs/adr/0011-icon-first-min-mode.md) for familiar
toolbar commands and compact main navigation. In both apps keep the names
**Actions**, **Models**, **Connections** and **Preferences** visible in Settings.
Keep short text on preference rows, disclosures, inspection destinations and
consequential choices such as Run, Save and permission changes. Remove repeated
descriptions before removing names. Standard view adds guidance and metadata.

Give the current task one writing surface. When reading an answer, group
inspection with Copy or Download and leave space for a follow-up. Return to a
retained draft explicitly. Switching views preserves inputs and never submits.
Use [shared terms](GLOSSARY.md) in the UI, command help and tool descriptions.
Distinguish what is visible from what is saved, ready or authorized to run.

Keep the active destination, field names, current values and essential state
visible in both modes. This includes errors, unsaved work even when collapsed,
unavailable choices, source information, billing and permission effects.
Keep uncommon operations and recorded facts in More, Details or Settings.

Min Mode is a reversible local presentation preference. It never sends, changes
execution, clears drafts, alters retention or skips confirmation. Compact preset
labels omit routine Standard; Fast remains visible. Preserve full accessible
names, tooltips and focus cues.

Verify that a terminal save error is visible in Min Mode with the
[automated Saul reading test](apps/saul/tests/e2e/reading.spec.ts) and the
[manual EZ preview](apps/ez/docs/ui-qa.md#terminal-history-save-failure).

## Controls

Reuse the [registered symbol](design/symbols.json) for the same meaning
everywhere. Use its name for the tooltip and accessible name, adding the
target when needed, such as **Add preset**. Saul uses SVGs and EZ uses native
symbols. Add new mappings with their first product use.

Center symbols with their labels or [counts](apps/saul/tests/e2e/browser-annotations.spec.ts). Use 16 px for Saul inspection icons and 20 px
for standalone commands. Leave a visible gap between Pin and Close. Give enabled
quiet buttons a hover fill. Keep concept notes open during pointer travel from
term to note. Click or tap to pin. [Reader checks](apps/saul/tests/e2e/ui-layout.spec.ts)

Reveal the name on hover and keyboard focus. Keep focus visible and let
Escape dismiss the tooltip without moving focus. Keep selection, switch
state and expansion apparent without hover. Preserve the full hit target.

When the icon and context leave the action ambiguous, keep a short label.
Prefer one word and use at most two for buttons. Put the plus beside its
collection. State the scope of consequential actions beside the control or
in its confirmation.

Name return links by destination when a broader navigation control is nearby.
Keep recovery actions beside their results. A drag preview identifies what will
move, including the count for multiple items, and where it will land.
Keep a direct alternative to dragging across windows or opening folded targets.

Use at most one prose tooltip per window. Control names are exempt.
Keep facts people need to act, understand effects or recover visible.

Details belongs beside the answer and outside More. Use native sidebar controls on macOS.

## Settings

Keep main Settings screens focused on scanning, toggles and selections. In EZ,
replace the list with a native editor for one Action or Model Preset. Keep
independent edits across sections and show Save when dirty. In Saul, open a
dedicated dialog for creating or editing a Model Preset, Action, Connection,
endpoint profile, Script or Deep dive instruction. Place Add beside the
collection heading or list. Put advanced options in named disclosures. Keep the
Version and Build visible when available. Connection rows show name, capability
and account or endpoint, then status and Check. Keep masked credential
summaries and billing effects in view where people make a connection or preset
choice.

Align the [permission grid](contracts/presentation.md#agent-permissions) across
both apps. Put Library, Settings and Shared Actions first. Keep locked cells
in place and label their prerequisites. [Browser checks](apps/saul/tests/e2e/article-access.spec.ts)
· [Native checks](apps/ez/Tests/EZUIChecks/ClickTargetChecks.swift)

## Reading and inspection

In Saul, show the answer first and group inspection with its actions. Focus
one passage in the popup and keep the list visible in the workspace.
Put a labelled follow-up field below an eligible answer. A compact card may
use a placeholder paired with a persistent accessible name. Keep prior
attempts reachable. Set recorded choices in readable label/value columns and
keep long values selectable and wrapped. Preserve whitespace in literal text
and give long blocks a bounded reading area with Find and full-text Copy.
Follow the [reader and recovery contract](contracts/presentation.md#history-reader)
for the contents of each view and platform adaptations.

## Keyboard, motion and mobile direction

Follow [keyboard rules](design/keyboard.md). Restore useful focus after dismissal;
offer a pointer or touch alternative to essential shortcuts. Keep motion brief,
non-blocking and tied to observed changes. Reduce Motion keeps a static cue;
activity lights never stand in for status text. Do not reopen a closed reader
or steal focus on completion.

Mobile is a future surface. Use a reading column and bottom composer with
History and Settings separate. Keep drafts through dismissal, support 44-point
touch targets, safe areas and text scaling. Touch cannot depend on hover or
wheel input. Narrow desktop reflow does not establish mobile acceptance.

## Feature owners

- Saul: [Reading, Settings and Window](apps/saul/docs/product.md),
  [Calls and PDFs](apps/saul/docs/calls.md), [annotations](apps/saul/docs/annotations.md)
  and [Tab board](apps/saul/docs/mcp-app.md).
- EZ: [native design](apps/ez/docs/design.md) and [surfaces](apps/ez/docs/surfaces.md).

Use the [feature UI review](design/SKILL.md#feature-ui-review) when behavior or
presentation changes. Generated token checks alone do not establish usability.
