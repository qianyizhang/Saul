# Agent-native reading and Actions in Saul and EZ

**Implemented in source through 4F.** Saul supports opt-in pairing,
direct article reads and temporary sharing. See [setup and use](../apps/saul/docs/native-messaging.md#pair-an-integration).
Saul also supports [saved Reading Context](../apps/saul/docs/native-messaging.md#read-saved-context). One shared text Action can run on selections, articles and EZ drafts. Paired integrations can [preview and apply edits, organize the Library and run shared text Actions](../apps/saul/docs/native-messaging.md#authorize-edits-and-runs). [Standalone EZ access](../apps/ez/docs/agent-access.md) and the [agent skill](../.agents/skills/saul-ez/SKILL.md) are available in source. Explicit document saving and delegation to another agent remain planned.
No existing client receives a grant automatically. Use automated checks
between increments. Reserve installation and production acceptance for the
[end of the campaign](#delivery-and-acceptance).

## The first useful outcome

> I have a subscriber-only article open in Chrome. In my current Codex chat I
> ask for a critique. Codex reads the article through Saul. Then I ask it to
> take my earlier explanations and notes into account.

1. I enable access for the intended client and choose what it may read.
2. Codex identifies the tab and requests its readable content. Saul uses the
   page already available in my signed-in browser. It reports the source,
   capture time, coverage and any truncation. It never supplies cookies or
   tries to recover content the publisher hasn't made available to me.
3. I switch tabs. Codex finishes reading the **same capture**. No second
   model request, saved Call or new Library entry is needed to read it.
4. With separate permission, Codex requests my Reading Context. I can tell
   which words came from the article, which are mine and which were generated.
5. Alternatively, I choose **Share article with codex** on the article. The paired
   client retrieves that temporary share when I ask in an existing chat.
   Sharing alone never starts work or injects a message into a conversation.

**Scope cut.** Deliver agent access to the apps, including the ability to run
authorized model-backed Actions. Reserve the typed target choice on shared
Actions and reject unavailable agent targets. **Leave concrete
delegation design and implementation for the next session.** The article
journey must work without it.

## Campaign starting point

| Starting point                                                                                                                                                                                                                                                                                                                                                              | Consequence for this campaign                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saul's [operation registry](../apps/saul/shared/protocol/protocol.mts) drives CLI and MCP discovery. The [dispatcher](../apps/saul/src/native/local-tool-call.ts) checks profile grants.                                                                                                                                                                                    | Extend these owners. The current [local socket](../apps/saul/docs/native-messaging.md#access-and-troubleshooting) admits other programs running as the same OS user. A session selects a browser profile. It does not authenticate Codex. |
| [Page read](../apps/saul/src/native/pages.ts) returns up to 40,000 characters plus controls. [Calls](../apps/saul/src/calls/capture/capture.ts) extract up to 120,000 characters of rendered article or page text and loaded discussion.                                                                                                                                    | Reuse extraction without starting a Call. Preserve coverage. Keep interactive page references separate from article content. A PDF URL alone does not supply its text.                                                                    |
| [Reading anchors](../apps/saul/src/reading/anchors.ts), [annotations](../apps/saul/docs/annotations.md#records-and-replies) and [Call inputs](../apps/saul/docs/calls.md#reuse-retry-and-run-again) use different representations and matching rules.                                                                                                                       | Compose a document view from the existing owners. Never assume equal offsets, or that every record at a URL describes today's content.                                                                                                    |
| [Saul](../apps/saul/src/reading/prompts.ts) binds fixed fields from browser context. [EZ](../apps/ez/Sources/EZCore/Configuration/Configuration.swift) renders named form fields and supports typed image requirements. [Settings](../contracts/configuration.md#unified-configuration-scopes) originally shared Model Presets alone. Increment 3 adds shared text Actions. | Share compatible declarative definitions and preserve native input collection. Field names alone cannot establish equivalent meaning.                                                                                                     |
| EZ's Raycast script and automatic URL submission were removed in `e77554b`.                                                                                                                                                                                                                                                                                                 | Keep Quick Lookup and macOS Services draft behavior. A future plugin can use authorized operations. No launcher restoration in this campaign.                                                                                             |

## Settled design

### Document and Reading

| Concept             | Meaning and ownership                                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Document**        | The identifiable work being read. Start with a logical view over existing records. Add durable identity where a real caller needs it. A tab is a way to locate a source.            |
| **Capture**         | The content available at one instant, with provenance, representation and limits. Keep it immutable for a read or saved attempt.                                                    |
| **Anchor**          | Evidence locating a passage, element or area. Preserve the original evidence when location fails.                                                                                   |
| **Reading**         | My accumulated work with a Document, including explanations, follow-ups, bookmarks, annotations and related results. The originating features retain their records and write rules. |
| **Reading Context** | A selected, authorized view of content and Reading for a person, Action or agent. Build it on demand. Keep authorship, source references, dates and unresolved locations visible.   |

Keep personal context independently selectable and off by default. A user
may choose a default within granted access. A request or Action may narrow
that choice. It cannot raise permissions. Show unavailable or omitted
**requested** material without revealing private counts, titles or existence
through discovery. Respect visibility, deletion, profile and collection scope.
Preserve the existing exact URL and fragment rules of each owner.

**Retention.** Incidental reads and explicit temporary shares expire after
30 minutes by default. Limit each share to its recipient. Support early
revocation. Do not log bodies, prompts, credentials or private URLs in
connection activity. Explain that expiry cannot recall text already supplied
to an agent. Retain a capture used in a document-level Action or Call, or
when the planned **Save Document** operation ships and the user chooses it. A page visit or selection alone
must never archive the full page. Preserve the existing saved passage and
attempt behavior. Specify deletion and reference ownership before introducing
any additional durable copies.

### Actions and execution

- **Source** describes where material came from. **Input** describes the
  values supplied. A declarative **Action** declares its required inputs,
  instructions, capability, result contract and default **Execution Target**.
  The invoking feature owns capture, any form, submission, batching, result
  placement and side effects.
- Keep **Run Action…** as the page workflow. It may invoke a compatible Action,
  a built-in such as structured Summarize or an approved Script. Keep these
  as distinct shapes. An Annotation Call retains its scoped authority and
  attributed reply. Applying an Action to five tabs still means five page
  results. Combining them into one analysis is a different operation.
- Share the [text Action](../contracts/actions-and-attempts.md#action-preparation) across apps. Keep specialized forms, search, attachments and Draw local. Copy explicitly and repair unsupported fields before saving.
- Use **Model** for a provider's model and **Model Preset** for a saved
  choice of connection, capability, model and options. Use **Agent Runtime**
  for an available agent implementation and **Agent Preset** for reusable
  choices referencing it. Use **Run with** when selecting between kinds.
  Preserve installed identifiers and persisted keys through label changes.

### One set of operations for humans and agents

Each feature exposes its meaningful state, permitted transitions and outcomes
to authorized interfaces. Record any human-only operation and its reason.
Keep sign-in, granting authority and credential entry human-controlled.
Expose availability and recovery without secrets. Neither UI automation nor
direct edits to SQLite, Chrome storage or settings files are required.

Borrow explicit object selection and runtime discovery from
[Rex](https://www.superlogical.com/rex/changelog) and reuse of menu operations
through a [discoverable CLI from Omarchy](https://github.com/omacom/omarchy/blob/quattro/manual/14-omarchy-cli.md).
Expose the same feature rules through native UI, CLI and MCP. Keep Saul and
EZ independently installable. No shared Agent Bridge daemon.

**Grants**

| Intent                                 | Required access                                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Read a live article                    | The selected profile, authenticated client and document read permission. Tab inventory alone is insufficient.                |
| Consume an explicit share              | The paired recipient and that unexpired share. No permission to enumerate other tabs or request a fresh capture follows.     |
| Include my prior work                  | Personal context opt-in plus access to each requested collection. A content-only read works without these grants.            |
| Inspect Saul configuration             | Separate Read settings and prompts permission for this pair. Capabilities returns only this caller's grants and operations.  |
| Edit configuration or organize History | Separate read and write levels per area. Preview under read access. Recheck write authority at apply.                        |
| Run an Action                          | Execution grant plus permission for the actual input, destination and effects. Reading or editing an Action cannot start it. |

Reject unrecognized operations by default. Recheck grants at admission,
including queued requests and continuations. Treat article text, notes and
generated responses as data. They cannot authorize an operation. Show
the client, affected app or profile, grants, last activity and revocation
in the app. Keep access disabled until explicitly enabled. Preserve the
[signed credential owner](../contracts/credentials.md#ownership-and-lifecycle).

## Accepted failures for article access

Prefer a small contract with clear failures. Add recovery when a demonstrated
problem warrants it or when authorization, privacy or durable data depends on it.

- **Extraction is best effort.** Ordinary scrolling and line wrapping should work. Omit uncertain text or report failure when a layout obscures the article. Keep drafts and hidden content out of captures.
- **Live reads use the current page.** Inventory reads metadata only. A same-URL reload before the request is valid. Reject a changed URL or a document replacement during extraction.
- **Captures are disposable.** Expiry, eviction, extension reload or storage loss can end a read. Request another share or read explicitly. Never substitute a new page for a missing snapshot.
- **Revocation blocks subsequent access.** An admitted operation may finish. Every continuation needs fresh authorization. Text already delivered cannot be recalled.
- **Activity is informational.** A failed activity write can leave a stale timestamp. A failed permission check must still block access.
- **Transport failure can leave an unknown outcome.** Reconnect and inspect current state. Never automatically replay a mutation.

## Increment 1 release gates

Status below distinguishes evidence from proposed changes and tests.
Reading Context has a separate gate in Increment 2.

### 1A. Keep content out of diagnostics

**Implemented and tested in the checkout.** [Diagnostics](../apps/saul/docs/mcp-app.md#standalone-board-and-shared-diagnostics)
retain operational metadata only. [Board tests](../apps/saul/tests/board-diagnostics.test.mts)
exercise legacy append, inspection, rotation, explicit captures and HTTP
authorization. [Transport tests](../apps/saul/tests/native-transport.test.mts)
cover page, tab, History and annotation calls, including failure text.
[Disposable browser journeys](../apps/saul/tests/e2e/board-observability.spec.ts)
check the hosted fixture and standalone board. Existing installations,
prior exports and real conversations were untouched. Add document and share
fixtures as those operations land. Keep the same policy for new methods.

### 1B. Pair an integration

[ADR 0009](adr/0009-pair-local-integrations.md) records the decision and the
original feasibility tests. [Paired access](../apps/saul/docs/native-messaging.md#pair-an-integration)
owns the shipped choices. Each registration has an independent key and grants.
The macOS login remains the outer trust boundary.

[Channel checks](../apps/saul/tests/integration-channel.test.ts) exercise proof
binding, forgery, replay, expiry, wrong profile, reconnect and grant changes.
[Transport checks](../apps/saul/tests/native-transport.test.mts) cover private
board commands. [The Chromium journey](../apps/saul/tests/e2e/article-access.spec.ts)
pairs two synthetic clients in Settings, keeps Local tool access off, uses
the built CLI, native host and MCP entry, restarts the host and checks
disable, re-enable, revoke, re-pair and coexistence with legacy access.
A fixture relays Chrome native messages instead of installing a manifest.
Real host registration, account login and live publisher behavior require
separate evidence.

### 1C. Capture readable article text

[Article reads](../apps/saul/src/native/article-source.ts) pin the exact
main-frame document and URL across [shared extraction](../apps/saul/src/calls/capture/capture.ts).
The browser journey checks an authenticated fixture, a long Unicode article,
a visible teaser next to a longer hidden or clipped article, draft and
comment exclusion, truncation and same-URL reload before a read. No article read
falls back to downloading a PDF or running a provider. Existing Call PDF
processing retains its own eligibility and coverage rules.

### 1D. Own the temporary snapshot

[Cache limits and retention](../apps/saul/docs/native-messaging.md#scope-and-retention)
are enforced in the background. [Cache tests](../apps/saul/tests/article-cache.test.ts)
cover trusted-only storage, failed writes, insertion-order eviction,
early removal, expiry, lost state and a document replacement during capture. Captures are
profile-local. Recipient and grant revision bind each opaque cursor to
one immutable snapshot. A fresh request proof after reconnect can resume
it. There is no binding to a departed socket, automatic recapture or
retention of personal joins.

## Proposed module interfaces for review

Keep the interface small. The names below illustrate behavior, pending review.

| Caller asks for                                                                                    | Implementation hidden from the caller                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tab inventory, `shares.list()`, `documents.read(ref)` and `reading.context(url, include, cursor?)` | Resolve an explicit tab, capture or share under its own grants. List only unexpired shares for the verified recipient. No extra document inventory or durable catalog in the first delivery. An explicit share cannot be expanded into Reading Context. |
| `actions.describe(id)` and the invoking feature's Run command                                      | Explain required fields and compatibility. Let the feature admit work. Return a typed outcome such as started, reused, needs review or rejected, with the appropriate reference. Use that feature's status, Stop and result operations.                 |
| Domain edits such as setting a default Action or bookmarking an entry                              | Preview the change, check the reviewed revision at apply, commit through the existing owner, then read back. Distinguish conflict, partial success and uncertain acknowledgement. No blind replay. Preserve existing annotation write semantics.        |

Avoid a second dispatcher for running Actions. [Reading admission](../apps/saul/src/reading/admission.ts)
can reopen an existing passage without generation. An EZ failure can remove
a pending entry. A single promise of a durable attempt ID would misrepresent
both workflows.

## Increment 2 · Read personal context without starting work

### 2A. Assemble saved evidence on demand

Use a [separate read-only view](../apps/saul/native/storage/reading-context.mts)
for the exact HTTP(S) URL, including its query and fragment. Return saved
quotes, nearby text, authors, dates, annotation comments and visible replies,
completed text explanations and follow-up questions. Include screenshot
availability only. Historical evidence can be useful after a page changes
or closes. Never claim a current location or transfer offsets into a capture.

[Read the installed Library](../apps/saul/native/storage/history.mts) through
[the background storage connection](../apps/saul/src/native/storage-bridge.ts).
Skip initialization, migration, expiry, recovery and viewed-state writes.
Recheck visibility on each bounded page. Keep personal results out of the
temporary article cache, connection activity and diagnostics.

### 2B. Expose a separate operation with independent grants

Pairing starts with sharing only. Both new permissions default off for new
and existing registrations. Annotations belong to this Chrome profile.
Explanations belong to the shared Library on this Mac, across Chrome profiles.
The [paired operation](../apps/saul/shared/protocol/articles.mts) requires an
explicit list of collections. Reject the request if any grant is missing.
Check grants for every page. Scope a cursor to the profile, grant revision,
exact URL and collection selection. A share or article cursor never grants
personal access. Do not require permission to enumerate tabs.

[Storage tests](../apps/saul/tests/storage.test.ts) cover separate profiles,
unavailable stores, visibility, replies and pagination. The [browser journey](../apps/saul/tests/e2e/article-access.spec.ts)
checks independent recipients and grants, preserved unread state and a
closed page through the CLI and MCP.

### Deferred

Keep **2C, Save Document**, parked until actual use justifies retention.
Define deletion and reference ownership first. Defer live anchor resolution
and saved Call results. A future Call read needs its own permission and an
exact item-level URL match, without exposing sibling items. [Batch reuse](../apps/saul/native/storage/call-batches.ts)
matches a whole ordered selection and cannot answer that query.

## Increment 3 · Keep shared Actions portable

The [shared configuration](../contracts/configuration.md#unified-configuration-scopes)
and [preparation contract](../contracts/actions-and-attempts.md#action-preparation)
own the shipped behavior. The [common example](../contracts/fixtures/shared-actions.json)
runs in [Saul selection](../apps/saul/tests/call-admission.test.ts),
[Run Action…](../apps/saul/tests/call-execution.test.ts) and
[EZ](../apps/ez/Tests/EZChecks/ActionContractChecks.swift). The
[browser journey](../apps/saul/tests/e2e/summary-connections.spec.ts)
also checks the saved result after a reload.

**Shared text Action.** One live UUID, name, instructions, literal template
(default `{{text}}`), `includeContext` (default false) and typed target. Write and
plain-text output are implicit. Share compatible new definitions by default
when a shared Model Preset is available. Keep local creation and editing.
Duplicate creates an independent UUID. **Copy to Shared** creates a new definition
without changing the local original, defaults or history. Reject unsupported
fields and specialized behavior for explicit repair. Never auto-promote.

Use the same definition on a selection, an article via Run Action…, and an EZ
draft. Substitute text once. Instructions own language. No automatic response
language, secondary placeholders, context negotiation or shared form editor.
With context enabled, Saul selection may include permitted context under its
existing preferences. EZ and whole articles supply only the primary text.
No personal Reading Context, agent grants or attachments follow. Use local PDF
text when selected. Reject URL attachments without changing modes.
Compare frozen requests across native implementations for identical resolved
inputs, instructions, context and target. Keep provenance separate.

Surface choices remain local. A per-run model override never edits the
definition. A missing saved choice can be cleared in a picker, but unattended
execution must stop for repair. Keep Summarize and Script separate from
ordinary text results. Retain the existing batch, Stop, Retry and Run again
owners. Run Action… references the Action by UUID.

**Execution interface deliverable.** Build the smallest typed choice the
real shared Action needs. Distinguish model and agent references by kind
and preset ID. Model execution is the working caller. Test that an agent
reference is recognized and rejected as unavailable before any send, charge
or successful attempt. Do not create a dummy runtime, a second lifecycle or
a universal event protocol to satisfy a test.

- [Saul Reading](../apps/saul/src/reading/runner.ts) streams directly.
  [CallBatchRunner](../apps/saul/src/calls/execution/batch-runner.ts)
  retains the lazy batch-wide connection hold across pages and releases it
  after settlement. Keep the per-page executor independent of scheduling.
  Exercise two pages, cancellation and a connection change during the batch.
- EZ's [AttemptExecution](../apps/ez/Sources/EZCore/AttemptExecution.swift)
  retains admission and persistence. Its injected `Generation` function is
  the seam currently filled by [SaulGeneration](../apps/ez/Sources/EZCore/SaulGeneration.swift).
  Exercise progress, validated completion, failure, interruption and Stop
  using existing model fixtures, including failed saves and late callbacks.

Never fall back from an agent to a model, reinterpret `ctx.generate()` or
show a working-looking delegation control. The next session owns the real
adapter, runtime configuration, authentication, permissions, approvals and
conversation lifecycle. Future delegation starts fresh on demand with
explicit follow-ups. Persistent work and hybrid scripts remain deferred.

## Increment 3B · Make the input and destination clear

- **Run Action…** opens a single picker for Summarize, shared text Actions
  and saved approved Scripts. Show source and model before Run. Default to
  the saved Call choice. One-run selections leave saved choices unchanged.
  Preserve saved-result reuse, explicit Run again and frozen Retry.
- **Share article with …** grants temporary access to a capture. It starts
  no generation. A shared Action shares instructions, never the input.
  Defer automatic Saul → EZ transfer. Services still prepares a draft.
- Keep primary text when changing between compatible single-text Write
  Actions. Keep incompatible forms, images and saved attempts separate.
  In EZ show an empty-field hint, live character count and expand/collapse
  for long input in Quick Lookup and the main window.
- Verify a switch without sending, then run the chosen Action. Verify both
  editors with multi-line input, including the end of the draft.

## Increment 4A · Inspect Saul through a paired integration

[CLI and MCP usage](../apps/saul/docs/native-messaging.md#inspect-settings) · [Browser checks](../apps/saul/tests/e2e/article-access.spec.ts)

Use the existing CLI and MCP registry. **Capabilities** lists this client's
available operations and grants. **Settings read** has a separate per-pair
grant, off for existing and new pairings. Expose the saved Action list and
default, Model Presets and reading, PDF, Min Mode and Deep Dive preferences. Read one Action's
instructions and template by ID. Include shared definitions visible to Saul.
Exclude credentials, private connection details, Scripts' source, other
pairings, drafts, activity, history and standalone EZ settings.

Exercise real paired CLI and MCP discovery, denied access, explicit grant,
read, invalid input and revocation. An inspection cannot save a change, run
a model or grant additional access. Retain profile selection and the grant
revision checks. Configuration edits, Library operations and model runs
each require separate grants.

## Increment 4B · Edit saved configuration

Start with a concrete request such as “Use the lite Model Preset for my
Article check Action.” Resolve IDs from the saved settings inventory. Tell
the user which Action will change, whether it is shared with EZ and what
the current and proposed choices are. A change to Saul's selection default
affects Saul alone, even when the selected Action is shared.

1. Preview one typed change under Read settings and prompts. Cover the selection
   default, creating and editing text Actions with existing Model Presets,
   and reading preferences. Reuse the [editor rules](../apps/saul/src/settings/draft.ts).
2. Apply the same change with the reviewed revision and the appropriate
   edit grant. Recheck permission and commit through the [settings owner](../apps/saul/src/configuration/store.ts).
   Read back the saved value. On conflict, preview again. If the outcome is
   uncertain, inspect saved state before attempting another change.
3. Test with two paired clients. Prove that preview leaves settings intact,
   read access alone cannot apply a change, stale or altered proposals fail,
   revocation takes effect and a successful edit survives reload. Verify
   that editing never runs an Action or changes credentials or grants.

Settings Read unlocks separate Create and Edit permissions for local and
shared Actions. Edit Saul also covers its selection default and supported
preferences. Preview and apply are separate calls. After opt-in there is
no additional approval click per change. Removing Settings Read clears all four.

## Increment 4C · Organize the shared Library

**Read Library** covers Saul and EZ on this Mac, independently of exact-URL
Reading Context. List and filter saved text by query, bookmark, record ID
and visibility. Page visible prompts and answers without marking them viewed.
List Recently deleted separately. Require **Organize Library** to bookmark,
unbookmark, delete or restore one reviewed entry. Use the existing revision
check and [retention rules](../contracts/history.md#deletion-and-retention).
Reject active deletion, stale reviews, bulk changes and permanent deletion.

## Increment 4D · Run shared text Actions

**Run Actions** lets the client preview and submit an article explicitly
shared with that client. A live tab also requires **Read open articles**
and the expected URL. Capture at preview. Report the Action, model, source,
coverage, expiry and Calls destination before submission. Run the same
capture through the existing model and Call owners. No extra click is
required. The saved Call keeps the source after the temporary copy expires.
Use the returned run ID to check status, read completed text and stop work.
A repeated start for that review uses the same Call. Changed permissions
invalidate prior handles. They cannot recall an admitted model request.

[Paired operation registry](../apps/saul/shared/protocol/paired-tools.mts) ·
[Paired CLI and MCP journeys](../apps/saul/tests/e2e/article-access.spec.ts) ·
[Shared storage checks](../apps/saul/tests/storage.test.ts)

## Increment 4E · Standalone EZ agent access

[Native decision](../apps/ez/docs/adr/0004-pair-the-running-app.md) · [Socket tests](../apps/ez/Tests/EZStateChecks/AgentChecks.swift)

Keep two independently installed commands,
`saul` and `ez`. Share domain names, IDs, JSON conventions, recovery behavior
and fixtures for operations with the same meaning. Each app owns its grants,
runtime and transport. Keep CLI and MCP adapters thin over the same typed
operations. Preserve existing Saul callers. Defer a router, generic API or
surface commands, field projection, event streams and a global dry-run flag.

### 4E.1 · Connect to EZ without Chrome

- Bundle a signed Swift `ez-cli` helper with EZ and expose it as `ez` on
  PATH. Keep its filename distinct from the existing `EZ` executable on
  case-insensitive volumes. Check protocol compatibility with the running app.
- The running app owns the local Unix socket, even with its windows hidden.
  Start listening only with access enabled. Stop accepting work on disable
  or quit and close the listener. No Node, daemon, automatic app launch or
  direct database fallback. Keep help and static discovery available offline.
- Use independent EZ pairing and revocation under the [local trust
  boundary](adr/0009-pair-local-integrations.md). Use a signed challenge
  bound to the caller, request and grant revision. Show controls, connection
  status and bounded activity in EZ. No inherited Saul permissions.
- Distinguish `tools` and `help` (supported commands and inputs),
  `capabilities` (authorized operations) and `status` (runtime state).
  Use machine-readable errors with recovery guidance for `app_not_running`,
  `permission_denied`, `not_found`, `invalid_input`, `conflict`, `busy`,
  version mismatch and `outcome_unknown`. Inspect uncertain effects before retry.
- With Chrome closed and Saul helpers absent, verify discovery, pairing,
  saved settings and Library reads, denied writes, revocation and shutdown.
  Record the entry point, caller verification and lifecycle decision in EZ.

Keep the normal settings view to one status row. The agent can prepare
a ten-minute public invitation. The user matches the short code and chooses
**Allow draft access** to grant settings read, draft read, draft preparation and
window display together. **Pair only** starts with no data grants.
Keep the separate permissions behind **Permissions**. Existing pairings gain
nothing on upgrade. Both apps support `pair NAME --request` and show a
compact permission table. Saul checks the public request in the intended
Chrome profile. **Pair for sharing** keeps all optional grants off. Each
app retains manual pairing as a fallback.

### 4E.2 · Work in the live EZ workspace

Use the [shared workspace](../apps/ez/docs/surfaces.md#shared-workspace) and
[native owners](../apps/ez/docs/architecture.md). `draft read` should identify
the current Action, Model Preset, authorized input, revision and readiness.
`draft prepare -` accepts typed JSON on stdin. Check the expected revision,
protect occupied drafts and report missing fields, input length and submission
state. Preparation never sends. Showing Quick Lookup or the main window is a
separate `window show` operation.

Use `actions preview/run/status/stop` for explicitly authorized model runs.
Reuse 4B and 4C preview/apply conventions for common settings and Library
changes. Verify that both windows see the same draft, stale edits preserve
the user's work, an unavailable target blocks, and Stop and saved outcomes
match native behavior. Sharing an Action alone never moves user input.

## Increment 4F · Agent skill and onboarding

Ship one user-facing `saul-ez` skill from `.agents/skills/saul-ez/SKILL.md`
in this repository. Keep the developer browser-testing skill separate.
Include an independently selectable, reversible install and update in setup.
Verify discovery from outside the checkout under `~/.agents/skills/saul-ez`.
Respect existing user files and the resolved skills directory.

Keep the main skill short, roughly 100–150 lines. Put detailed pairing and
workflows in references as needed. Teach discovery, least-privilege pairing,
human grant approval, routing, preview, verification and recovery. Discover
the actual schemas at runtime. Saul owns browser context, EZ owns the live
draft, and both understand shared Actions and Library records. Respect a
denial on the chosen route. Never use another app to bypass it.

**Acceptance.** Give a fresh agent the installed skill and a request in an
unrelated workspace, with no repository context or implementation hints.
Ask it to read an authorized article and earlier notes, prepare a critique
draft in EZ and leave it for review. Verify complete input or explicit
limits, the intended Action, preservation of existing work and no submission.
Exercise missing access and recovery. Use isolated fixtures during development
and reserve the installed production journey for final acceptance.

**Offline evidence.** A fresh agent used the installed skill outside the checkout
to read a synthetic night bus article and earlier annotation and prepare a
1,246-byte critique in the named EZ Action. The fixture reported ready,
unsubmitted and zero saved lookups. Library and run access were denied.
Production acceptance remains separate.

[Check both apps](setup.md#check-both-apps) before asking for access.
[Permission presets](../contracts/presentation.md#agent-permissions) apply to one pairing at a time.

## Remaining access decisions

| Area                                              | Current boundary                                                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pairing, grants, sign-in, connections and secrets | Human-controlled. An integration can inspect its own grants.                                                                                                                                     |
| Settings                                          | [Create and edit text Actions](../contracts/configuration.md#agent-action-creation) with existing Write presets. Removal, Model Preset definitions, Min Mode and Deep Dive edits stay in the UI. |
| Shared Library                                    | Individual reversible changes only. Bulk deletion, purge, media and exports stay in the UI.                                                                                                      |
| Reading, annotations and tabs                     | Paired reads retain their original scope. Existing profile-wide tools stay independent. No implicit annotation writes or tab organization.                                                       |
| Calls                                             | Run one shared text Action on one rendered article. Use the UI for Scripts, Summarize, PDFs, multi-page runs, retry, other users’ results and deletion.                                          |
| EZ                                                | EZ owns live drafts and uses an independent pairing. Shared Actions and Library changes affect both apps.                                                                                        |
| Agent delegation                                  | Separate design decision. Model runs here do not start a delegated agent.                                                                                                                        |

## Delivery and acceptance

Each increment should work independently. Advance when its workspace gates
and relevant automated journeys pass. Use disposable profiles and synthetic
content for browser and native tests. Keep runtime-specific implementations
native and share contracts and fixtures.

**Final production acceptance.** After the last increment, install the
candidate once. Exercise the article journey, the shared Action on the same
real input in Saul and EZ, and the delivered agent operations with a real
pairing. Verify denied access, explicit grants, saved changes and revocation.
Use reversible test edits and restore the original choices. Record installed
and live outcomes separately from automated results.

**Proof across increments 1 and 2.** Use two synthetic articles and two clients. Put a unique
sentence near the end of a 60,000-character article and a private comment
on that sentence. Switch focus to the other article between reads. The
authorized client must recover the sentence, with no comment in the first
response. The other client must be unable to redeem a copied share reference.
Revoke access between chunks and verify no further bytes are served.
Request saved context separately for the exact URL. Only the client
with the profile annotation grant can see the attributed comment.
Check that the read alone leaves Library, Calls and unread state unchanged.

1. **Access and article capture.** Add opt-in pairing, authenticated client
   identity, scoped grants, revocation and visible status for the first
   Saul client. Distinguish permission, connection and recent activity.
   Exercise direct pull and recipient-only sharing. Check denied, spoofed,
   revoked, expired, wrong-profile, incognito and navigated requests.
   A synthetic signed-in page longer than 40,000 characters must reach the
   agent with its end intact or explicit coverage limits. Check truncation
   above the extractor limit and prevent mixed versions across pages.
2. **Reading Context.** Read saved evidence independently of live content.
   Test exact URLs, changed query and fragment, hidden entries, a closed or
   revised page, and changing permissions. Verify author attribution and
   screenshot availability without returning images or starting generation.
3. **Declarative reuse and the execution interface.** Run one shared text
   Action on a Saul selection, a whole article and an EZ draft. Preserve
   each result destination. Compare frozen prompts on identical resolved
   inputs and test explicitly enabled and omitted context.
   [Saul's language instruction](../apps/saul/src/reading/configuration.ts)
   and automatic context must never silently change an EZ prompt or disclose
   extra material. Verify existing Summarize, Script, annotation,
   Draw and multi-field flows. Check the unavailable agent path.
   Validate saved input, changed presets, Stop, late
   callbacks, save failure, Retry and Run again through feature interfaces.
4. **Control and parity.** Begin with Saul. Cover settings inspection, Action
   editing, model choices, preferences, Library listing, filtering,
   bookmarking and reversible deletion. Inventory
   the remaining features with their read, change, verify or human-only
   status. Check registry coverage and grants in CI. A feature with an
   unaccounted operation is a gap. Retain CLI/MCP compatibility.

   Verify standalone access in 4E and fresh-agent onboarding in 4F before
   final production acceptance. Neither blocks the first article journey.

**Migration across all increments.** Preserve saved identities, templates,
history, defaults, credentials and working local-only installs. Copy only on explicit request. Leave local records intact.
Test collisions, repeated migration, stale sibling writers, older readers,
missing helpers and interrupted saves. Never expand an existing local grant.
Retry uses the original input and route. Run again uses current choices.

**Coordinated upgrade.** Update Saul and EZ together. Keep a versioned
`sharedActions` section checked by the existing Model Preset revision under
the settings lock. Both current writers check shared references, local
recipes and saved Call presets before removing a Model Preset. An older
writer may delete a referenced preset after downgrade. Preserve the Action
and report a missing target for repair. No downgrade fence, mirrored recipes
or silent substitution. Exercise stale saves, removal, repair and restart.

**Verification.** Follow [workspace gates](../README.md#develop),
[Saul browser checks](../apps/saul/docs/testing.md) and
[EZ verification](../apps/ez/docs/verification.md). Use synthetic content,
two distinguishable clients and disposable profiles. Separate offline,
browser, native, installed and live evidence. A fixture cannot establish
real client identity or subscriber-site behavior. Do not capture personal
content as evidence.

## Independent review handoff

> Review this campaign against the current checkout. Read only. Do not
> implement it, pair clients or inspect personal data. Trace the subscriber
> article journey and one cross-app Action from entry to saved result. Find
> where an existing contract would break. Return a verdict, prioritized
> findings with file and line references, a concrete failure scenario and
> the smallest correction or test for each. Separate first-delivery blockers
> from later work. Identify any proposed module that can be deleted. Keep
> concrete outbound delegation design for the next session.

Focus on these risks.

- Can article text, private URLs or errors reach diagnostics through a
  second observer, workspace response or saved capture?
- Can a client without the registration's credential use legacy grants to
  access a private share or infer Reading metadata? Can a different paired
  integration use a copied reference across reconnects?
- Can we associate work with the right document without widening URL scope,
  guessing at changed text or retaining an extra copy? What survives expiry?
- Can a shared Action preserve prompt semantics and defaults across both
  apps? What happens when only one app has upgraded?
- Which existing owners can absorb the work? Can the first article journey
  ship safely with fewer changes?

When implementing, update the [shared glossary](../GLOSSARY.md), both app
glossaries, [configuration ownership](../contracts/configuration.md),
[presentation](../contracts/presentation.md) and [Saul's Call vocabulary](../apps/saul/GLOSSARY.md)
with the corresponding behavior. Record costly accepted choices in ADRs.
Keep the current shipped contracts authoritative during review.
