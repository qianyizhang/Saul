# Use icons without captions in Min Mode

Accepted for Saul and EZ on 2026-12-24.

## Context

In Saul’s narrow Settings view, “Settings section”, “Model Presets” and
“Model Preset” appeared together before the first editable value. Shortening
each phrase still left several labels competing with the selected value.
Choosing new wording on every screen also made the same action harder to
recognize across apps.

## Decision

Use a stable vocabulary of icons without adjacent captions for navigation,
commands and preference rows in Min Mode. In the Settings comparison we
chose the icon-only version over both the fully labelled version and the
version that kept captions on every preference row. The active section
heading and the values being edited stay visible.

Share meanings and names across the apps. Saul renders SVGs and EZ uses
native symbols. The [control rules](../../DESIGN.md#controls) govern use
and the [symbol registry](../../design/symbols.json) owns the mappings.

## Reviewed reference

The Saul study used Lucide’s LayoutGrid, Box, Workflow, SlidersHorizontal
and Plug for Overview, Models, Calls, Preferences and Connections. Its
preference rows used BellOff, Telescope, Keyboard, Bot, SquareTerminal
and Wrench for muted errors, Deep dives, Shortcuts, Agent access, Local
tool access and Helper setup. These choices formed the preferred baseline.
The review left two symbols open. Minimize2 can suggest resizing the window
and Zap did little to identify Actions.

## Trade-off

This leaves more room for content and makes repeated controls predictable.
New symbols take time to learn. Hover and keyboard focus reveal the name,
and Standard view can show captions. A tooltip cannot carry information
someone needs before acting. For example, a collapsed Deep dives row still
needs to say when an instruction is unsaved.

The decision concerns presentation. It does not change what a control
does or which actions require confirmation.

## Amendment (2026-12-24)

Saul keeps icons for main navigation and common toolbar actions. The four
Settings destinations use text because removing captions saved little height
and made infrequent destinations hard to distinguish. Preference rows and
disclosures also retain short labels. Selection and Page share Actions while
retaining separate execution and approval rules. Compact rows and an idle
footer that disappears make room for these labels.

Saul shows Details and Inspect beside the answer. The popup focuses one
passage because list controls pushed the answer below the midpoint of the
window. The wider workspace keeps the list available for browsing. EZ initially retained
its native tabs and Overview. See the [reader contract](../../contracts/presentation.md#history-reader).

## EZ amendment (2026-12-24)

EZ adopts the same labelled Settings destinations. Direct lists replace Overview
and the always-open editor so readers can compare names, routing and sharing
before editing. Quick Lookup has room for one writing task at a time. It keeps
Inspect inside Details while the main window exposes both beside Copy.
This preserves the native panel and makes the same draft reachable in either
window. The [design principles](../../DESIGN.md#min-mode) own the current rules.
