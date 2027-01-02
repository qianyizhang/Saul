# Use an agent with EZ

1. Ask the agent to run `ez pair codex --request` using the [installed CLI](../../../docs/setup.md#ez-agent-access-and-skill). Substitute the intended pairing name for `codex`.
2. Open **Settings → Preferences → Agent access**. Match the name and short code. Use **Add agent** for another pairing or **Check again** to refresh. The invitation under `~/.ez` expires after ten minutes. For manual pairing, enter the public code from `ez pair codex` under **Pair manually**.
3. Choose **Allow draft access** to read settings and prompts, read and prepare drafts and show either window. This returns to the lookup when Settings has no unsaved edits. Runs, saved changes and Library access stay off. **Pair only** starts without grants.
4. Verify with `EZ_INTEGRATION=codex ez preflight`. Programs using the same private key under `~/.ez` share the grants. Protect that key.

Open **Agent access → Permissions** ([grant rules](../../../contracts/presentation.md#agent-permissions))
to change access. With one pairing and no invitation, Permissions opens automatically.
**Done** returns to the lookup if Settings has no unsaved edits.

- **Current draft → Read** unlocks **Prepare** and **Run** separately. Run can incur charges and saves to Library. **EZ windows → Show** is independent.
- **Settings → Create local / Edit local** affect EZ text Actions. **Shared Actions → Create / Edit** also affect Saul. **Library → Read** covers both apps on this Mac.
- Changing permissions invalidates previews and run handles. Stop active work in EZ. Quitting closes access and follows [attempt shutdown](architecture.md).

## Command discovery

| Goal | Command |
| --- | --- |
| Inspect schemas offline | `ez tools` or `ez help draft prepare`. The catalog adds CLI spelling (`command`) to each MCP schema. |
| Check the listener | `ez status`. A closed app and a disabled listener both return `app_not_running`. Check local socket access too. No command launches EZ. |
| Inspect a pairing | Set `EZ_INTEGRATION` to the pairing name. Use `ez capabilities` for operations or `ez preflight` for grants, permitted Action metadata and draft readiness. [Check both apps](../../../docs/setup.md#check-both-apps) |
| Use MCP | Register `ez mcp` over stdio with the same environment and key. Use `ez_preflight`, `ez_draft_read` or `ez_settings_preview`. Chrome and Node are unnecessary. |

## Draft state

With draft read access, `preflight` returns `lookupView` and an optional
`blocker` alongside the `draft` flags. It omits input values and
prompts. `draft read`, `draft prepare` and `actions preview` return those
fields with the actual draft. For a blocked draft, `draft read` also returns a human-readable `reason`.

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

Use `ez settings preview` or `ez library preview` before changing saved data.
Inspect the scope and changes. Apply the same edit with the returned review
token using `ez settings apply` or `ez library apply`. EZ
[creates and edits text Actions](../../../contracts/configuration.md#agent-action-creation)
with existing Model Presets. Use `createAction` with explicit scope and verify
the returned `actionId` with `settings read`. Preferences and credential controls stay in EZ.
Library listing supports query, ID, bookmark and Recently deleted filters.
Use returned cursors with the same filters. Reading returns the visible
lookup text. Bookmark, unbookmark, delete and restore are per record.
Preview and apply reject a bookmark change that would leave the entry unchanged.
Permanent deletion stays in the UI.

For diagnostics, pass the same `id` to `ez library traces` or the same
`runId` to `ez actions traces`. The MCP equivalents are `ez_library_traces`
and `ez_actions_traces`. Each uses the corresponding read or run permission
and returns up to ten [saved transitions](../../../contracts/history.md#call-traces)
for that visible attempt without the prompt or answer. A missing or expired
trace gives no evidence of whether a model ran.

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
