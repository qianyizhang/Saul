# Trace reads inherit source access

Accepted 2027-01-02. Supersedes the separate read permission in
[ADR 0012](0012-call-traces.md).

A failed launch may leave no result. A retry may overwrite the last failure.
Even a content-free timeline reveals when someone worked and which operations
failed. A separate trace grant can survive loss of access to the result.

Keep short-lived, typed events in History. The runtime observes work in
progress and the storage owner records committed transitions. Check the
source's current read permission and visibility before listing, counting or
returning events. A launch without a record belongs to Calls in its originating
profile. A pairing that can read one run can inspect only that run.

This lets an agent diagnose a failure without fetching the answer. Bounded
pages and expiry limit exposure at the cost of incomplete older timelines.
The [History contract](../../contracts/history.md#call-traces) defines the details.
