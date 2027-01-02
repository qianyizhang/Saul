# Keep Call traces independently of summary revisions

Accepted 2027-01-02. [ADR 0013](0013-history-traces.md) supersedes the separate read permission.

A panel launch can fail before there is a Call. Reopening can reuse an earlier
result, and retry replaces the page’s latest status. History revisions alone
cannot explain which of these happened. Creating a placeholder summary per
gesture would change reuse and put abandoned setup attempts in the reader.

Give each launch an identity immediately. Keep typed observations in the same
SQLite database as the result with separate ordering, retention and read access.
Link a launch to the run it creates or reuses. Commit saved transitions inside
the owning transaction. An observation failure can leave a gap without
changing whether model work runs or a result is saved. Keeping the stream
separate also lets the agent inspect recent failures without reading the page.

The [History contract](../../contracts/history.md#call-traces) defines retention,
visibility and limitations. This extends the [shared store](0001-share-local-history.md)
and [History interface](0007-history-records-and-entries.md).
