# Pair local integrations within the macOS account

**Accepted design decision for the [agent-native campaign](../agent-native-campaign.md).**
See [paired article access](../../apps/saul/docs/native-messaging.md#pair-an-integration) for the implemented rules. The existing [Saul local tools](../../apps/saul/docs/native-messaging.md#local-tool-permissions)
still use profile-wide permissions.

## Context

The user wants to authorize two integrations differently, share with one
recipient and revoke one without disturbing the other. A browser session
identifies a connected profile. A display name such as Codex identifies
neither the caller nor a particular conversation.

## Choice and trade-off

The macOS user account is the outer trust boundary. Pair a registration
that can prove possession of its own credential. Scope authority and
attribution to that registration and profile. Keep legacy access independent
and off by default. An agent cannot grant itself permissions.

This lets independently installed apps support local CLI and MCP clients
without a permanent identity broker. It does **not** isolate programs under
one login that can read a paired credential or invoke a client that uses it.
Name this limitation at pairing. Never label a registration as a verified
application, user or conversation. Anyone sharing the same registration has
its effective grants. Separate grants require separate registrations.

Checking the signature of a generic runtime would identify the runtime.
Authenticating an application through a verified peer would require a
different launch and transport contract. Reconsider that cost if access
must withstand untrusted programs running as the same user.

## Feasibility evidence

At `b4e2435` on macOS arm64 the registered `saul-tabs` command used stdio,
the signed Node executable bundled with ChatGPT and the installed
`bridge/mcp.mjs`. Two separate launches under the same login, with empty
fixture home, runtime and diagnostic directories and different synthetic
`clientInfo.name` values, both initialized as `saul-tabs` 1.4.0 and listed
30 tools. Only `initialize` and `tools/list` were sent. This shows the entry
point can be launched independently. It says nothing about permission to
read a tab. The [stdio entry](../../apps/saul/native/mcp.mts) and
[native host](../../apps/saul/native/hosts/tabs.mts) carry no verified parent
application identity.

A disposable Node 24 experiment used two in-memory P-256 key pairs, Node
signing and Web Crypto verification. A synthetic verifier checked fresh
challenges, session, profile, registration, grant revision and operation
against a recipient-bound cursor. It accepted the owner and a fresh proof
after reconnect. It rejected replay, altered input, a copied cursor with
the other key, a false client ID, a wrong profile, an unknown registration,
a denied write, expiry, queued work after revocation and an old cursor after
re-pairing. Deliberate reuse of the owner's key was accepted, illustrating
the trust limit.

This was an isolated feasibility test. No real keys, Chrome profile, agent
grants or account data were used. It does not establish transport security,
credential storage, Chrome interoperability or production authorization.
The [campaign gates](../agent-native-campaign.md#increment-1-release-gates)
require real implementation tests before article delivery.
