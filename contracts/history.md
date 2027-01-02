# Shared history

Saul and EZ store saved work in `~/Library/Application Support/Little Clarity/history.sqlite3`.
[The schema](history.sql) is packaged with both the [Saul Node store](../apps/saul/native/storage/history.mts)
and the [EZ Swift store](../apps/ez/Sources/EZCore/HistoryStore.swift). SQLite
transactions serialize writes; both adapters use owner-only files, a busy
timeout, foreign keys and secure deletion. Loss of the store blocks access.

Both apps can read, search, copy and delete saved passages and native lookups.
The [History reader design](presentation.md#history-reader) owns shared navigation and labels.
Only Saul runs browser work and presents saved summaries. Active execution and
drafts remain app-owned; browser recovery is scoped to the originating profile.
History reloads on focus or activation without periodic polling.
EZ loads list projections in 100-row cursor pages and fetches full saved details
on selection. Search covers all saved query/answer text, not only loaded rows,
and retains localized case-insensitive substring matching. Pagination does not
change frozen Retry/Reuse/Follow-up inputs or saved record identities.

Both Libraries search each visible attempt’s full saved user prompt and answer. A follow-up
can contain a quote from an earlier attempt. That quote is searchable for as long as the
follow-up is visible. Saul also searches the selected text, page title and URL.

Saul’s [Reading Context](../apps/saul/native/storage/reading-context.mts) uses
the existing read-only Library path. It selects visible annotation records
for the requesting Chrome profile and visible completed browser text turns
on this Mac under distinct grants. Every query is scoped to one exact URL.
See [access and exclusions](../apps/saul/docs/native-messaging.md#read-saved-context).

## Accepted interface

Schema v5 uses this interface for the shared SQLite store. [Decision and rationale](../docs/adr/0007-history-records-and-entries.md)

A **collection** defines scope and access. A **record** has a stable, opaque identity within that scope.
An **entry** is an independently identifiable contribution to a record. An **event** records a
committed fact about a record or entry. A **view** defines a typed result, order, filters and missing
behavior. One record can participate in several views. Feature owners define meaningful transitions,
view semantics and payload versions. History owns identity, visibility, ordering, consistent reads
and atomic commits. SQLite layout, transport names and image chunking belong to the adapters.

The Saul [operation registry](../apps/saul/shared/protocol/history-protocol.mts)
declares the input, result, reconnect policy and affected record targets. It
rejects unrecognized fields on incoming writes and passes parsed command values,
including defaults, to storage. The Node repository resolves any indirect target
from SQLite within the same transaction. Existing result and stored-row readers
keep their compatibility rules.

A receipt fingerprints the original wire command and owner. An exact valid retry
from an earlier client still matches when the parser supplies a default. A legacy
command containing a field the writer now rejects requires an explicit refresh
to inspect its outcome. The database schema stays at version 5.

| Operation                                       | Observable contract                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list(view, query)`                             | Return a page of records. Apply access and visibility before search snippets, counts, ordering and pagination. An opaque cursor belongs to its scope, view, filters and visibility.                                                                                                                                                                 |
| `get(record, view, options)`                    | Read one saved record at a revision, with the exact saved input/output appropriate to that view.                                                                                                                                                                                                                                                    |
| `attachment(ref, options)`                      | Load bytes on demand under the same scope and visibility as the owning content.                                                                                                                                                                                                                                                                     |
| `writer.commit(record, changes, write)`         | Check the authorized change and expected revision (or absence for creation). Commit all semantic events, attachment references and derived state together and assign their per-record order. Return an acknowledgement and revision. Snapshots are sufficient for ordinary documents. Partial streams and transfer chunks are private working data. |
| `mask(record, write)`, `restore(record, write)` | Hide or restore one record. Restore retains the original identity and posting position.                                                                                                                                                                                                                                                             |
| `maskLibrary(expectedSnapshot, write)`          | Mask visible shared Library records in one transaction after validating the confirmed snapshot and active work.                                                                                                                                                                                                                                     |
| `purge(record, write)`                          | Permanently remove one record, including masked content, search projections and attachment bytes no longer referenced. A late callback cannot resurrect it.                                                                                                                                                                                         |

Every mutation has an operation identity. A recognized repeat with identical input resolves to the
original acknowledgement. Conflicting use of that identity fails. A stale revision rejects the whole
change. A malformed or lost acknowledgement leaves the outcome uncertain. Refresh or inspect the
receipt before further action. Destructive writes never replay automatically. Operational
deduplication may retain payload-free identities. [Bounded recovery](../docs/adr/0006-bound-local-recovery.md)

The two adapters expose whole-record lifecycle actions. They do not offer
collection-wide permanent clear, independent entry changes or general entry
pagination. Opening a record still reads its saved attempts, activity and
replies. Saul keeps the existing wire names for those feature reads. The
private storage layer still expires previously masked entries independently.

Reads default to `visible`. Authorized callers may request `masked` or `all`. The latter labels
masked entries. A parent mask hides its children by default. Restoring a parent respects individual
child masks. Masked items are excluded from automatic reuse. Restore never runs a provider.

## Deletion and retention

- **Delete** masks one whole record. Each collection owns its retention setting. Library, Call runs
  and annotations use **365 days from masking**. At expiry the item is no longer restorable and
  cleanup purges it. Both apps expose **Recently deleted** for shared Library records.
- **Active work** must stop before deletion. The owning feature can offer **Stop & delete** and
  wait for settlement. When the other app owns the work, identify it. Apply the guard atomically
  to the affected scope so a concurrent admission cannot invalidate the decision.
- **Move all…** in Recently deleted confirms the visible Saul and EZ
  Library on this Mac, independent of the current search, filter or page. The
  app reads the visible snapshot before confirmation. The writer checks it
  again in the transaction and rejects changed history or active work. A bulk
  move masks only records and gives them one 365-day retention start. It keeps
  earlier record and child masks and their original timestamps. Call runs and
  annotations have independent scopes.
- After an uncertain bulk acknowledgement, an explicit retry sends the exact
  operation identity and confirmed snapshot. A committed receipt returns
  success before testing the current snapshot. The same request with no
  receipt can commit only while its confirmed snapshot still matches. A stale
  action needs a fresh review and confirmation. The browser uses a distinct
  command so an older helper cannot interpret this move as a permanent clear.
- **Delete permanently…** purges the selected record in Recently deleted at
  its revision.

## Feature responsibilities

- The Library can open a saved record by marking the exact displayed completed run viewed and
  loading attempts. A newer completed run stays unread. Reading owns admission, active execution,
  cancellation and live overlays. Frozen input remains available for supported Retry/Reuse paths.
- A fresh Call run has one identity and ordered page items, including single-page runs. Shared
  configuration belongs to the parent. Per-page progress belongs to the item. Calls owns reuse
  and retry eligibility. Legacy wire/table names are private adapter details.
- An annotation has one logical entry per human reply or generated attempt. A completed attempt
  supplies the posted reply exactly once. Failed attempts appear in activity history. Conversation
  order is the commit order of posting. An earlier start time does not move a later reply forward.
- Views and payloads can evolve independently of tables. Specify missing values for optional fields.
  Version breaking changes. Older writers must preserve unfamiliar fields or reject the write.
  Both runtimes reject unknown newer database versions.

## Call traces

[Trace reads inherit source access](../docs/adr/0013-history-traces.md).
Apply the current grant, profile or pairing scope and visibility **before**
pagination and aggregation, including on every continuation. Both parent and
entry must be visible. Never promote the previous diagnostics grant to result access.

Saul assigns a `traceId` to each launch or retry. The `runId` identifies a saved
Call and can span launches. Each page execution has an `attemptId` and its timed
operations have a `spanId`. Launches without results require Calls Read in the
originating profile. [Call storage](../apps/saul/native/storage/history-traces.mts)
commits transitions with the owning write. Other observations are best effort.
Missing events cannot establish whether a request was sent or saved.

The [shared v5 extension](traces.sql) records Reading, Annotation and EZ attempt
status changes inside the writer’s transaction. Their attempt ID also identifies
the trace. A writable open by either updated app installs the extension.
Older databases return empty pages until observation begins. There is no backfill.
The Library is shared on this Mac. Annotation reads require a specific
annotation ID and the owning Chrome profile. Pending EZ entries stay out of
the saved Library tool view. Purging entries removes their events.

The [wire contract](../apps/saul/shared/protocol/history-traces.mts) admits IDs,
timestamps, closed event and reason sets, and numeric or boolean measurements.
Exclude URLs, titles, text, prompts, answers, credentials and free-form errors.
Reads expire after seven days. Writes prune to 4,096 events per surface and
owner. Expiry is independent of History revisions. Agent reads preserve unread
state and never submit work.

[Agent queries](../apps/saul/docs/native-messaging.md#read-call-traces) ·
[Storage tests](../apps/saul/tests/storage.test.ts) ·
[Retry test](../apps/saul/tests/e2e/pdf-attachment.spec.ts)

## Personal-data cutover

Saul, its history helper and EZ require schema v5. Writers initialize an
empty database in one transaction. Readers require an initialized database.
Reject other versions and nonempty unversioned databases without conversion.
Keep browser profile ownership and the original `selection.bookmarked_at`
timestamp when bookmarking repeatedly. [Upgrade instructions](../docs/setup.md#shared-history-upgrade)

## Acceptance

Run shared fixtures through the Node and Swift production adapters where both support the view,
and feature fixtures through their owning interface. Verify ordered replies mixed with failed
attempts, concurrency and uncertain acknowledgements, visible/masked reads and attachments,
Recently deleted on both surfaces, 365-day expiry, bulk mask receipt replay, stop-before-delete, scoped purge, masked
reuse exclusion, fresh initialization, v5 reopen and refusal of unsupported databases. Exercise
old rows missing a newly added field. Preserve the search, paging, frozen-input and reopen
guarantees described above. [History fixtures](fixtures/history.json) ·
[Attempt fixtures](fixtures/attempts.json) · [Execution contract](actions-and-attempts.md#execution)
