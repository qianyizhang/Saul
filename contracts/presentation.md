# Shared presentation

Use the same words for a saved answer and its recorded facts in Saul and EZ.
[History](history.md) owns retention and authorization. [Execution](actions-and-attempts.md#execution)
owns which states can occur. The [design guide](../DESIGN.md) owns layout and
visual treatment. [Glossary](../GLOSSARY.md) owns product vocabulary.

Label [Reading Context](../apps/saul/docs/native-messaging.md#read-saved-context)
as saved evidence. Preserve attribution, recorded time and truncation.
A saved quote alone establishes no location on the current page.

## Agent permissions

Under **Agent access**, each pairing has its own **Permissions** grid.
Rows name features. Columns separate **Read**, **Change** and **Use** (Run or Show).
Checked means granted, unchecked means off and **—** means unsupported.
A lock focuses the required Read control without granting it. Turning off Read
clears dependent permissions. **Via settings** is inherited and counted once.

Choose a **Preset**, review its permissions and select **Apply**. The grid
shows saved access until Apply replaces the full set for this pairing.
Individual changes take effect immediately. **Custom** marks a different set.

| Preset  | Saul                        | EZ                                                       |
| ------- | --------------------------- | -------------------------------------------------------- |
| Read    | Open tabs                   | Read current draft                                       |
| Prepare | Read + settings and prompts | Read + settings and prompts, prepare draft, show windows |
| Run     | Prepare + run an article    | Prepare + run the draft                                  |

Run can incur charges. Create and Edit are independent per scope and both
require Settings Read. No preset grants saved changes, Library access or
Reading Context. Applying a change expires previews and run handles.
[Chrome journey](../apps/saul/tests/e2e/article-access.spec.ts) · [Native journey](../apps/ez/Tests/EZUIChecks/ClickTargetChecks.swift)

**Pause** keeps saved permissions inactive until **Resume**. **Revoke pairing**
removes the pairing. Keep billing, destination and the effects of changes visible.
See [Saul](../apps/saul/docs/native-messaging.md#authorize-edits-and-runs)
and [EZ](../apps/ez/docs/agent-access.md) for scope.

## History reader

History in both apps and the Saul explanation card open on **Answer**.
In both apps put **Details** and **Inspect** beside answer actions. **Answer**
returns to reading. Saul also supports Escape. Its popup focuses one passage and
the workspace expands it inline. Keep the selected record, current draft and
earlier attempts reachable through view changes. Opening a different record
selects Answer. Changing views or opening **Previous answer** reads saved
state without sending a provider request.

| View    | Content                                                                                                                                  |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Answer  | Readable text or the saved image. Copy or download, follow-up and other answer actions belong with the displayed answer.                 |
| Details | Recorded choices and observed metrics for the displayed attempt. Draft choices belong with the composer.                                 |
| Inspect | Literal recorded instructions, user prompt, response and context. Preserve whitespace. Identify what is pending, partial or unavailable. |

Show essential status or errors once per view. In Quick Lookup put **Details**
beside Copy or Download and nest Inspect inside its popover. Keep the next
lookup’s choices separate from the saved answer. Main and Quick Lookup load a saved previous answer by identity.
If that answer is unavailable, report it and keep the current draft.

## Recorded details

Show Action, Model Preset, Connection, Provider, Capability and Model when available.
Keep option rows together, show **Requested speed** and **Served tier** as
separate facts, group times and token counts by unit, and put **Created** after
the run facts. Show the saved connection's display name when available. For
unrecorded metrics display **—**. For an unreported served tier display
**Not reported**. Omit sections outside the record's capability and schema.
Older records and browser projections may expose fewer fields.

Use one decimal followed by a space and **s** for seconds. Use sentence case
for option names and uppercase output acronyms such as **PNG**. Write image
dimensions as **1024 × 1024**. Display **Fast** for a priority request and
preserve the reported tier as its own fact.

Inspect uses **Instructions**, **Prompt · user** and **Response · raw text**
for those recorded blocks. In Saul reading, **Captured context** discloses the
separate captured fields while leaving the literal prompt and response visible.
Saul Calls retain recorded source coverage and PDF attachments in Inspect.
**Compare** captures the live page on demand.

## Shared Action input

Saul and EZ share the saved definition. Input stays in the invoking surface.
Choose another compatible Action before running. Saul retains the captured
selection or page selection. EZ keeps the literal input between single-field
Write Actions using `{{text}}`, and resets the model override. A different
form or image Action starts its own draft. New lookup clears the text.
For long drafts, check the character count and choose **Expand** to inspect
and edit. Collapse keeps the input. Services fills a draft and waits for Run.
There is no automatic browser-to-EZ transfer.

[Saul picker](../apps/saul/tests/e2e/summary-connections.spec.ts) ·
[EZ draft checks](../apps/ez/Tests/EZStateChecks/RecipeStateChecks.swift)

## Status and recovery

The [presentation fixture](fixtures/presentation.json) defines the order and labels of Settings destinations, plus equivalent
execution labels, save states, tones and options. App-specific execution
states include Saul’s **Reading page…** and **Page unavailable** and EZ’s
pending lookups. Use the warning tone for a skipped page in Saul’s single-page
and batch readers. Each app exercises its own formatter in its
[Saul check](../apps/saul/tests/presentation.test.ts) or
[EZ check](../apps/ez/Tests/EZStateChecks/PresentationStateChecks.swift).
Use **Saved** after persistence confirms the result. Present unsaved output
with recovery, and distinguish waiting, running, saving, interrupted and
stopped work. In the compact Saul card, a successful save can use an accessible
announcement.

**Copy** reports success after the clipboard accepts the write. The copied
indicator expires and resets when its reader changes. A denied write shows a
recoverable message and keeps the text selectable. EZ anchors that message to
Copy in a popover so the reader toolbar keeps its size.

In Saul, main-screen choices save immediately. **Save** commits an editor
draft, and **Cancel** confirms before discarding changes. A Script requires
review and **Save and select**. Closing its builder does not approve code.
Failed saves keep the draft. On conflict or uncertain delivery, **Review
latest** stays reachable in the editor or beside the immediate change.
Discard must reconcile with a fresh read before clearing an uncertain outcome.
Both apps open Settings on **Actions**, followed by **Models**, **Connections**
and **Preferences**. In EZ, open one item from a list. Save returns to that list
only after persistence succeeds. Failed saves preserve edits. A section change
preserves each editor independently. Confirm before discarding dirty edits.
See [EZ Settings](../apps/ez/docs/surfaces.md#connections-and-actions).

Local Saul Actions use Response language. For
[shared text Actions](actions-and-attempts.md#action-preparation), instructions
set language and the selection context switch controls supplementary browser data.
Use **Run with** for an override. The Action editor identifies the **Default
Model Preset**. Saul shortens the visible field label to **Default preset**
and includes the full name and selected Action in its accessible name.

Deep dives has its own **Save instruction** in Saul Preferences. Dismissing
the discard confirmation keeps the dialog and draft open.
[Browser check](../apps/saul/tests/e2e/settings-layout.spec.ts).
Saul uses its shared
dialog for in-app confirmations. Chrome supplies the prompt when the user
closes or reloads a document with an unsaved Settings draft.

**Delete** moves an idle History entry to **Recently deleted**. A running
attempt can offer **Stop & delete** where its owner can stop and settle it.
Bulk move confirms the whole shared Library. **Delete permanently…** acts on
one selected record in Recently deleted. Use the [History contract](history.md#deletion-and-retention)
for snapshots, uncertain acknowledgements, active work and retention.

## Native and browser adaptations

Keep native controls, familiar shortcuts and the **Lookup** name on macOS.
Browser-local and helper-managed Connections use the same labels where they
collect the same fields. Their credential ownership and recovery operations
remain visible where choices are made. Explain and the local shortcut
bindings retain their separate contexts. Min Mode keeps billing, permissions,
unavailable choices, unsaved work and errors visible.

Exercise the integrated journey through the [browser reader](../apps/saul/tests/e2e/inspection.spec.ts),
[browser History](../apps/saul/tests/e2e/history.spec.ts) and the
[EZ preview](../apps/ez/docs/ui-qa.md#fixed-journey).
