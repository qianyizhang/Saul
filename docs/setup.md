# Selective setup

For shared Actions update EZ, the Saul extension and its storage helper together. Reload the extension and reopen EZ. An older writer can delete a referenced Model Preset. If a target is unavailable, choose a replacement explicitly in Actions.

- **Both apps** — `make install` copies the unpacked Saul extension to its load path and installs EZ. Select one with `make install APP=saul` or `make install APP=ez`. Use `DRY_RUN=1` to print the plan.
- **Saul storage helper** — After loading the extension in Chrome, use the actual extension ID. `make install APP=saul EXTENSION_ID=YOUR_ID UPDATE=1 EXTENSION_DIR="$HOME/.saul/extension"` updates that extension and installs its required helper. Use your actual loaded directory if it differs. `APP=all` also installs EZ.
- **Existing copies** — Quit EZ before installing it. For Saul, pass `UPDATE=1` with the existing `EXTENSION_DIR` and reload Saul in Chrome after installation. See the [identity and recovery rules](#existing-installations-and-repository-migration).
- **Coordinator** — Run `node scripts/setup.mts --help` from the repository root. No arguments opens the interactive selector in a terminal.
- **Preview or prepare** — `--dry-run` shows the plan. `--prepare` builds without installing. `--skip-build` uses prepared browser artifacts.
- **Partial failure** — Completed components may remain installed. Check them with `--verify` before retrying.

| Component   | Outcome                                                                               | Requires                                                                                               |
| ----------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `extension` | Saul Chrome UI                                                                        | Chrome, Node 24 and pinned pnpm to build, `chatgpt` helper to use shared storage                       |
| `chatgpt`   | History, configuration and presets for all browser providers                          | Actual extension ID, Node 24 and native host registration                                              |
| `tabs`      | Paired article access, Local tool access and native Chrome window names               | Actual extension ID and Node 24. Codex only for MCP registration                                       |
| `actions`   | Optional [custom Calls](../apps/saul/docs/custom-actions.md)                          | Actual extension ID, Node 24 and a saved model preset                                                  |
| `skill`     | Install or update the independent [saul-ez skill](../.agents/skills/saul-ez/SKILL.md) | Node 24 for setup only                                                                                 |
| `ez`        | Native EZ and its signed credential owner                                             | macOS 14+, Swift 6.3+ and [Apple signing](../apps/ez/docs/releasing.md#local-signing-and-installation) |

- **ChatGPT plan** — [Signed macOS owner](#shared-saul-credentials-on-macos) in addition to the storage helper.
- **API routes** — Browser-owned connections keep local keys. Compatible endpoints work without ChatGPT sign-in. See [provider choices](../apps/saul/docs/product.md#settings-and-models).
- **Native-only setup** — EZ builds and installs through Make and Apple tools without Node. [Toolchain](../apps/ez/CONTRIBUTING.md#development-setup-and-gates)

## EZ agent access and skill

EZ installation includes the signed `Contents/MacOS/ez-cli` executable and
creates `~/.local/bin/ez`. Add that directory to PATH if needed. Set
`EZ_BIN_DIR` to use another directory. A conflicting command blocks replacement.
Verify with `ez tools` offline and `ez status` after [pairing](../apps/ez/docs/agent-access.md).
An agent can run `ez pair codex --request` to prepare the connection for you.
Choose **Connect…** in EZ Preferences, match the code and choose **Allow draft access**.
This leaves model runs and saved edits off.

### Check both apps

Set `SAUL_INTEGRATION` and `EZ_INTEGRATION` to their respective pairing names.
Run `~/.saul/bin/saul preflight --both`. Use `--session ID` for a specific
Chrome profile. Each app reports grants or an error code independently.
With Settings Read, inspect text Actions and preset bindings. With draft Read,
EZ reports readiness, occupancy, submission, activity and open Settings.
No prompts, draft contents, article text or provider requests are involved.

`sharedActionIds` lists shared text Actions with matching IDs and available
preset bindings in both inventories. An empty list means no match. An absent
list means an inventory was unavailable. Verify the actual model at run preview.
Only the Saul CLI uses the combined option, calling the installed
`~/.local/bin/ez preflight`. For custom installations or MCP, use each app's
`preflight` independently. [Permission presets](../contracts/presentation.md#agent-permissions)

For production acceptance, exercise a real pairing with denied access, explicit
grants and revocation. Check article reading and the same shared text Action
on the same input in both apps. Use reversible edits, verify the saved result
and restore the original choices. Record installed and live outcomes separately.

### Install the skill

The optional skill installs independently. Rerun the first command to update.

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

## First installation

Run these commands from the repository root.

### Saul for Chrome

1. **Build and copy the extension.** Run `node scripts/setup.mts --components extension`.
2. **Load it in Chrome.** Open `chrome://extensions`, enable **Developer mode**, then use **Load unpacked** with the directory printed by setup. Copy Saul’s extension ID from Chrome.
3. **Install the required history and settings helper.** Run `node scripts/setup.mts --components chatgpt --extension-id YOUR_ID` with that ID, even if you use an API key instead of a ChatGPT plan.
4. **Check the install.** Run the extension and `chatgpt` checks under [Verify and remove](#verify-and-remove). Open Saul’s **History** in Chrome and confirm that it loads without a storage error. An empty history is valid on first install.

Include `tabs` in step 3 for either access mode. For agent-initiated pairing,
update the extension, tabs and storage helpers together. Ask the agent to
run `saul pair codex --request`, then match the code in **Preferences →
Agent access** and select **Pair for sharing**. For [saved context](../apps/saul/docs/native-messaging.md#read-saved-context), update `extension,tabs,chatgpt` together. For articles, [pair an integration and register its dedicated MCP server](../apps/saul/docs/native-messaging.md#pair-an-integration). Use `--codex` only to create a new `saul-tabs` registration for the [profile-wide Tab board](../apps/saul/docs/native-messaging.md#connect-and-verify). To use a ChatGPT plan, follow [plan setup](../apps/saul/docs/chatgpt-plan.md#setup).

### EZ for macOS

1. **Set up signing.** Follow [local signing](../apps/ez/docs/releasing.md#local-signing-and-installation) to pin your Apple Development identity.
2. **Install EZ.** Quit any running copy. Run `make -C apps/ez install` to install EZ and its signed credential owner without Node. If you already use Node, `node scripts/setup.mts --components ez` runs the same install.
3. **Check the install.** Verify the installed signature with `codesign --verify --strict "$HOME/Applications/EZ.app"`, then open that copy and confirm the main window opens. For an exact payload comparison, see [Verify and remove](#verify-and-remove). Check account access and live inference separately in [EZ verification](../apps/ez/docs/verification.md#native-and-live-acceptance).

## Existing installations and repository migration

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

Before updating both apps and their helpers, finish pending setup and check
the [settings cutoff](../contracts/configuration.md#connection-data-upgrades).
The current build cannot convert older data. Keep a private backup before
using a previous build for conversion.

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

| Goal                            | Outcome                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Publish a delivered app version | Saul uses [package.json](../apps/saul/package.json). EZ uses [Info.plist](../apps/ez/Resources/Info.plist), with separate numeric `CFBundleVersion`. Use numeric MAJOR.MINOR.PATCH. Bump patch for fixes, minor for compatible features and major for breaking changes. Bump each affected app independently of protocol and schema versions. |
| Identify an exact build         | App-owned input lists include dirty and untracked source. Extend them for new inputs. [Saul inputs](../apps/saul/build-inputs.json), [EZ inputs](../apps/ez/build-inputs.json), [Version · Build display](../DESIGN.md#settings)                                                                                                              |
| Verify extension or EZ payload  | Build from current inputs first. `--verify` checks missing, changed and extra files and checks EZ’s signature separately. Pass `--extension-dir` for an established different load path. Read-only checks accept Saul’s direct WXT output.                                                                                                    |
| Verify installed helpers        | `--verify` compares the generation inventory, hashes and registrations against a current `build:native` receipt. Flat installations are unsupported.                                                                                                                                                                                          |
| Remove an app or profile        | Shared history and credentials remain. Use explicit history deletion or account sign-out.                                                                                                                                                                                                                                                     |
| Unregister the history helper   | Disconnect the extension. Remove only `com.saul.chatgpt.json` from the printed native-host directory. Preserve legacy credential files and [managed generations](../apps/saul/docs/native-messaging.md#access-and-troubleshooting).                                                                                                           |

```sh
node scripts/setup.mts --components extension --verify
node scripts/setup.mts --components chatgpt --extension-id YOUR_ID --verify
node scripts/setup.mts --components ez --verify
```

- **Built** — A current prepared artifact exists. This does not check the copy on disk at the install path.
- **Installed** — The commands above compare the installed payload with the current prepared build. Include `tabs` or `actions` in the helper check only if you installed them. The checks do not inspect running app versions.
- **Connected** — Check the path you intend to use: [paired access](../apps/saul/docs/native-messaging.md#pair-an-integration), [Local tool access](../apps/saul/docs/native-messaging.md#connect-and-verify) or [plan account and model access](../apps/saul/docs/chatgpt-plan.md#setup). These checks do not run inference.
- **Live request completed** — For Saul, use the [live summary check](../apps/saul/docs/testing.md#explicit-live-summary-check). For EZ, use [native and live acceptance](../apps/ez/docs/verification.md#native-and-live-acceptance). These checks use a live provider and can consume plan allowance or incur API charges.

## Shared Saul credentials on macOS

- **Installation and update order** — Stop active shared runs and finish or review pending setup. Follow the [coordinated upgrade requirements](../contracts/credentials.md#shared-connection-setup-and-execution) and [Apple signing setup](../apps/ez/docs/releasing.md#local-signing-and-installation). Reload the extension and relaunch EZ.
- **Binding** — Chrome uses **Settings → Connections → Connect to Saul** with its existing extension ID. EZ uses the same owner. Either UI can run alone.
- **Migration** — Shared registrations and pauses stay available. Old credential records remain untouched. For a standalone-only registration, sign in through Connections and choose the account explicitly.
- **Ownership** — [Credential compatibility and retry](../contracts/credentials.md#retirement-and-removal).
