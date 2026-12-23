# Pair clients directly with the running EZ app

Accepted for 4E.

A client preparing a draft needs the user's current input, pending request
and selected Action. A helper opening the settings file or SQLite by itself
could miss an edit or bypass the native admission checks. A browser bridge
would make Chrome a prerequisite.

Bundle a signed Swift executable named `ez-cli`. The name avoids a collision
with `EZ` on case-insensitive volumes. Both CLI and stdio MCP clients use the
same [operation registry](../../Sources/EZAgent/Operations.swift). The running
app alone owns the socket, permission decisions, draft and model work.
Closing a window keeps the listener available. Disabling the last registration
or quitting closes the listener and active connections. A client never starts EZ.

Use the [local account trust boundary](../../../../docs/adr/0009-pair-local-integrations.md).
A public request is only an invitation. The user checks its short code and
decides what to grant in EZ. Each connection receives a fresh challenge with
the protocol version, pairing name, grant revision and nonce. The registered
key signs those bytes and the exact request. A changed registration invalidates
pending proofs. Separate apps have separate keys and permissions. Local programs
able to use the same key can exercise its permissions.

This adds a native adapter and an explicit pairing step. It avoids another
service, a second owner for saved data and an installation dependency on Node.
See [agent access](../agent-access.md) for current behavior.
