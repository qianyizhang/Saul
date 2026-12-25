# EZ

| Goal                                                          | Outcome                                                                       |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [Look up or write](docs/surfaces.md#shared-workspace)         | Definitions, spelling checks and answers from the main window or Quick Lookup |
| [Use selected text](docs/surfaces.md#look-up-selected-text)   | Open a draft from another macOS app                                           |
| [Draw or search](docs/surfaces.md#image-and-search-actions)   | Image or web search with an explicitly selected API preset                    |
| [Configure a model](docs/surfaces.md#connections-and-actions) | Bind an action to a saved plan or API preset                                  |

## Run

- **Install and recover** — [Setup](../../docs/setup.md) and [local signing](docs/releasing.md#local-signing-and-installation).
- **Run a lookup** — `⌘ Return`. [Selectors and shortcuts](docs/surfaces.md#selectors-and-shortcuts)
- **Distribution** — Local personal project. Public release requires a license and [distribution checks](docs/releasing.md#distribution).

## Local data

- **History** — Shared SQLite with Saul. EZ stores it as plaintext. [Native persistence](docs/architecture.md#persistence-contract)
- **Credentials** — Shared signed owner with Keychain storage. [Keychain access](docs/keychain.md)
- **Data boundaries** — [Shared ownership](../../docs/architecture.md#data-ownership).

Provider actions send the compiled prompt to the preset’s endpoint even with
`store: false`. EZ does not request ChatGPT conversation access or offer
model-controlled local tools. For suspected token exposure, see
[shared sign-out](docs/keychain.md#history-and-sign-out).

Use synthetic text in reports and logs. Omit credentials, authorization URLs,
local history, private prompts and request bodies. Keep error codes and OpenAI
request IDs. Establish a private reporting channel before
[external distribution](docs/releasing.md#distribution).

## Development

| Goal                                       | Owner                                                          |
| ------------------------------------------ | -------------------------------------------------------------- |
| Build and check native code | [Development setup](#development-setup-and-gates), [Makefile](Makefile) |
| Verify offline, installed or live behavior | [Tests](Tests/README.md), [verification](docs/verification.md) |
| Review native UI                           | [Native design and previews](docs/design.md)                   |
| Understand request and storage boundaries  | [Architecture](docs/architecture.md)                           |

## Development setup and gates

Run these commands from `apps/ez`. Core checks need Swift 6.3 and Apple
Command Line Tools. The app and previews need Xcode with SwiftUI compiler plug-ins.

- Use `make test-core` for core behavior. Run `make tools` for initial setup
  and after `make clean`. After Swift changes run `make format` and `make check`.
- From the repository root, install uv and run `bash scripts/install-hooks.sh`.
  Use `bash scripts/pre-commit.sh run --all-files` for the worktree and add
  `--hook-stage pre-push` for the native push gate. Commit hooks inspect staged files.
- Check [tool versions and release hashes](scripts/bootstrap-tools.sh),
  [hook pins](../../scripts/pre-commit.sh) and [CI toolchains](../../.github/workflows/native.yml)
  when changing dependencies. Review licenses and shipped code. Keep hooks outside EZ.app.
- Follow [EZ working rules](AGENTS.md) and [release checks](docs/releasing.md).
  Use synthetic fixtures and verify packaging, focus, cancellation, consent
  and recovery where affected.

## Candidates

Possible work includes Spotlight entry, language preferences, field validation,
multi-select deletion, configurable retention, indexing, Action chaining,
follow-up context selection and signed distribution with updates. These are
uncommitted. [Agent delegation](../../docs/architecture.md#optional-shared-capabilities)
remains deferred.
