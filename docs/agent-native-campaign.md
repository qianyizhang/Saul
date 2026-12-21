# Agent-native reading and Actions in Saul and EZ

**Status after review of `b4e2435`.** [1A](#1a-keep-content-out-of-diagnostics)
landed in source at `1938ed6`. The [1B feasibility investigation](#1b-pair-an-integration)
is complete. Pairing, grants and article delivery remain unimplemented.
Existing [architecture](architecture.md) and
[contracts](../contracts/README.md) govern shipped behavior until each change
lands. This document grants no access to a browser, account or personal data.

**Next** — implement opt-in integration pairing and exercise its grants on
the real transport with synthetic clients. **Hold article delivery** until
the [first four gates](#increment-1-release-gates) pass. A proof of concept
does not authorize changing the installed integration.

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
authorized model-backed Actions. Reserve the typed target choice on shared
Actions and reject unavailable agent targets. **Leave concrete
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

**Feasibility verdict — proceed with integration-level identity.** See
[ADR 0009](adr/0009-pair-local-integrations.md) for the local launch probe,
two-key experiment and limits. The macOS login is the outer trust boundary.
One pairing represents one registration. All programs able to exercise its
credential share its authority. Display this limitation before consent.
Never claim that the caller is a verified application or a particular chat.
An MCP client name, executable path, socket session or request ID alone
cannot authenticate a registration.

**Implementation requirements still open**

1. The user confirms the requesting integration, profile and grants in Saul.
   Register an opaque client ID, public verification key and grant revision
   in trusted profile storage. Give each integration its own credential
   using platform libraries and protected local storage. Never put secrets
   in CLI arguments, shared settings, diagnostic events or MCP tool inputs.
   Require trusted-only storage before pairing. The current
   [best-effort restriction](../apps/saul/src/configuration/chrome-storage.ts)
   can warn and continue on failure. A failed restriction must block pairing.
2. Carry `auth { clientId, grantRevision, challenge, proof }` beside
   `{ id, method, params }` on the native transport. The extension verifies
   proof over the exact request, profile, current session and single-use
   challenge before dispatch. Reconnect requires fresh proof. Revocation
   invalidates pending requests and outstanding handles. Derive attribution
   from the verified identity, never a supplied author name.
3. Keep grants and shares independent across registrations. A second
   integration with its own key must fail even with the first integration's
   name, client ID or share reference. Disable and revoke separately.
   Do not accept old proofs, cursors or shares after re-pairing. Distinguish
   a valid registration from a currently connected client in both apps.

Separate [host liveness](../apps/saul/src/native/bridge.ts) from legacy grants.
Pairing alone never enables the legacy path. Never downgrade failed proof
to legacy access. Keep discovery minimal and return only the caller's own
capabilities. Explicitly authorize internal [board operations](../apps/saul/native/workspace.mts)
through a verified board path. A hidden command name or caller-asserted
board flag conveys no authority. Protect saved Summary opening, status and
starting new work separately. Preserve the existing trusted UI journey.

**Proof.** With legacy off and pairing on, reject anonymous inventory,
`saul_summary_status`, saved `saul_summary_open`, tab edits and document
reads, including direct transport calls. Verify the authorized board still
works. Test forged author, replay, wrong client, wrong profile, reconnect,
revocation while queued and re-pairing. Test coexistence with legacy on
without widening either client's access. Disclose that legacy page access
still lets same-user programs read pages independently.

### 1C. Capture exactly the readable article

Share the [extractor](../apps/saul/src/calls/capture/capture.ts) across Calls
and document reads. Verify a regular main-frame HTTP(S) document before and
after extraction. Reject pending navigation and same-URL replacement. Bind
to the live browser document as in [page targeting](../apps/saul/src/native/pages.ts).
An injection failure must never cause an agent read to fetch a URL or claim
a PDF. Preserve independently verified PDF behavior for Calls.

Check rendered eligibility before ranking roots and when collecting
descendants, comments and fallback text. A [hidden root can return raw text](https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/innerText).
Exclude hidden, inert, concealed, editable and extension-owned material.
Test a visible teaser beside a longer hidden article, nested hidden comments,
an unsent editable draft and Saul overlays. If coverage is uncertain, return
only verified readable material with limitations or decline capture.

### 1D. Own the temporary snapshot

Proposed first limits, adjustable against fixtures. The trusted extension
background owns one bounded cache per profile in memory-backed
[session storage](https://developer.chrome.com/docs/extensions/reference/api/storage).
Explicitly require `storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })`
before insertion or retrieval. Block on missing API or failure.
Use a separate key namespace and never clear
unrelated session data. No page globals, helper files, SQLite or offscreen
runner startup. Store only article captures and share metadata. Do not cache
personal joins.

- Cap at eight captures and 2 MiB serialized total, subject to available
  capacity. The generated Chrome manifest has no explicit minimum version
  at review. Chrome 111 and earlier have a smaller session quota. Check
  the runtime limit and current usage, handle write rejection and test both
  the 1 MiB and 10 MiB limits with competing session data. Evict only
  least recently used capture entries under pressure.
  Expose no share until insertion succeeds. Expire 30 minutes from creation,
  without sliding renewal. Check expiry on every access and sweep on alarm
  and startup. Purge on revoke or access disable. Treat storage loss, browser
  restart and eviction as explicit expiry. Never recapture silently.
- Bind each cursor to registration, profile, grant revision, capture,
  requested view and expiry. Keep the ephemeral socket session out of the
  cursor. Bind each request proof to its current session and fresh challenge.
  Serialize cache operations and recheck authority
  before handing off bytes. A worker restart or native reconnect may resume
  only after revalidation. Tab closure or focus change cannot alter content.
- Page by encoded bytes, initially at most 32 KiB per content chunk. Preserve
  Unicode boundaries and check the complete serialized response against the
  [native frame limit](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
  after escaping and wrapping. Exercise CJK, emoji, long URLs, quota failure,
  eviction, revocation between reads and expiry with a controlled clock.

## Proposed module interfaces for review

Keep the interface small. The names below illustrate behavior, pending review.

| Caller asks for                                                                     | Implementation hidden from the caller                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing tab inventory, `shares.list()` and `documents.read(ref, include, cursor?)` | Resolve an explicit tab, capture or share under its own grants. List only unexpired shares for the verified recipient. No extra document inventory or durable catalog in the first delivery. An explicit share cannot be expanded into Reading Context. |
| `actions.describe(id)` and the invoking feature's Run command                       | Explain required fields and compatibility. Let the feature admit work. Return a typed outcome such as started, reused, needs review or rejected, with the appropriate reference. Use that feature's status, Stop and result operations.                 |
| Domain edits such as setting a default Action or bookmarking an entry               | Preview the change, check the reviewed revision at apply, commit through the existing owner, then read back. Distinguish conflict, partial success and uncertain acknowledgement. No blind replay. Preserve existing annotation write semantics.        |

Avoid a second dispatcher for running Actions. [Reading admission](../apps/saul/src/reading/admission.ts)
can reopen an existing passage without generation. An EZ failure can remove
a pending entry. A single promise of a durable attempt ID would misrepresent
both workflows.

## Increment 2 · Read personal context without starting work

- Separate consent by actual collection. [History keys](../apps/saul/native/storage/history-repository.mts)
  scope annotations to the browser profile. Library records and saved Call
  results have machine-wide visibility. Say **on this Mac** for those grants.
  Recovery ownership of a run does not establish private read scope. A profile
  grant alone cannot read shared records. Test two profiles visiting the
  same URL with distinct notes, Library entries and Calls before and after
  each grant. Never infer the origin of legacy records.
- Extend [readToolHistory](../apps/saul/src/native/storage-bridge.ts) and
  [readInstalledHistory](../apps/saul/native/storage/history.mts) with typed,
  visible-only queries. Opening the [offscreen runner](../apps/saul/entrypoints/offscreen/main.ts)
  can trigger recovery. Context reads must not start it, migrate storage,
  expire rows, replay work or mark answers read. Test unopened and outdated
  stores, unfinished runs and masked entries. Return unavailable without
  initializing a store. Recheck visibility on every page.
- Match authorized Call items by their own exact URL. [Batch reuse](../apps/saul/native/storage/call-batches.ts)
  matches a whole ordered selection and cannot answer this query. Include
  one matching visible item in a multi-tab fixture and verify no sibling
  title, count, URL or content escapes.
- Only resolve locations against the original live document with the
  feature's own anchor rules. Keep external URL scope exact. Never widen a
  share via canonical URLs or fragments. If the tab closed or changed, show
  authorized saved evidence separately with an unresolved reason. Never
  transplant page offsets into extracted text. Recheck deletion and grants
  before delivery. Design explicit saving and retention separately from
  these read-only queries.

## Increment 3 · Keep shared Actions portable

**First shared shape.** A Write Action with a new shared UUID, one required
`{{text}}` field, literal instructions, a portable plain text result and a
compatible shared Model Preset. Freeze the exact supplied text. Default to
no implicit language instruction or surrounding context for this shape.
An article supplies its captured text, not the [Summary JSON envelope](../apps/saul/src/calls/execution/summary.ts).
Preserve coverage separately. Add a declarative variant to
[FrozenCall](../apps/saul/src/calls/execution/executor.ts) alongside Summarize
and Script. Never pass ordinary text through the bilingual Summary parser.

Keep existing local behavior intact. Saul instructions requesting `<term>`
markup do not automatically qualify for sharing. [EZ rendering](../apps/ez/Sources/EZCore/HistoryEntry.swift)
handles those tags differently for imported answers. Require matching
frozen instructions, user prompt, output semantics, capability and defaults
across all three invocations before promoting a definition. Test Unicode,
literal braces, context-enabled selections and a missing or incompatible
preset. Preserve the original and offer explicit repair on mismatch.

**Execution interface deliverable.** Build the smallest typed choice the
real shared Action needs. Distinguish model and agent references by kind
and preset ID. Model execution is the working caller. Test that an agent
reference is recognized and rejected as unavailable before any send, charge
or successful save. Do not create a dummy runtime, a second lifecycle or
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

## Delivery and acceptance

Each increment should work independently. Review the first article journey
before expanding the content model. Keep runtime-specific implementations
native and share contracts and fixtures.

**Proof across increments 1 and 2.** Use two synthetic articles and two clients. Put a unique
sentence near the end of a 60,000-character article and a private comment
on that sentence. Switch focus to the other article between reads. The
authorized client must recover the sentence, with no comment in the first
response. The other client must be unable to redeem a copied share reference.
Revoke access between chunks and verify no further bytes are served.
In Increment 2 start a fresh authorized direct read with personal context
enabled. Only that client can see the attributed comment.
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
   Draw and multi-field flows. Check the unavailable agent path.
   Validate saved input, changed presets, Stop, late
   callbacks, save failure, Retry and Run again through feature interfaces.
4. **Control and parity.** Begin with Saul. Cover settings inspection, Action
   editing, model choices, preferences, Library listing, filtering,
   bookmarking and reversible deletion. Inventory
   the remaining features with their read, change, verify or human-only
   status. Check registry coverage and grants in CI. A feature with an
   unaccounted operation is a gap. Retain CLI/MCP compatibility.

   **Standalone EZ access is a separate design and delivery slice.** After
   Saul proves the interaction, record an EZ decision on native entry point,
   client registration, local transport, caller verification and shutdown.
   Require independent controls, connection status and bounded activity.
   Prove discovery, read, denied write and revocation with Chrome closed
   and Saul's browser helpers absent. No implicit Node dependency or daemon.
   Keep this gate open until demonstrated. It does not block the article journey.

**Migration across all increments.** Preserve saved identities, templates,
history, defaults, credentials and working local-only installs. Migrate only
unambiguous compatible Actions. Leave ambiguous records intact and repairable.
Test collisions, repeated migration, stale sibling writers, older readers,
missing helpers and interrupted saves. Never expand an existing local grant.
Retry uses the original input and route. Run again uses current choices.

**Mixed-version release gate.** Propose a separate versioned
`sharedActions` section, with a checked revision and UUID references to shared
Model Presets. Keep local definitions and historical IDs readable. Do not
add essential fields to [Saul's local recipes](../apps/saul/src/configuration/definition.ts)
where old saves can discard them, or put Saul string IDs into
[EZ UUID fields](../apps/ez/Sources/EZCore/Configuration/Configuration.swift).
Never empty Saul's required local Action list during promotion.

1. First teach both [Node](../apps/saul/native/storage/shared-presets.mts)
   and [Swift](../apps/ez/Sources/EZCore/Configuration/SharedPresetsStore.swift)
   to preserve the section and check references inside the same settings
   transaction. Current [removal rules](../contracts/configuration.md#connections-and-presets)
   protect the two local recipe lists. Include shared Actions and shared
   references in `apps.saul.calls` in the new checks. Keep app-local preset
   IDs distinct. Old helpers must not silently rewrite shared definitions.
2. Enable shared writes only when protection is enforceable. A new section
   alone cannot stop an older writer from deleting a referenced preset.
   Prove a compatible-writer gate including downgrade, or retain effective
   references visible to both legacy guards. Otherwise block promotion
   without changing existing settings. Test an older sibling deleting the
   sole referenced preset in both directions, simultaneous rebind and
   removal, and restart between phases.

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
