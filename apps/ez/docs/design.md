# Native design

[DESIGN.md](../../../DESIGN.md) owns shared presentation. EZ uses native semantic
controls and `AppStyle` roles backed by generated `DesignTokens.swift`. Use the
[shared generator](../../../design/SKILL.md#generate) to change those roles.

## Offline preview

Run `make surface-preview` from `apps/ez` to build **EZ Surface Preview.app**
under `dist/`. It uses production Notebook, Quick Lookup and Settings views
with disposable History and synthetic Write and Draw providers. It stages and
verifies the bundle before replacement. Live accounts, Keychain, network and
the global shortcut are unavailable in the preview.

Choose **Connection recovery** in the fixture picker to open Settings with a
pending API-key repair. Enter `fixture-repair` to finish the synthetic setup.
Use `--unsaved-attempt` to fail the first terminal save in that fixture.
The [native QA runbook](ui-qa.md#fixed-journey) records the repeatable journeys.

## Min Mode and Settings

Notebook, Quick Lookup and Settings share [Min Mode](../../../DESIGN.md#min-mode).
Use the [shared symbols](../../../design/symbols.json) for common commands and
[NativeSymbol](../Sources/EZ/DesignSystem/NativeSymbol.swift) for Mac controls.
Keep text on the four Settings destinations, preference rows and disclosure
triggers. Give common toolbar icons names on hover and focus. Keep consequences
visible before a click. [Style checks](../scripts/check-ui-style.swift) flag
hidden labels, retired routes and obsolete control names. The
[offline fixtures](../Tests/Tooling/check-ui-style.sh) cover valid exceptions.
Keep input names, current choices, costs and permission effects visible.

Use the same [row label](../Sources/EZ/DesignSystem/SettingsChrome.swift) for
switches and destinations. Align icon centers, label starts and trailing controls.
Text destinations already name themselves. Keep the native keyboard focus ring,
move it with a clicked section and reserve focus hints for controls that need them.
[Layout checks](../Tests/EZStateChecks/SettingsLayoutChecks.swift) compare rendered
siblings in points. [Click checks](../Tests/EZUIChecks/ClickTargetChecks.swift)
cover the focus target and Space with macOS keyboard navigation enabled.

**History file** in **Settings → Preferences** opens Finder. See
[surfaces](surfaces.md) for Settings and the reading journeys.

## Controls and metadata

- Both composers put equal Action and Preset choice buttons above the full-width
  inputs. The role icon, value and chevron share one row. Open the button to search the
  complete catalog in its configured order; current and unavailable rows are marked.
  Long names and reasons remain available in tooltips and accessibility. Keep Fast
  visible and show the connection and billing route while composing. Other native
  dropdowns keep a full-width click/scroll target regardless of label length.
- Disclosure headers use a full-width button at least 32 points high. Chevron,
  label and whitespace toggle once; expanded content remains interactive.
  Keyboard activation and an accessible Expanded/Collapsed value are required.
- Details groups recorded token counts, timing and answer speed. When all are
  absent, it says **Metrics unavailable**. The Standard footer shows observed
  first-text and total time.
- Main composer information describes Next lookup. Quick Lookup shows Answer
  details when selected, with Next lookup collapsed in both modes.
- Show one writing surface. Keep **Edit draft** next to the answer actions
  and **Back to answer** in the editor. Keep **New lookup** and conditional
  **Undo** in the header. An empty follow-up uses a one-line prompt with an
  accessible name. When filled it retains its label and grows to four lines.
  [Recovery and lifetime](surfaces.md#shared-workspace)
- Give every draft field a persistent name, including a single text input. Apply the
  [Notebook editor](../../../DESIGN.md#notebook) to the composer and follow-ups.
  Keep focused fields reachable in long forms and budget fewer lines in Quick Lookup.
  Fixed shortcut references also use aligned label/value rows.

## Activity and answer presentation

[`ThinkingDivider`](../Sources/EZ/Lookup/ThinkingDivider.swift) uses yellow while waiting,
green after a reasoning-item event and a stationary light with Reduce Motion.
The light ends at first answer/refusal text or termination. Hidden panels remove it.
Keep one activity indicator.

Long passages use body typography. Recognized completed Spell Check answers show
Original/Corrected: removed text has warm tint/strikethrough; additions green/underline.
Labels make color nonessential. Wide layouts align paragraph rows in one scroll
area; narrow layouts show Corrected first and disclose Original. Notes sit under
Why these changes. Unrecognized formats keep ordinary reading with long original
text collapsed. Literal output is available in [Inspect](../../../contracts/presentation.md#history-reader) in both modes.
[SpellingComparison](../Sources/EZCore/SpellingComparison.swift) compares only
completed single-input results with recognized headings; long or ambiguous
inputs keep readable fallback text. It removes Markdown decoration only for the
comparison, aligns unchanged-word anchors across paragraphs/lists and leaves a
cell empty where no matching block exists. Copy and export retain literal output.

Show **Searching…** only from observed search-tool activity. Generic image fields
place preview, Choose/Replace, Paste and Remove above instructions. Keep errors
beside the image and Run and API charges reachable. Make meme's square Sketch
canvas shows a resize handle for a selected image or an editor for selected text.
See [image and search actions](surfaces.md#image-and-search-actions) for the
journeys in both lookup surfaces.

Follow the [shared control rules](../../../DESIGN.md#controls) and use the
native mapping in the [symbol registry](../../../design/symbols.json).
The [generated sheet](../../../design/symbols.html) previews the symbols.

## Speak preview

Speak preview in Models uses a saved Realtime model and strict voice choice. Show API billing
and AI-generated audio with Generate/Stop and deliberate playback. The
[client](../Sources/EZCore/SpeechPreviewClient.swift) receives only short-lived
authorization, bounds the stream and creates WAV only after completion.
Leaving the view cancels work and releases in-memory audio; preview text and
audio never enter history.
