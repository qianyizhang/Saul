# Saul

Shared language for reading and organizing open browser tabs across Saul's surfaces.

See the [shared vocabulary](../../GLOSSARY.md) for actions, presets and inspection.

## Language

**Call Saul**:
The page-level command, named for _Better Call Saul_. It runs the selected Call
over captured page context; a selection of tabs runs once per page.

**Call**:
A configurable operation over captured context. Summarize is the default page
Call. A custom Call can prepare text and chain model requests within one run,
sharing cancellation and producing one final result. For page Calls, coverage
and truncation remain explicit.
_Avoid_: Action (when referring to page-level Calls)

**Annotation Call**:
A Call the annotation editor runs once per selected annotation using that
annotation's evidence and comment. See [Annotation Calls](docs/custom-actions.md#annotation-calls).

**Action**:
In Saul, an operation over local context, such as selected text. It uses the
[shared Action model](../../GLOSSARY.md), distinct from a page-level Call.

**Call preset**:
A saved Call choice and its model preset. The model preset selects connection,
model and options; the Call defines what to do with the page.

**Write preset**:
A model preset with the Write capability. Every new page Call uses one.
Choosing a default Write preset for Summarize leaves other Calls’ choices intact.

**Window**:
A Chrome window containing an ordered set of tabs and tab groups. In Saul's
extension navigation, Window names the view of the window containing Saul.
_Avoid_: Tabs workspace, current workspace

**Tab board**:
The surface for viewing and organizing tabs across open Chrome windows.
_Avoid_: Tabs, Windows & tabs, workspace

**Tab group**:
A named collection of tabs within one window.
_Avoid_: Folder, window group

**Agent access**:
Opt-in article and Reading Context access for a paired integration in this profile. A pairing
identifies a registration. Programs that can use its credential share its grants.

**Reading Context**:
[Saved evidence](docs/native-messaging.md#read-saved-context) for an exact URL.
A pairing can read annotations in this Chrome profile or explanations on this
Mac only when granted each permission. Sharing an article grants neither.

**Capture**:
A snapshot of readable content with its source, time and coverage. A temporary
article share gives one pairing access to a capture without granting tab access.
See [sharing](docs/native-messaging.md#share-or-read-an-article).

**Local tool access**:
The profile’s permission for local clients such as the CLI and Codex to use Saul.
It includes tab inventory and controls access to additional browser operations.
_Avoid_: Codex tab access

**Tabs**, **Pages**, **History**, **Annotations**:
The Local tool access groups for tab and window inventory and organization, live
page content and interaction, saved passages and lookups, and saved notes and
their evidence. **History Read** gives local clients opt-in, read-only access
to visible records from both apps. See [Local tool permissions](docs/native-messaging.md#local-tool-permissions).

**Read** and **Write**:
Read permits inspection and supported previews. Write includes Read and permits
applying changes or taking actions in the group.

**Selection**:
The tabs explicitly chosen for a tab operation.
_Avoid_: Queue, batch

**Summary**:
A bilingual reading result produced by the default Summarize Call. **Summaries**
remains the existing name of the saved-results surface, which also holds custom
Call text results.
_Avoid_: Digest, window digest

**Summary reader**:
A disposable view of a saved Call result and its progress. Closing the reader
does not delete the result.
_Avoid_: Export preview, downloaded report

**Proposal**:
A suggested browser reorganization awaiting the user's Apply action.
_Avoid_: Manual edit, live layout

**Annotation**:
A saved comment on a page target, with its evidence, status and attributed replies.

**Target**:
The selected text, element or area an annotation refers to.

**Annotation marker**:
A numbered control that opens the annotation beside its target.

**Page index**:
The Annotations sidebar list of records for the current page.

**Corner dock**:
The single viewport-corner capsule that groups page-level launchers (such as
explanations and the Annotations count) without overlapping.
_Avoid_: floating pills, corner badges
