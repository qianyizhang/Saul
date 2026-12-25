# Working on Saul

Start with [architecture](docs/architecture.md), [product behavior](docs/product.md)
and [browser terminology](../../GLOSSARY.md#saul). The [root guide](../../AGENTS.md)
owns the workspace gates, design review, artifacts and ADRs.

- Extend the [operation registry](shared/protocol/protocol.mts) for tab and page
  tools. Preserve CLI and MCP callers unless the task changes their contract.
- Extend the [browser fixtures](tests/e2e/fixtures.ts) for changed journeys.
  Add regression coverage where the current checks would miss a failure.
- Retire obsolete callers and links together. Keep [benchmark evidence](docs/benchmarks/README.md)
  intact. Require a concrete consumer for new dependencies or compatibility code.

Use [testing](docs/testing.md#commands) to choose local checks and diagnose
failures. Read the [browser-testing skill](../../.agents/skills/saul-browser-testing/SKILL.md)
before running Chrome. Keep generic skills at user scope.
