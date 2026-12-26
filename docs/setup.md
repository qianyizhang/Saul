# Selective setup

Run commands from the repository root. For an existing copy, [update in place](#existing-installations-and-repository-migration).

## First installation

For both apps, install [Saul](#saul-for-chrome) before [EZ](#ez-for-macos) so
the signed owner can find Chrome’s extension ID. Plain `make install` still
requires [signing setup](../apps/ez/docs/releasing.md#local-signing-and-installation)
and leaves steps 2–4 below to you.

### Saul for Chrome

1. Use Node 24 and [pinned pnpm](../package.json). Run `make install APP=saul`.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the printed directory (default `~/.saul/extension`). Copy the 32-letter ID.
3. Install the `chatgpt` storage helper for History, settings and presets. Every provider needs it, including [browser API profiles](../apps/saul/docs/product.md#browser-api-profiles). Substitute the actual ID and include optional helpers as needed, for example `--components chatgpt,tabs`.

   ```sh
   node scripts/setup.mts --components chatgpt --extension-id YOUR_ID
   ```

4. [Verify the extension and helper](#verify-and-remove), then open **History**. It should load without a storage error, even when empty.

| Optional capability                                                                                                                                                                      | What to install                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ChatGPT plan                                                                                                                                                                             | [Signed macOS credential owner](#shared-saul-credentials-on-macos)          |
| [Paired agents](../apps/saul/docs/native-messaging.md#pair-an-integration), [profile-wide tools](../apps/saul/docs/native-messaging.md#connect-and-verify) or native Chrome window names | `tabs`. Add `--codex` only for a new profile-wide `saul-tabs` registration. |
| [Custom Calls](../apps/saul/docs/custom-actions.md)                                                                                                                                      | `actions` and a saved Model Preset                                          |

### EZ for macOS

1. On macOS 14+ with the [Swift toolchain](../apps/ez/README.md#development-setup-and-gates), [pin an Apple Development identity](../apps/ez/docs/releasing.md#local-signing-and-installation).
2. Quit EZ. Run `make install APP=ez` to install EZ and the signed owner without Node.
3. Run `codesign --verify --strict "$HOME/Applications/EZ.app"` and open that copy. Confirm the main window opens. [Verify installed files](#verify-and-remove) and [check agent access](#ez-agent-access-and-skill) separately.

### Shared Saul credentials on macOS

The [signed owner](../contracts/credentials.md#retirement-and-removal) works with either app.
[EZ installation](#ez-for-macos) registers it for Chrome when `SAUL_EXTENSION_ID`
or the existing `com.saul.chatgpt` manifest supplies the ID. The setup flag
`--extension-id` configures Node helpers only. If the owner lacks the ID
(for example, EZ was installed first), or you only use Saul,
[set up signing](../apps/ez/docs/releasing.md#local-signing-and-installation)
and install the owner with the actual ID.

```sh
SAUL_EXTENSION_ID=YOUR_ID make -C apps/ez credentials-install
```

Reload Saul and follow [plan setup](../apps/saul/docs/chatgpt-plan.md#setup).
Shared registrations and pauses persist. For standalone-only registrations,
sign in again and choose the account explicitly. Legacy files stay untouched.

### Preview or prepare

Run `node scripts/setup.mts` for the interactive selector or add `--help`.
Use `--dry-run` (`DRY_RUN=1` with Make) to print the plan without checks or writes.
`--prepare` builds without installing. `--skip-build` reuses prepared browser artifacts.

## Existing installations and repository migration

Stop shared runs, finish pending setup and check [compatibility](#supported-installations)
before writing. Quit EZ. Update both installed apps, the signed owner and
the storage helper together for [shared connection guarantees](../contracts/credentials.md#shared-connection-setup-and-execution).
Older writers can ignore reservations or delete a referenced Model Preset.
Choose a replacement explicitly in Actions if a target is unavailable.

For both apps, use the actual load directory and ID. Add `,tabs` for
[agent access](../apps/saul/docs/native-messaging.md#pair-an-integration)
and `,actions` for custom Calls. Supply the same ID to both installers.

```sh
SAUL_EXTENSION_ID=YOUR_ID node scripts/setup.mts --components extension,chatgpt,ez \
  --extension-id YOUR_ID --extension-dir "$HOME/.saul/extension" --update-extension
```

For Saul alone, omit `,ez` and update the [signed owner](#shared-saul-credentials-on-macos)
if used. The shortcut for just the extension and storage helper is
`make install APP=saul EXTENSION_ID=YOUR_ID UPDATE=1 EXTENSION_DIR="$HOME/.saul/extension"`.
For EZ alone, run `make install APP=ez`.

Reload Saul, refresh affected pages, restart connected MCP clients and reopen EZ.
If setup fails partway, [verify](#verify-and-remove) completed components before retrying.

Offline checks pin repo-owned [EZ bundle](../apps/ez/scripts/check-install.sh),
[credential bundle and host](../apps/ez/scripts/check-credential-install.sh),
and [Keychain record identities](../native/credentials/Tests/CredentialChecks/main.swift).
Chrome registration uses the extension ID supplied for the installation.

| Invariant                  | Outcome                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Extension load path and ID | Keep the loaded path. Explicit updates require the real directory and the same manifest key. Removing and re-adding can change identity.                                               |
| Helper entry paths         | Complete generations live under `~/.saul/generations/`. `bridge` selects one generation. `bin` points into it. Chrome host paths, `bin/saul` and `bridge/mcp.mjs` stay stable.         |
| Running work               | Each launch resolves one generation. Existing processes keep their modules and board assets. Activation neither stops work nor resends requests.                                       |
| Installed components       | Updating one payload copies the other installed payloads and Node/proxy configuration. Preserve actual extension IDs, allowed origins and each pinned Node executable until reinstall. |
| Local state                | Keep socket state, signed Keychain credentials and legacy `~/.saul/chatgpt` files outside generations.                                                                                 |
| EZ                         | Keep bundle ID, URL scheme and `~/Applications/EZ.app` stable. The ignored signing pin stays under [local signing](../apps/ez/docs/releasing.md#local-signing-and-installation).       |
| Codex                      | Existing `saul-tabs` registration blocks replacement. Omit `--codex` to preserve it. [Read-only connection check](../apps/saul/docs/native-messaging.md#connect-and-verify)            |

If Saul reports an outdated storage helper, repeat the [history and settings
helper setup](#saul-for-chrome) with the existing extension ID. Older browser
builds may show **Invalid ChatGPT request.** when a retired helper rejects a
local storage operation such as saving an annotation. After updating the
helper, reload Saul in `chrome://extensions` and refresh the affected page.

### Supported installations

Use a fresh installation or an existing managed generation. The installer
rejects a flat `bridge/` and preserves its files. For a pre-generation
installation, finish migration with the earlier installer and its instructions
at `c8f3c24:docs/setup.md` before updating. Resolve any interrupted legacy
migration with that version first. Use `--components chatgpt` for the storage helper.

Check the [settings cutoff](../contracts/configuration.md#connection-data-upgrades)
and [History schema](#shared-history-upgrade). Keep a private backup before
converting older data with a previous build.

### Failed preparation and explicit recovery

An interrupted Saul extension update keeps its staging directory next to the
load path as `<extension-dir>.setup`. If the load path is missing and
`previous/` exists there, restore that directory to the load path before
retrying. Inspect the contents and confirm setup has stopped before removing
the staging directory.

| Condition                          | Outcome                                                                                                                                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing, invalid or failed payload | Prior generation stays selected. Changed registrations are restored.                                                                                                                         |
| Concurrent installer               | Second installer refuses to run.                                                                                                                                                             |
| Interrupted transaction            | Rerun to recover the journal before new work. Uncertain or externally changed state stays in place for inspection. A committed generation is verified and kept.                              |
| Rollback requested                 | Use the printed prior generation ID with the command below. Verification covers the complete payload and registrations, including allowed origins. Reconnect to use the restored generation. |

```sh
pnpm --dir apps/saul native:install --install-dir "$HOME/.saul" --restore-generation GENERATION_ID
```

- **Retention** — Old generations and legacy backups stay available. Unselected staging directories are inactive. Startup failure has no automatic fallback.

### Shared history upgrade

- **Compatibility** — Upgrade both apps and Saul’s history helper together before reopening a changed schema.
- **Schema v5** — Both writers initialize empty databases and reopen v5. Earlier databases require conversion with the previous release or source revision `c8f3c24`. [History cutoff](../contracts/history.md#personal-data-cutover)

## Verify and remove

Build from current inputs first. `--verify` checks missing, changed and extra
files and verifies EZ’s signature. For a different load path, pass
`--extension-dir`. Read-only checks accept direct WXT output. Helper checks
compare inventory, hashes and registrations against a current `build:native` receipt.

```sh
node scripts/setup.mts --components extension --verify
node scripts/setup.mts --components chatgpt --extension-id YOUR_ID --verify
node scripts/setup.mts --components ez --verify
```

Include `tabs` or `actions` in the helper check only if installed. These checks
compare files on disk. They cannot identify running versions or confirm the
separate credential owner registration.

- **Connection** — Verify [paired access](../apps/saul/docs/native-messaging.md#pair-an-integration), [Local tool access](../apps/saul/docs/native-messaging.md#connect-and-verify) or [plan access](../apps/saul/docs/chatgpt-plan.md#setup) without inference.
- **Live request** — [Saul summary](../apps/saul/docs/testing.md#explicit-live-summary-check) and [EZ live acceptance](../apps/ez/docs/verification.md#native-and-live-acceptance) can consume plan allowance or incur charges.
- **Removal** — Removing an app or profile leaves shared history and credentials. Delete history or sign out explicitly. To unregister storage, disconnect the extension and remove only `com.saul.chatgpt.json` from the printed host directory. Preserve legacy credentials and [managed generations](../apps/saul/docs/native-messaging.md#access-and-troubleshooting).

### Version and build identity

Use numeric MAJOR.MINOR.PATCH in [Saul](../apps/saul/package.json) and
[EZ](../apps/ez/Resources/Info.plist), with a separate numeric `CFBundleVersion`
for EZ. Bump each affected app independently of protocols and schemas. Use
patch for fixes, minor for compatible features and major for breaking changes.
[Build identity](../DESIGN.md#settings) includes dirty and untracked files in
[Saul](../apps/saul/build-inputs.json) and [EZ](../apps/ez/build-inputs.json)
input lists. Extend them for new inputs.

## EZ agent access and skill

EZ installation includes the signed `Contents/MacOS/ez-cli` executable and
creates `~/.local/bin/ez`. Add that directory to PATH if needed. Set
`EZ_BIN_DIR` to use another directory. A conflicting command blocks replacement.
Check `ez tools` offline, then [pair and verify access](../apps/ez/docs/agent-access.md).

### Check both apps

Set `SAUL_INTEGRATION` and `EZ_INTEGRATION` to the respective pairing names.
`~/.saul/bin/saul preflight --both` calls `~/.local/bin/ez preflight`. Add
`--session ID` to select a Chrome profile. For custom EZ paths or MCP, run
[Saul](../apps/saul/docs/native-messaging.md#inspect-settings) and
[EZ](../apps/ez/docs/agent-access.md#command-discovery) preflight separately.

Each result reports grants or an error code. Settings Read exposes text Action
bindings. Draft Read adds [EZ draft flags, view and blocker](../apps/ez/docs/agent-access.md#draft-state).
Preflight excludes prompts, draft contents and article text and makes no provider request.

`sharedActionIds` requires matching shared Action IDs and the same available
preset ID in both inventories. An empty list means no match. An absent list
means an inventory was unavailable. Verify the actual model at run preview.

For production acceptance, exercise a real pairing with denied access, explicit
grants and revocation. Check article reading and the same shared text Action
on the same input in both apps. Use reversible edits, verify the saved result
and restore the original choices. Record installed and live outcomes separately.

### Install the skill

The optional [saul-ez skill](../.agents/skills/saul-ez/SKILL.md) needs Node 24 for setup only. Rerun the first command to update. Use the last command only for removal.

```sh
node scripts/setup.mts --components skill
node scripts/setup.mts --components skill --verify
node scripts/setup.mts --components skill --remove-skill
```

The installer follows the user skills root at `~/.agents/skills` and manages
only a real `saul-ez` directory with its own checksum. It refuses to replace
a symlink, an unrecognized copy, modified content or additional files. Removing
the skill leaves both apps, pairings and other skills alone. Restart the agent
client to refresh discovery. No skill install grants app access.
