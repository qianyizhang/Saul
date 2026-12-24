# Saul workspace

| App                         | Goal                                                              | Runtime                           |
| --------------------------- | ----------------------------------------------------------------- | --------------------------------- |
| [Saul](apps/saul/README.md) | Explain selections, summarize pages and organize tabs             | Chrome extension and Node helpers |
| [EZ](apps/ez/README.md)     | Run definitions, spelling checks, quick answers and image actions | Native macOS app                  |

- Independent installation. Shared local history and presets. An independent signed helper owns managed credentials. Each app owns its drafts and active requests. [Data ownership](docs/architecture.md#data-ownership)

## Find the right guide

| Goal                                  | Owner                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install, upgrade or recover an app    | [Setup](docs/setup.md)                                                                                                                                        |
| Understand runtime and data ownership | [Architecture](docs/architecture.md)                                                                                                                          |
| Check cross-app guarantees            | [Shared contracts](contracts/README.md)                                                                                                                       |
| Use consistent terms and controls     | [Glossary](GLOSSARY.md), [design](DESIGN.md)                                                                                                                  |
| Verify a change                       | [Saul testing](apps/saul/docs/testing.md), [EZ verification](apps/ez/docs/verification.md), [CI](docs/ci.md)                                                  |
| Review or retain evidence             | [Feature review](design/SKILL.md), [artifact policy](docs/artifacts.md)                                                                                       |
| Use an agent                          | [Saul](apps/saul/docs/native-messaging.md#pair-an-integration), [EZ](apps/ez/docs/agent-access.md), [scope and remaining work](docs/agent-native-campaign.md) |
| Explore prior art and research notes  | [Research](docs/research/README.md)                                                                                                                           |

## Develop

| Goal                                                 | Root command                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------- |
| Install JS dependencies with Node 24 and pinned pnpm | `pnpm install --frozen-lockfile`                                           |
| Install Saul and EZ                                  | `make install` · [setup and app selection](docs/setup.md)                  |
| Review fixture screenshots                           | `make ss` · [surfaces and comparison](docs/artifacts.md#screenshot-review) |
| Install Git hooks with uv                            | `bash scripts/install-hooks.sh`                                            |
| Verify shared, Chrome and macOS code                 | `pnpm check`                                                               |
| Build an app                                         | `pnpm build:saul` or `pnpm build:ez`                                       |
| Regenerate shared design outputs on macOS            | `pnpm design:generate`                                                     |

- Gate membership and tool pins. [Workspace scripts](package.json), [hooks](.pre-commit-config.yaml), [EZ tool setup](apps/ez/CONTRIBUTING.md#development-setup-and-gates)

## Optional size check

Run `make size-check` for tracked edits or `make size-check BASE=main` for branch changes. With uv and Python 3.12+, the [tool lock](tools/repo-kit/uv.lock) selects a local wheel of repo-kit 0.1.0 from `qianyizhang/repo-kit@54cb94f`. This advisory command is independent of the app builds and installation.
