# Shared vocabulary

See [Saul](#saul) for browser terms and [EZ](#ez) for native lookup terms.

| Term                    | Meaning                                                                                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Action                  | A configurable operation with declared inputs, one capability, instructions, a default preset and a result contract. Illustration is a Draw action.                                                   |
| Capability              | The operation a provider supports and an action requires: `Write` returns text; `Draw` returns an image; `Speak` returns speech in a preset preview. These are domain operations, not endpoint names. |
| Model Preset            | Named choices binding a connection, capability, model and supported options. Credentials are resolved separately.                                                                                     |
| Provider                | A supported service integration: its authentication method, generation protocols and capabilities. Many saved connections can use the same provider.                                                  |
| Connection              | A saved account or endpoint instance of a provider, with a stable identity. A preset selects one connection; adding another account or endpoint creates another connection.                           |
| Attempt / run           | One explicit execution with frozen inputs, preset, provider, status and available output. Local types may retain established names.                                                                   |
| Reading Context         | Saved evidence for an exact URL, read on demand under separate permissions. [Saul access](apps/saul/docs/native-messaging.md#read-saved-context)                                                      |
| Source context          | Captured text and optional provenance supplied by the surface.                                                                                                                                        |
| Library                 | Shared collection of saved browser passages and EZ lookups on this Mac.                                                                                                                               |
| Entry                   | In the UI, one saved item shown in History. The [storage contract](contracts/history.md) calls this a record and uses entry for one contribution, such as a reply.                                    |
| Recently deleted        | Restorable Library entries and their deletion dates.                                                                                                                                                  |
| Surface                 | A presentation and input mechanism, such as a browser card or native panel.                                                                                                                           |
| Input/output inspection | Read-only view of a run's saved instructions, inputs, prompt and literal response.                                                                                                                    |

**Agent access** is the Settings area for authorizing local tools. A **pairing request**
is a temporary invitation. Approving it creates a **pairing** in one Chrome profile
or in EZ. The displayed name identifies the pairing. [Any program using its key](docs/adr/0009-pair-local-integrations.md)
shares its **permissions** (called `grants` in the API). A **permission preset** applies a set
of permissions to one pairing. **Preflight** reports available access and
readiness without submitting work. Pause keeps the pairing.
Revoke removes it. See [Saul](apps/saul/docs/native-messaging.md#pair-an-integration)
and [EZ](apps/ez/docs/agent-access.md) for the permissions each starts with.

A **shared Action** is a [text Action](contracts/actions-and-attempts.md#action-preparation)
editable in Saul and EZ. An Action can run within a page-level **Call**.
The [Saul section](#saul) describes other Call choices.

Use Settings, History, Details, More, Save, Cancel, Copy and Stop consistently.
Explain submits a captured passage; Run executes an EZ Action; Send submits a
message or follow-up. Reuse restores an editable draft. Run again starts a fresh
attempt from current input. Regenerate starts another attempt from the recorded
input. Retry uses the recorded input of an unsuccessful attempt.

**Min Mode** is the compact everyday presentation with [secondary descriptions omitted](DESIGN.md#min-mode).
**Refresh** reads current state; **Reload** reads saved settings. Neither generates.

## Saul

**Run Action…** Choose Summarize, a shared Action or an approved Script for the current page
or selected tabs, then review and run once per page.

**Call** A configurable operation over captured context. Summarize is the default page
Call. A custom Call can prepare text and chain model requests within one run,
sharing cancellation and producing one final result. For page Calls, coverage
and truncation remain explicit.

**Annotation Call** A Call the annotation editor runs once per selected annotation using that
annotation's evidence and comment. See [Annotation Calls](apps/saul/docs/custom-actions.md#annotation-calls).

**Action** An operation on a selection. A shared text Action also accepts a captured article through Run Action… or text in EZ.

**Call preset** A saved Call choice and its model preset. The model preset selects connection,
model and options; the Call defines what to do with the page.

**Write preset** A model preset with the Write capability. Every new page Call uses one.
Choosing a default Write preset for Summarize leaves other Calls’ choices intact.

**Window** A Chrome window containing an ordered set of tabs and tab groups. In Saul's
extension navigation, Window names the view of the window containing Saul.
_Avoid_: Tabs workspace, current workspace

**Tab board** The surface for viewing and organizing tabs across open Chrome windows.
_Avoid_: Tabs, Windows & tabs, workspace

**Tab group** A named collection of tabs within one window.
_Avoid_: Folder, window group

**Agent access** Each pairing in this profile can read articles explicitly
shared with it. Open articles, Reading Context, settings, Library access and
model runs require [separate permissions](apps/saul/docs/native-messaging.md#authorize-edits-and-runs).

**Reading Context** [Saved evidence](apps/saul/docs/native-messaging.md#read-saved-context) for an exact URL.
A pairing can read annotations in this Chrome profile or explanations on this
Mac only when granted each permission. Sharing an article grants neither.

**Capture** A snapshot of readable content with its source, time and coverage. A temporary
article share gives one pairing access to a capture without granting tab access.
See [sharing](apps/saul/docs/native-messaging.md#share-or-read-an-article).

**Local tool access** The profile’s permission for local clients such as the CLI and Codex to use Saul.
It includes tab inventory and controls access to additional browser operations.
_Avoid_: Codex tab access

**Tabs**, **Pages**, **History**, **Annotations** The Local tool access groups for tab and window inventory and organization, live
page content and interaction, saved passages and lookups, and saved notes and
their evidence. **History Read** gives local clients opt-in, read-only access
to visible records from both apps. See [Local tool permissions](apps/saul/docs/native-messaging.md#local-tool-permissions).

**Read** and **Write** Read permits inspection and supported previews. Write includes Read and permits
applying changes or taking actions in the group.

**Selection** The tabs explicitly chosen for a tab operation.
_Avoid_: Queue, batch

**Summary** A bilingual reading result produced by the default Summarize Call. **Summaries**
remains the existing name of the saved-results surface, which also holds custom
Call text results.
_Avoid_: Digest, window digest

**Summary reader** A disposable view of a saved Call result and its progress. Closing the reader
does not delete the result.
_Avoid_: Export preview, downloaded report

**Proposal** A suggested browser reorganization awaiting the user's Apply action.
_Avoid_: Manual edit, live layout

**Annotation** A saved comment on a page target, with its evidence, status and attributed replies.

**Target** The selected text, element or area an annotation refers to.

**Annotation marker** A numbered control that opens the annotation beside its target.

**Page index** The Annotations sidebar list of records for the current page.

**Corner dock** The single viewport-corner capsule that groups page-level launchers (such as
explanations and the Annotations count) without overlapping.
_Avoid_: floating pills, corner badges

## EZ

[Main window and Quick Lookup](apps/ez/docs/surfaces.md) share one application. EZ lookups stay outside Saul’s Reading Context permission.

**Main window** The full EZ workspace for lookups, history, and configuration.
_Avoid_: Full app

**Quick Lookup panel** The compact lookup surface available while working in another app.
_Avoid_: Lite app, quick app, Quick Look

**Lookup** One independent request and its answer, using an Action, input values and a Model Preset.

**Model Preset override** A temporary preset choice for the current lookup, replacing the Action's default.

**Lookup view** describes the shared task in both windows. Compose prepares a
new lookup. Read shows the selected answer. Edit draft opens the retained
inputs. Back to answer keeps edits. Reuse request loads recorded inputs.
The [agent guide](apps/ez/docs/agent-access.md#draft-state) maps these names to wire values.

**EZ only** and **Shared** name Action scope. **Models** lists Model Presets.
**History** shows entries from the **Library**. CLI operations keep the
`library` noun because they also address records outside the current History list.
