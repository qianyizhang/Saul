# EZ development

## Scope and architecture

Before changing behavior read [EZ](README.md) and [runtime ownership](docs/architecture.md).
Keep the installed runtime native. Follow the [credential contract](../../contracts/credentials.md)
for authentication, catalogs and provider operations.

For feature UI, follow the [shared design review](../../design/SKILL.md#feature-ui-review)
and read [native adaptations](docs/design.md). Use native controls and
`AppStyle` roles from the [shared tokens](../../design/tokens.md).

## Working rules

- Require a real caller for abstractions. Keep fixtures small and synthetic.
  Exclude credentials, user history, browser profiles and protocol dumps.
- Keep proposals in [Candidates](README.md#candidates).
- Never silently switch the account, model, billing path, or requested service tier.

## Required checks

Run `make format`, then `make check` after Swift changes. Run `make app` for bundle,
resource, signing, or release changes. See [development setup](README.md#development-setup-and-gates)
for the native toolchain and [verification](docs/verification.md#repeatable-offline-gate)
for the SwiftPM workaround. Keep the outer sandbox active.

Changes to OAuth, models, or Responses must follow current official OpenAI docs
and preserve the [runtime](docs/architecture.md) and [credential](../../contracts/credentials.md) contracts. Test invalid
identity, missing permission, failed refresh, interrupted streams, and storage
failures when those paths change. A successful build or model list does not prove
live inference. Report live verification separately.

## macOS UI and browser verification

Start with [background UI checks](Tests/README.md#native-sessions) and
[fixture captures](../../docs/artifacts.md#screenshot-review). For checks that
need the foreground, follow [native UI journeys](docs/ui-qa.md) in the built app.
Keep bundles in `dist/` and captures
under [disposable outputs](../../docs/artifacts.md#layout-and-retention).
Read `macos-browser-testing.md` in `$CODEX_HOME/practices` (default `~/.codex/practices`)
before browser tests.

Normal user sign-in opens the system browser for the user to complete.

## Delivery

Do not publish, choose an open-source license, configure a remote, or claim
notarization without the user's direction and supporting evidence.

## Shared agent skills

Use the user-scope skills `gui-review` for
screenshot annotations and `ui-discussion` for maps and journeys. Report
offline, native and live checks separately using [verification](docs/verification.md).
