# EZ surfaces and use

[Glossary](../../../GLOSSARY.md#ez) owns names; [architecture](architecture.md) owns execution
and persistence; [design](design.md) owns presentation.

| Surface                | Responsibility                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Quick Lookup panel** | Compact Action/Preset and input selection, Run/Stop, reading, Copy/Download and Details. Open the main window for management. |
| **Main window**        | Lookups plus history search, reuse, export, deletion and Settings. Own feature growth, configuration and connections.         |

## Shared workspace

[Agent access](agent-access.md) in Preferences shows the current listener
state. Open Connect or Manage for pairing and individual permissions. The
agent uses the same lookup session and can show a draft without running it.

- Both surfaces share inputs, image, action, preset override, selected answer,
  history, account, per-answer follow-up draft and one active request. Handoff
  preserves work. Switching surfaces never sends.
- Make meme shares one Sketch draft. The main window owns the canvas; Quick Lookup
  can preview, paste or run, and Edit sketch opens the same draft in the main window.
  After a run, Edit draft shows the canvas again. Back to answer keeps the Sketch.
- [Shared Action input](../../../contracts/presentation.md#shared-action-input) stays
  in the current draft when switching between Write Actions that take only
  `{{text}}`. Use **Expand** beside the character count to review long input.
  **New** clears the draft. Each app supplies its own input.
- Selecting another Action or New restores its default Model Preset. Unavailable choices
  block; never substitute account, model, billing or tier.
- **Undo** restores the last cleared draft in either surface without sending.
  EZ keeps one copy in memory, including overrides and image or Sketch edits.
  Editing or replacing the draft, applying new configuration, or quitting releases it.
  Selection autofill counts as a replacement. An interrupted saved image load
  requires recovery before Run. [Draft tests](../Tests/EZStateChecks/QuickLookupStateChecks.swift)
- Both composers put Action and Preset above inputs. Edit draft and Back to answer preserve the draft.
  Reuse opens saved text without sending. Keep editing while an attached image
  loads. Run becomes available after image recovery and the other request checks.
- Compose shows the lookup input, route, billing and Run. Empty inputs block Run
  immediately. Defer empty-field guidance until editing. Show setup failures at once.
- Read shows a single answer and eligible follow-up. The [History reader](../../../contracts/presentation.md#history-reader)
  puts Details and Inspect beside Copy or Download. **More** holds Reuse request,
  Export Markdown and Delete when available. Quick Lookup keeps Inspect inside Details.
- **Edit draft** replaces the answer with retained inputs in either mode. **Back to
  answer** restores reading. The follow-up belongs to its answer. The Run shortcut
  cannot submit a hidden draft. Stop remains available during generation.
- Settings → Preferences and the panel menu change the same local
  [Min Mode](design.md#min-mode-and-settings) preference. Details retains exact
  model, tier and metrics.
- Compact layout grows for forms/results/notices; long content scrolls while
  Run/Stop stay reachable. The composer shows the preset and requested speed.
  Fit a settled answer once within the reader limits. Preserve the top edge
  where the display allows and respect manual sizing within the same answer.
  Streaming text does not resize the panel. Details shows the saved Action and preset.
- Both surfaces offer follow-ups for saved completed native Write answers and
  Previous answer navigation. Previous answer opens the saved parent even when
  the current History page or search omits it. If the parent is unavailable,
  the current answer and drafts stay open. Draw has no text follow-up.
  [Follow-up context and limits](architecture.md#follow-ups).
- A failed request shows the error and Retry in the current result. Its History
  row drops out after cleanup. Stop is available while Retry loads the saved image.
  A failed history write or cleanup shows **Not saved**
  and the storage error. Use Copy, Export or
  Download when output is available. A new Run makes a new request.
  See [persistence](architecture.md#persistence-contract).

## Invocation and lifecycle

| Entry point           | Idle behavior                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Shortcut/menu         | Start empty, keep action, reset preset; optionally fill first input from selected text with Accessibility access. Never submit.                |
| Look Up in EZ Service | Fill first input from the dedicated Services pasteboard; always wait for Run. Reject existing drafts, active work and open Settings unchanged. |

Shortcut/menu invocation preserves running requests.
The shortcut hides an already focused panel. Hiding preserves active work,
history and clipboard.
Closing the main window leaves menu-bar access. Stop is available while the
request is being saved or generated. When the outcome is decided, both surfaces
show Saving until history confirms it. Quit interrupts generation and gives the
app a short time to finish writing history before exiting.

The [Quick Lookup controller](../Sources/EZ/Lookup/QuickLookupController.swift)
owns a nonactivating panel on the pointer's display, including full-screen Spaces
and focus restoration. It registers the global shortcut without monitoring keys
or requiring Accessibility for opening. [Selected text capture](../Sources/EZ/SelectedTextCapture.swift)
reads the external focused selection once, off the UI actor. It never reads
the clipboard, prompts for permission or submits. Dismissal, a new invocation,
or a changed draft rejects stale capture. The panel grows down from its top edge;
forms and answers scroll independently of actions. The panel measures its controls
and keeps room for the answer as notices wrap and the follow-up field grows,
subject to the available screen height.

## Connections and actions

With shared settings and a Write Model Preset, choose **Add shared action** to share a text Action with Saul. Choose **Add EZ only** for local forms. **Copy to Shared** keeps the local original. A [shared Action](../../../contracts/actions-and-attempts.md#action-preparation) takes one text field. **Run with** overrides its default for the draft. Editing the shared definition affects new runs in both apps.

In **Settings → Connections**, choose **Sign in** on a saved connection
or **Add connection → ChatGPT plan** to use another account. Follow the shared
[sign-in and app naming steps](../../saul/docs/chatgpt-plan.md#setup).
Account eligibility and rollout govern access. **More → Usage**
opens the plan allowance view; Fast can consume more allowance without guaranteeing
latency. There is no fallback API billing.

Settings opens on **Actions**, then **Models**, **Connections** and **Preferences**.
An underline marks the active section and dots mark unsaved edits. Preferences
contains Min Mode, History file, Shortcuts, Agent access and version information.

Choose an Action by name, default preset and scope, or a Model Preset by model,
connection and Fast status. Open a row to edit it in place. **Back** leaves a
clean editor. **Cancel** asks before discarding that item. **Save** returns to
the list on success and keeps edits on failure. Under **More**, Remove requires
confirmation and Reload replaces both editors after confirming unsaved changes.

Connections shows capability, account or endpoint/key suffix, status and Check.
Add a connection for another identity. Use **More** to rename a connection,
move presets to another connection, or delete an unused connection. Sign-in
and key replacement also live in **More**.
Run and preset guidance use the connection saved on that preset. Check forces
discovery for its connection; a successful plan Check clears only that
account's pause and leaves Retry to the user. A sign-out warning about remote
revocation stays beside the locally signed-out account.
**History file** in Preferences reveals the file in Finder. Open **History** to read saved answers.
Connect or disconnect the shared helper in Connections → Credential helper. See the
[shared contract](../../../contracts/configuration.md#connections-and-presets) for identity,
catalog and preset guarantees.

See [Speak preview](design.md#speak-preview) for Settings playback.

Write actions hold a **System prompt** for reusable instructions and a **User
input template** for submitted text. Draw actions use one image prompt template.
Each action selects a compatible default model preset. For example,
`{{fuzzy term}}` and `{{fuzzy context}}` create two required inputs; repeated names
share a field. Choose an action, fill its inputs and press **⌘ Return**. Save edited
configuration explicitly. Section changes preserve drafts; changing items or
closing asks before discard. Starters remain editable/removable and are added only
once. Action chaining is out of scope. See [template semantics](../../../contracts/actions-and-attempts.md#action-preparation)
and [native configuration](architecture.md#unified-configuration).

## Reading and inspection

The main window follows the [shared History reader](../../../contracts/presentation.md#history-reader).
The reader shows the full saved query with its original line breaks. Short
queries use the heading size. Longer queries use body text and scroll with the
answer. The reader text is selectable.
Inspect shows the recorded instructions, assembled user or image prompt, and
raw response once each. Long text has a bounded native Find view. Quick Lookup offers **Inspect** in
its Details popover, alongside recorded choices and the separate Next lookup
settings. Metrics are saved with new
lookups; older history may have none. See [metrics](architecture.md#metrics-and-activity)
for their meaning.

In a completed English lookup, click the speaker beside a word for US
pronunciation. Right-click for British English. Hover to read the IPA.
Playback uses a local macOS voice and makes no provider request. macOS
reads the word, so it can choose a different pronunciation for words with
multiple readings. Copy answer, Inspect and Markdown export keep the original IPA.
Copying a text selection also restores the original IPA and spacing for each
selected speaker, in both plain and rich text.

Dictionary asks for English headword pronunciations. Lookup, Ask and ordinary
follow-ups can also mark unfamiliar terms. Existing prompts stay unchanged
on launch. For a custom action, request a bold English term followed by its
IPA, such as `**ephemeral** /ɪˈfɛmərəl/`. Ambiguous slash text stays visible.
The [reader checks](../Tests/EZUIChecks/ReaderChecks.swift) exercise both accents, selection copying and panel resizing.

History rows show a preview of the saved input. Whitespace collapses to spaces
in the preview, and longer text ends with an ellipsis after two lines. In Min
Mode, rows without a status center the preview vertically.
In the main window, select a row in History and press **Delete** while the
list has focus, or choose **Delete** from the row’s context menu. In a text
field, Delete edits text. After a successful deletion, the selection moves to
the next row in the current results, or the previous row at the end. You can
press Delete again without clicking. Holding the key deletes only one row.
Deleting a different row leaves the
selection alone. [Keyboard checks](../Tests/EZUIChecks/ReaderChecks.swift)
Delete moves an idle record immediately to **Recently deleted** in both apps for 365 days.
**Stop & delete** settles an active EZ lookup first. EZ asks the user to stop
active Saul work in Saul. Deletion preserves the current draft.
**Recently deleted** offers **Restore** and **Delete permanently** for selected
records. **Move all…** asks for confirmation in the same sheet before a reversible move
of visible Saul passages and EZ lookups in the shared Library. See
[shared deletion](../../../contracts/history.md#deletion-and-retention).
[Persistence](architecture.md#persistence-contract) owns inference Retry, save failures
and restart behavior.

Completed Spell Check answers with recognized corrected-text or changes labels
show Original / Corrected columns, highlighted edits and expandable explanations.
Narrow windows show the correction first and offer **Original · compare changes**.
Other response formats use the ordinary reader. Copy/Export retain the full
response. See the [comparison presentation](design.md#activity-and-answer-presentation).

### History loading

History loads the newest 100 list rows first and adds pages as you scroll.
Search covers all saved query and answer text. The count in Standard view is the
total matching history. Load more retries a failed page without changing the
selection. Opening a row loads its complete saved input and output; a loading
indicator or Retry keeps unavailable details distinct from an empty answer.
Filtering and refreshing retain the selected answer, even outside loaded pages.

## Image and search actions

**Research** searches on each Run and returns clickable citations. **Settings →
Actions → Search the web** enables it for other Write actions. Select an API Write
preset; search-enabled follow-ups search again and add API/search charges.

**Illustration** uses an API key under **Settings → Connections → OpenAI API**.
Key Save refreshes the model catalog; Check retries discovery without generating.
Choose the image model and size/quality under **Settings → Models → Illustration**,
then fill Context and Run. The composer offers **PNG** or **GIF · animated**.
Download preserves the original format. Model/format constraints, defaults,
cancellation and billing limits belong to [Illustration architecture](architecture.md#connections-and-illustration).

**Make meme** accepts a Sketch plus instructions. Draw on the main-window canvas,
or paste, drop or choose a PNG, JPEG or WebP. Select moves items, resizes images
and edits text. See [shared workspace](#shared-workspace) for the Quick Lookup
handoff. Only Run sends it. Reuse restores the exact saved source
as one editable layer. Deletion removes saved input/output bytes, never the original
file. **Settings → Actions → Image input** adds a required attachment to other
Draw actions. See [input limits and persistence](architecture.md#web-search-and-image-inputs).

## Quick Lookup access

While EZ runs, press **⌃⌥Space** or use the menu-bar **Quick Lookup** command.
Use the panel's history button to open the main window and its actions menu for
Settings. Enable optional selected-text capture through **Settings → Preferences → Shortcuts →
Accessibility settings**; unsupported apps leave the input empty. The invocation
table above defines draft and request handling. Shortcut conflicts show a warning;
menu access remains available.

### Look up selected text

Select text in another app, then choose **Services → Look Up in EZ** from its menu
or selection context menu. Fill any remaining fields and press **⌘ Return**.
The service uses a dedicated pasteboard and needs no Accessibility permission.
Finish active work, choose **New lookup** beside the EZ title to clear an existing draft, and close Settings
before invoking it. [SelectedTextService](../Sources/EZ/SelectedTextService.swift)
reads only the Services payload, validates before mutation and never queues or
writes history before Send. Empty or oversized input, sign-in, Settings, active
work or a retained draft (including overrides and Sketch redo) block unchanged.
A valid draft may wait while signed out or loading models. Cold launch can also
show the main window; checking the callback alone does not prove installed delivery.

After [installation](../../../docs/setup.md), open the installed EZ once to register
Services. If hidden, enable **Look Up in EZ** in **System Settings → Keyboard →
Keyboard Shortcuts → Services → Text**; assign a Services shortcut there if wanted.
The source app must expose selected text to Services.

## Selectors and shortcuts

Action/Preset choosers in both composers open searchable popovers. Scroll over a
choice to step through enabled options; selection clamps at the ends and ignores
momentum. Settings retains native dropdowns for other choices. Labels do not change
the click/scroll target. The [keyboard reference](../../../design/keyboard.md)
owns defaults, editing and fixed commands. **Settings → Preferences → Shortcuts** records,
clears or restores bindings; valid changes save immediately. Menus and hints reflect
custom bindings. Settings and modal sheets take priority over lookup shortcuts.
An open chooser gives search/navigation priority. Escape and preset selection
return focus to its button; changing action focuses the first input. Reselecting
the same action is a no-op; another action exits historical replay and restores
its default preset. Previous/Next wraps and numbered/Last commands follow
configured order. One app-local monitor handles both surfaces without repeating
actions on key repeat. Conflicts, reserved keys and unsupported binding versions
are validated before atomic save; defaults remain available for explicit repair.
