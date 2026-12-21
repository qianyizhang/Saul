# Agent-native reading and Actions in Saul and EZ

**Campaign draft for independent review · baseline `e77554b`.** The product
decisions below are settled. The proposed interfaces and delivery order are
open to review. Existing [architecture](architecture.md) and
[contracts](../contracts/README.md) govern shipped behavior until each change
lands. This document grants no access to a browser, account or personal data.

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
5. Alternatively, I choose **Share with Codex** on the article. The paired
   client retrieves that temporary share when I ask in an existing chat.
   Sharing alone never starts work or injects a message into a conversation.

**Scope cut.** Deliver agent access to the apps, including the ability to run
authorized model-backed Actions. Build and test the typed interface for the
opposite direction, where an app delegates to an agent. **Leave concrete
delegation design and implementation for the next session.** The article
journey must work without it.

## What exists today

| Starting point                                                                                                                                                                                                                                                                                                                                       | Consequence for this campaign                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saul's [operation registry](../apps/saul/shared/protocol/protocol.mts) drives CLI and MCP discovery. The [dispatcher](../apps/saul/src/native/local-tool-call.ts) checks profile grants.                                                                                                                                                             | Extend these owners. The current [local socket](../apps/saul/docs/native-messaging.md#access-and-troubleshooting) admits other programs running as the same OS user. A session selects a browser profile. It does not authenticate Codex. |
| [Page read](../apps/saul/src/native/pages.ts) returns up to 40,000 characters plus controls. [Calls](../apps/saul/src/calls/capture/capture.ts) extract up to 120,000 characters of rendered article or page text and loaded discussion.                                                                                                             | Reuse extraction without starting a Call. Preserve coverage. Keep interactive page references separate from article content. A PDF URL alone does not supply its text.                                                                    |
| [Reading anchors](../apps/saul/src/reading/anchors.ts), [annotations](../apps/saul/docs/annotations.md#records-and-replies) and [Call inputs](../apps/saul/docs/calls.md#reuse-retry-and-run-again) use different representations and matching rules.                                                                                                | Compose a document view from the existing owners. Never assume equal offsets, or that every record at a URL describes today's content.                                                                                                    |
| [Saul](../apps/saul/src/reading/prompts.ts) binds fixed fields from browser context. [EZ](../apps/ez/Sources/EZCore/Configuration/Configuration.swift) renders named form fields and supports typed image requirements. [Settings](../contracts/configuration.md#unified-configuration-scopes) share model definitions while Actions are app-scoped. | Share compatible declarative definitions and preserve native input collection. Field names alone cannot establish equivalent meaning.                                                                                                     |
| EZ's Raycast script and automatic URL submission were removed in `e77554b`.                                                                                                                                                                                                                                                                          | Keep Quick Lookup and macOS Services draft behavior. A future plugin can use authorized operations. No launcher restoration in this campaign.                                                                                             |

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
when the user chooses **Save Document**. A page visit or selection alone
must never archive the full page. Preserve the existing saved passage and
attempt behavior. Specify deletion and reference ownership before introducing
any additional durable copies.

### Actions and execution

- **Source** describes where material came from. **Input** describes the
  values supplied. A declarative **Action** declares its required inputs,
  instructions, capability, result contract and default **Execution Target**.
  The invoking feature owns capture, any form, submission, batching, result
  placement and side effects.
- Keep **Call Saul** as the page workflow. It may invoke a compatible Action,
  a built-in such as structured Summarize or an approved Script. Keep these
  as distinct shapes. An Annotation Call retains its scoped authority and
  attributed reply. Applying an Action to five tabs still means five page
  results. Combining them into one analysis is a different operation.
- Share compatible Actions across apps. Start with a single required text
  input. Respect [literal substitution](../contracts/actions-and-attempts.md#action-preparation),
  language, enabled context, field meaning and output requirements. For
  example, an EZ form field named `context` can mean an illustration prompt,
  while Saul's `context` is browser metadata and surrounding text. Preserve
  local forms, sketches, attachments, search requirements and browser-only
  context. Missing required values block with a reason or use an existing
  editable draft. Defer a general form builder.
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

**Proposed grant rules for review**

| Intent                                 | Required access                                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Read a live article                    | The selected profile, authenticated client and document read permission. Tab inventory alone is insufficient.                |
| Consume an explicit share              | The paired recipient and that unexpired share. No permission to enumerate other tabs or request a fresh capture follows.     |
| Include my prior work                  | Personal context opt-in plus access to each requested collection. A content-only read works without these grants.            |
| Edit configuration or organize History | Separate read and write levels per area. Preview under read access. Recheck write authority at apply.                        |
| Run an Action                          | Execution grant plus permission for the actual input, destination and effects. Reading or editing an Action cannot start it. |

Reject unrecognized operations by default. Recheck grants at admission,
including queued requests and continuations. Treat article text, notes and
generated responses as data. They cannot authorize an operation. Show
the client, affected app or profile, grants, last activity and revocation
in the app. Keep access disabled until explicitly enabled. Preserve the
[signed credential owner](../contracts/credentials.md#ownership-and-lifecycle).

**First-delivery risks identified in review**

- Separate [starting the host](../apps/saul/src/native/bridge.ts) from
  authorizing legacy local clients. A [request ID](../apps/saul/native/hosts/tabs.mts)
  only correlates replies. Require verified caller identity and current
  profile grants for each paired request, even after reconnect. Prove that
  enabling only pairing leaves the legacy client denied. Test direct calls
  to unadvertised operations such as `saul_summary_status` as well as CLI/MCP.
  Old grants, cursors and shares must fail after revocation and re-pairing.
- Check rendered eligibility before ranking article roots or appending
  discussion. Test a visible teaser alongside a longer hidden article,
  hidden comments and an unsent editable draft. No private or hidden text may
  escape through extraction or a fallback. Report partial coverage honestly.
- Bind initial capture to the intended live browser document and URL.
  Reject pending navigation and replacement even at the same URL. Use
  [page operation targeting](../apps/saul/src/native/pages.ts) as precedent.
  After capture, serve continuations from that snapshot without consulting
  the newly focused tab.

## Proposed module interfaces for review

Keep the interface small. The names below illustrate behavior, pending review.

| Caller asks for                                                       | Implementation hidden from the caller                                                                                                                                                                                                            |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `documents.list(scope)` and `documents.read(ref, include, cursor?)`   | Resolve the intended document, capture once, apply permissions, join visible records, match anchors, report coverage and page results. A continuation stays bound to the same capture, client and scope or fails explicitly.                     |
| `actions.describe(id)` and the invoking feature's Run command         | Explain required fields and compatibility. Let the feature admit work. Return a typed outcome such as started, reused, needs review or rejected, with the appropriate reference. Use that feature's status, Stop and result operations.          |
| Domain edits such as setting a default Action or bookmarking an entry | Preview the change, check the reviewed revision at apply, commit through the existing owner, then read back. Distinguish conflict, partial success and uncertain acknowledgement. No blind replay. Preserve existing annotation write semantics. |

Avoid a second dispatcher for running Actions. [Reading admission](../apps/saul/src/reading/admission.ts)
can reopen an existing passage without generation. An EZ failure can remove
a pending entry. A single promise of a durable attempt ID would misrepresent
both workflows.

**Execution interface deliverable.** At the existing [Saul Call executor](../apps/saul/src/calls/execution/executor.ts)
and [EZ generation seam](../apps/ez/Sources/EZCore/AttemptExecution.swift),
represent a model or agent target by kind and stable preset identity. Keep
credentials and runtime details private. Prove with a synthetic adapter that
one prepared text request can produce progress, a validated final answer,
failure, cancellation or interruption. Keep resource acquisition and release
inside execution while preserving shared model reservations for a batch.
The feature still owns saved success and retry. Test both native interfaces
with common cases. No new universal task framework.

Production agent targets must report unavailable until a real implementation
exists. Never fall back to a model, silently reinterpret `ctx.generate()`,
or expose a working-looking delegation control. Future delegation starts
fresh by default, on demand. Follow-ups are explicit. Defer process launch,
Codex protocol, authentication, tool permissions, approvals, persistent
conversations, unattended work and hybrid scripts.

## Delivery and acceptance

Each increment should work independently. Review the first article journey
before expanding the content model. Keep runtime-specific implementations
native and share contracts and fixtures.

**First proof.** Use two synthetic articles and two clients. Put a unique
sentence near the end of a 60,000-character article and a private comment
on that sentence. Switch focus to the other article between reads. The
authorized client must recover the sentence, with no comment in the first
response. The other client must be unable to redeem a copied share reference.
After context is enabled, only the authorized client can see the attributed
comment. Revoke access between chunks and verify no further bytes are served.
Check that the read alone leaves Library, Calls and unread state unchanged.

1. **Access and article capture.** Add opt-in pairing, authenticated client
   identity, scoped grants, revocation and visible status for the first
   Saul client. Distinguish permission, connection and recent activity.
   Exercise direct pull and recipient-only sharing. Check denied, spoofed,
   revoked, expired, wrong-profile, incognito and navigated requests.
   A synthetic signed-in page longer than 40,000 characters must reach the
   agent with its end intact or explicit coverage limits. Check truncation
   above the extractor limit and prevent mixed versions across pages.
2. **Reading Context.** Provide separate content and personal reads, explicit
   saving and related records. Test duplicate quotes, moved or missing
   passages, changed query and hash routes, masked history, unavailable
   screenshots and a revised article. Show the reason when an anchor cannot
   be placed. A quote appearing once in a truncated capture and again past
   the cutoff cannot be placed from that partial evidence alone. Reading
   must preserve unread state and never start generation.
3. **Declarative reuse and the execution interface.** Run one shared text
   Action on a Saul selection, a whole article and an EZ draft. Preserve
   each result destination. Compare frozen prompts on identical supplied
   text. Declare language and context explicitly for shared Actions.
   [Saul's language instruction](../apps/saul/src/reading/configuration.ts)
   and automatic context must never silently change an EZ prompt or disclose
   extra material. Verify existing Summarize, Script, annotation,
   Draw and multi-field flows. Exercise the synthetic target and unavailable
   production path. Validate saved input, changed presets, Stop, late
   callbacks, save failure, Retry and Run again through feature interfaces.
4. **Control and parity.** Give both apps independent access controls,
   client status and bounded activity. Cover settings inspection, Action
   editing, model choices, preferences, Library listing, filtering,
   bookmarking and reversible deletion. Test EZ with Chrome closed. Inventory
   the remaining features with their read, change, verify or human-only
   status. Check registry coverage and grants in CI. A feature with an
   unaccounted operation is a gap. Retain CLI/MCP compatibility.

**Migration across all increments.** Preserve saved identities, templates,
history, defaults, credentials and working local-only installs. Migrate only
unambiguous compatible Actions. Leave ambiguous records intact and repairable.
Test collisions, repeated migration, stale sibling writers, older readers,
missing helpers and interrupted saves. Never expand an existing local grant.
Retry uses the original input and route. Run again uses current choices.

**Mixed-version release gate.** Both [Node](../apps/saul/native/storage/shared-presets.mts)
and [Swift](../apps/ez/Sources/EZCore/Configuration/SharedPresetsStore.swift)
check two app-local recipe lists before deleting a shared Model Preset.
Keep default bindings visible to those checks or require compatible writers
before moving the references. Test an older sibling deleting the only
referenced preset in both upgrade orders. Block unsafe migration without
altering the original settings.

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

- Can a legacy same-user client bypass pairing or infer private Reading
  metadata? What proves the recipient's identity across reconnects?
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
