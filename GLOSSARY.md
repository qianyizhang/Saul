# Shared vocabulary

These meanings apply across applications; surface-specific names live in the
[Chrome glossary](apps/saul/GLOSSARY.md) and [macOS glossary](apps/ez/GLOSSARY.md).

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
| Entry                   | One saved item shown in History.                                                                                                                                                                      |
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
The [Saul glossary](apps/saul/GLOSSARY.md) describes other Call choices.

Use Settings, History, Details, More, Save, Cancel, Copy and Stop consistently.
Explain submits a captured passage; Run executes an EZ action; Send submits a
message or follow-up. Reuse restores an editable draft. Run again starts a fresh
attempt from current input. Regenerate starts another attempt from the recorded
input. Retry uses the recorded input of an unsuccessful attempt.

**Min Mode** is the compact everyday presentation with [secondary labels and descriptions omitted](DESIGN.md#min-mode).
**Refresh** reads current state; **Reload** reads saved settings. Neither generates.
