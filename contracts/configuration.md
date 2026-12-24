# Shared configuration

Swift and Node share `~/Library/Application Support/Little Clarity/settings.json`.
Saul uses its history/configuration helper to access it. Each app reads saved settings on
load/reload and for new work; EZ also reloads on activation outside Settings.
An open editor retains its draft until explicit save or recovery.

Saul keeps [paired permissions](../apps/saul/docs/native-messaging.md#authorize-edits-and-runs)
in the granting Chrome profile, outside shared settings. Each permission
defaults off, including for registrations created before it existed.

## Agent Action creation

Both apps accept `createAction` through `settings preview` and `settings apply`.
Require Settings Read for preview. Apply needs `createLocalActions` for
local scope or `createSharedActions` for shared scope. Edit grants cannot
create Actions. Both Create permissions default off on upgrade.
Preview is read-only. Apply requires the same edit, pairing revision and saved
configuration. It allocates a new ID, verifies the save and returns `actionId`.
The current selection and defaults stay unchanged. [Wire examples](fixtures/agent-operations.json)

| Field          | Rule                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| `scope`        | Explicit `local` or `shared`. No fallback.                                                                    |
| `name`         | Unique in scope, up to 80 UTF-16 units.                                                                       |
| `presetId`     | Existing compatible Write Model Preset. Shared Actions require a shared preset.                               |
| `instructions` | Literal text, up to 32 KiB.                                                                                   |
| `template`     | Optional, defaults to `{{text}}`. Shared Actions accept only the text field and start with extra context off. |

No execution, deletion, connection or Model Preset creation is implied.

## Connections and presets

`modelPresets` owns the common `revision`, `connections` and `presets`.

- **Connection:** stable `key`, `name`, `kind` (`chatgpt-plan` or `openai-api`),
  with optional pinned `accountId` for plan or `baseUrl` for API. The defaults
  use keys `gpt-plan` and `openai-api`. A bound account or endpoint cannot be
  retargeted. Add another connection instead; unbound legacy entries require
  an explicit choice. The shared list wins over EZ's legacy list after import.
- **Preset:** UUID `id`, `name`, `model`, `effort` (empty means Default),
  `fast`, and optional `connectionKey`, `capability`, `imageOptions` and
  `speechOptions`. Omitted typed fields decode as `gpt-plan` / Write. Presets
  never contain secrets. [Connections](fixtures/connections.json) tests pin
  the stable binding in both runtimes.
- **Write:** Plan and custom chat-completions endpoints support Write; official
  OpenAI also supports Draw and Speak. New model selections use advertised
  none/minimal/low, then advertised default, then first available effort;
  start at Standard. Plan Fast requires catalog support. EZ API Write can request
  priority. Saul preserves API effort and Fast options it cannot run and blocks
  execution rather than silently dropping them.
- **Draw:** `imageOptions` holds size, quality and optional `outputFormat`.
  [Fixtures](fixtures/image-options.json) pin square/landscape/portrait,
  low/medium/high, and PNG/GIF, rejecting arrays, unknown fields and null without
  rewriting the file. Default is PNG. GIF requires GPT Image 2.6 and no source
  image; API defaults are 9 frames at 200 ms. Both apps freeze the chosen format
  in the attempt and preserve returned bytes/media type. EZ additionally supports
  PNG image edits. New API starters require explicit choice of a catalog model.
- **Speak:** saved Realtime model and `speechOptions.voice`; absent voice
  options use Marin. [Fixtures](fixtures/speech-options.json) reject null, arrays,
  unknown fields and unsupported voices. Both apps offer deliberate Settings
  playback without preview history; Speak is distinct from Write.

Keep unsupported or removed saved choices visible for repair. The [credential
contract](credentials.md#connection-identity-and-catalogs) owns catalog discovery,
refresh and lifetime. Catalog membership does not itself establish protocol
support. Use [frozen attempt routing](actions-and-attempts.md#execution) for
execution and retry.

- **Rename connection** changes its display name and preserves the key.
- **Move presets** changes the selected presets’ connection keys in one settings
  save. The destination must support their capabilities. The move preserves preset
  IDs, model choices and options. Unavailable choices stay visible for repair.
  Connections shows how many presets in that app use each connection. **Move
  presets** appears for sources with at least one preset; an empty connection
  can still be a destination. Saul also counts its browser-local presets.
- **Delete connection** removes the definition after its saved preset references
  have been moved or removed, including browser-local preset references in Saul’s
  settings. Sign-out and API key removal are separate credential operations.
- **Remove shared preset** checks saved local and shared model Actions, Summarize and custom Call model references under
  the settings write lock. The save lists any actions that still need a replacement.
  An action rebind staged in the same save counts toward the check. Existing missing
  references stay visible for explicit repair.

## Unified configuration scopes

The scoped sections are `apps.saul.settings`, `apps.saul.calls` and
`apps.ez.configuration`. Each has a numeric `revision` and object `value`.
Save checks the shared and affected scope revisions together. It stages and
flushes a whole-document replacement, preserving sibling scopes and unknown
root fields. Invalid or stale saves leave the document intact and preserve the
draft. Browser scopes are capped at 750 KB of serialized UTF-8 JSON under the
1 MiB native-message limit.

Swift and Node use a SQLite `BEGIN IMMEDIATE` lease in
`settings.json.lock.sqlite3`, with a five-second busy timeout. The JSON document holds the settings. The
SQLite file also retains the public connection setup reservations and binding
generations used by the signed owner. Keep this file across restarts. Removing
it would also erase the evidence needed to reject stale work. Per-binding
SQLite files in the adjacent `settings.json.connections/` directory hold live
read or write locks. Process exit releases those locks. See the
[shared setup contract](credentials.md#shared-connection-setup-and-execution)
for mixed-version guarantees and coordinated upgrades.
Chrome-local commits are separate. Saul reports uncertain
effects without replay and offers [Settings review](../apps/saul/docs/product.md#settings-and-models).

The root `sharedActions` section contains version 1 and an `actions` array of up to 32 [shared text Actions](actions-and-attempts.md#action-preparation). Absence means an empty library. Both writers check and advance the `modelPresets` revision for edits in [one transaction](../docs/adr/0010-share-text-actions.md). Local defaults and Calls reference shared UUIDs. Deleting an Action leaves missing references visible for explicit repair. A downgraded writer can also remove a referenced Model Preset. Never substitute another model.

Shared model definitions come from `modelPresets`. Saul's scope owns local
settings, actions, bindings and app-local presets. Its `connectionProfiles`
maps shared keys to local profiles without copying secrets, adopting only an
already selected official endpoint or an explicit profile choice; a credential
remains bound to its connection and endpoint. The Calls scope owns the current
Summarize Write preset reference and the custom Call library. A custom selection and previous choice reference entries in that library. A shared selection uses `sharedActionId` instead. Preset definitions stay
with their shared or app-local owner. Builder drafts and active execution stay
in the browser runtime. API-only Saul can use local settings without the
configuration helper; after adoption, helper loss blocks saves. EZ's scope owns
its local actions and configuration choices. Min Mode, native shortcuts, window
placement and board layout use app-local stores. History and credentials are
separate owners.

## Connection data upgrades

Each app imports its old ChatGPT presets once. Duplicate names get numeric
suffixes; IDs and action references are preserved or remapped locally. Deleted
presets stay deleted; referencing actions require an explicit new choice.
Legacy EZ definitions seed the shared list only if absent. EZ retains its old
configuration file for recovery.

Saul preserves an explicit legacy Summarize preset reference when moving it to
the Calls scope. It migrates a legacy connection-only choice only when one
existing Write preset exactly matches the old bound account, model and options.
Otherwise the user selects a preset before a new run. Saved attempts retain
their historical routes for Retry. See [Calls and summaries](../apps/saul/docs/calls.md#start-stop-and-reopen).

Configuration and history consume legacy connection fields once, retaining
IDs, model choices and user input. Conflicting old and new fields block upgrades
and preserve the source. Wire/runtime types use canonical names. Serialized
`recipes` and `recipeSnapshot` remain stable. See [setup](../docs/setup.md#shared-history-upgrade)
before opening data with a changed schema.

## Examples

[Shared settings](../config.example.json) and [example Call](fixtures/config.calls.json)
are credential-free production-store fixtures for Swift and TypeScript. The
example Call returns the title without inference; its code remains unapproved
until explicitly selected. Models are illustrative and still require catalog
support. The examples are not backups or import commands.
