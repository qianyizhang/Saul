# Use an agent with EZ

Ask your agent to connect to EZ. In **Settings → Preferences → Agent access**,
choose **Connect…**. Match the name and short code with the agent's request
and choose **Allow draft access**. EZ returns to the current lookup. If other Settings
edits are unsaved, finish them first. Reuse this pairing for later tasks.

**Allow draft access** lets the integration read saved settings and prompts, inspect
and prepare the live draft and show either window. It cannot submit, edit
saved settings or read the Library. **Pair only** starts with no content or
write grants. Open [Manage… → Permissions](../../../contracts/presentation.md#agent-permissions)
to review a pairing. With one agent, permissions open automatically.
**Done** closes both panels when Settings has no unsaved edits.

**Current draft → Read** unlocks **Prepare** and **Run** separately. Run can
incur model charges and saves to Library. **EZ windows → Show** is independent.
In **Settings**, **Create local** and **Edit local** apply to EZ text Actions.
In **Shared Actions**, **Create** and **Edit** also affect Saul. Enable only
the operation you need. **Library → Read** covers both apps on this Mac.
Changing permissions invalidates previews and run handles. A running request
can still be stopped in EZ. Quitting closes access and follows the normal
[attempt shutdown](architecture.md) path.

## Command discovery

The [installer](../../../docs/setup.md#ez-agent-access-and-skill) exposes
`ez`. CLI and MCP use the same per-user registration. No Chrome or Node
process is required.

```sh
ez tools
ez help draft prepare
ez pair codex --request
export EZ_INTEGRATION=codex
ez status
ez preflight
ez capabilities
ez draft read
```

The request stores one public invitation under `~/.ez`. EZ checks it when you
open Connect or click Check again. It expires after ten minutes. Manual
pairing uses the public code printed by `ez pair codex`. Keep the private key
in that directory private. Programs that can use the key share permissions.
Register `ez mcp` as a stdio server with the same environment if desired.
Use names such as `ez_draft_read` and `ez_settings_preview`.

Use `ez preflight` or `ez_preflight` for permitted Action metadata and draft
readiness. [Check both apps](../../../docs/setup.md#check-both-apps) in one command.
[Read, Prepare and Run](../../../contracts/presentation.md#agent-permissions) replace this pairing’s permissions only on Apply.

Tools and help work offline. Each entry from `ez tools` matches `ez help COMMAND`.
The `command` field is the CLI spelling. The remaining schema matches the MCP
tool, including its name, description, arguments and read-only hint. Status checks the listener. Capabilities lists
the operations actually authorized for this key. When no socket is available,
check the app, registration and local sandbox access. A disabled listener and
a closed app both return `app_not_running`. No command launches the app.

## Draft state

With draft read access, `preflight` returns `lookupView` and an optional
`blocker` alongside the existing `draft` flags. It omits input values and
prompts. `draft read`, `draft prepare` and `actions preview` return those
fields with the actual draft. A blocked draft includes a human-readable `reason`.

- `compose` shows the new lookup. `read` shows the selected answer. `editDraft`
  shows retained inputs while preserving the answer. `window show` opens Quick
  Lookup (`quick`) or the main window (`main`) in the current view. It never sends.
- `presetSource` describes the effective Model Preset in a draft response.
  Next lookup shows Action default (`default`), Run with override (`override`) or
  Saved request (`replay`). A missing preset reports `unavailable`. The Action inventory
  uses `local` for EZ only and `shared` for Shared.
- For `settings_open` or `busy`, wait for the user or current lookup. For
  `missing_inputs`, inspect `missing`. For `unsupported_draft`, `preset_unavailable`,
  `connection`, `invalid_request` or `unavailable`, follow `reason` and recheck.
  Never change sharing or billing to bypass a blocker.
- `ready` evaluates the retained draft independently of the visible answer,
  grants and prior submission. Check `submitted` and review the exact values
  before an authorized Run. A view change alone leaves the revision intact.

[CLI and MCP checks](../Tests/EZStateChecks/AgentChecks.swift) exercise discovery,
permissions and review tokens against disposable data.

## Prepare and verify

1. In `settings read`, choose a model-backed text Action without search or
   image input. Use its ID and field names. Inspect
   `draft read` for the current revision and occupied state.
2. Pass a JSON object to `ez draft prepare -` on stdin. Include `revision`,
   `actionId`, a `values` object keyed by the Action's fields and optionally
   `presetId`. Preserve existing input. Use `replace: true` only with explicit
   authority to replace an occupied text draft. Resolve images in EZ.
3. Verify the actual values, summed UTF-8 `inputBytes`, `missing`, `ready` and
   `submitted`. A prepared draft can wait for a working connection. Use
   `ez window show '{"window":"quick"}'` or choose `main` to display it.
   Neither operation sends a model request.

## Changes and model requests

Settings and Library changes follow the [paired preview and apply workflow](../../saul/docs/native-messaging.md#authorize-edits-and-runs).
Inspect the scope and changes. Apply the same edit with the returned review
token. EZ [creates and edits text Actions](../../../contracts/configuration.md#agent-action-creation)
with existing Model Presets. Use `createAction` with explicit scope and verify
the returned `actionId` with `settings read`. It preserves the app's own preferences and credential controls.
Library listing supports query, ID, bookmark and Recently deleted filters.
Use returned cursors with the same filters. Reading returns the visible
lookup text. Bookmark, unbookmark, delete and restore are per record.
Preview and apply reject a bookmark change that would leave the entry unchanged.
Permanent deletion stays in the UI.

For an authorized model request use `actions preview` on the current draft.
Check readiness and the effective model. Pass its `review` to `actions run`.
Use the same token as `runId` for `actions status` or `actions stop`. If the
handle was lost, `ez actions status` returns this pairing’s latest run ID,
Library ID and status in the current app session. Check the ID before
attributing a result. Stop always requires the exact ID. Completed
text is capped at 32,000 characters with a truncation flag. Inspect the saved
Library entry for the full result. Search, image work and frozen replay stay
in the native UI.

`submitted` describes the current draft. Writing back identical text or
saving unchanged settings preserves it. Editing the input, changing its
Action or preset, or starting a new draft clears it. Use run status to
verify completion even if the draft has since changed.

Follow the returned error code and recovery guidance. For `conflict` reread
and preview again. For `busy` preserve current work. For `outcome_unknown`
verify the saved state or run status before considering another request.
If access changed during a write, check the result in EZ. The change may
already be saved even when the pairing can no longer read it.
Never automatically resend a model request.

[Protocol and lifecycle](adr/0004-pair-the-running-app.md) ·
[Offline socket checks](../Tests/EZStateChecks/AgentChecks.swift)
