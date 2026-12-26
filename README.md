# Saul workspace

> [Overview deck](https://qianyizhang.github.io/Saul/) ([中文](https://qianyizhang.github.io/Saul/?lang=zh)) — a local personal context layer across Chrome and macOS.

| App                         | Goal                                                              | Runtime                           |
| --------------------------- | ----------------------------------------------------------------- | --------------------------------- |
| [Saul](apps/saul/README.md) | Explain selections, summarize pages and organize tabs             | Chrome extension and Node helpers |
| [EZ](apps/ez/README.md)     | Run definitions, spelling checks, quick answers and image actions | Native macOS app                  |

- Independent installation. Shared local history and presets. An independent signed helper owns managed credentials. Each app owns its drafts and active requests. [Data ownership](docs/architecture.md#data-ownership)

## Find the right guide

| Goal                                  | Owner                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Install, upgrade or recover an app    | [Setup](docs/setup.md)                                                                                       |
| Understand runtime and data ownership | [Architecture](docs/architecture.md)                                                                         |
| Check cross-app guarantees            | [Shared contracts](contracts/README.md)                                                                      |
| Use consistent terms and controls     | [Glossary](GLOSSARY.md), [design](DESIGN.md)                                                                 |
| Verify a change                       | [Saul testing](apps/saul/docs/testing.md), [EZ verification](apps/ez/docs/verification.md), [CI](docs/ci.md) |
| Review or retain evidence             | [Feature review](design/SKILL.md), [artifact policy](docs/artifacts.md)                                      |
| Use an agent                          | [Saul](apps/saul/docs/native-messaging.md#pair-an-integration), [EZ](apps/ez/docs/agent-access.md)           |

## Develop

| Goal                                                 | Root command                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Install JS dependencies with Node 24 and pinned pnpm | `pnpm install --frozen-lockfile`                                                           |
| Install Saul and EZ                                  | `make install` · [setup and app selection](docs/setup.md)                                  |
| Review fixture screenshots                           | `make ss` · [surfaces and comparison](docs/artifacts.md#screenshot-review)                 |
| Install Git hooks with uv                            | `bash scripts/install-hooks.sh`                                                            |
| Verify shared, Chrome and macOS code                 | `pnpm check`                                                                               |
| Check EZ UI without taking keyboard focus            | `make -C apps/ez test-ui` · [foreground coverage](apps/ez/Tests/README.md#native-sessions) |
| Build an app                                         | `pnpm build:saul` or `pnpm build:ez`                                                       |
| Regenerate shared design outputs on macOS            | `pnpm design:generate`                                                                     |

- `pnpm check` runs web and native checks in parallel. The native gate checks design once for both apps.
  For lower peak load, use `make check-web check-native` to run them in sequence.
- Gate membership and tool pins. [Workspace scripts](package.json), [hooks](.pre-commit-config.yaml), [EZ tool setup](apps/ez/README.md#development-setup-and-gates)
