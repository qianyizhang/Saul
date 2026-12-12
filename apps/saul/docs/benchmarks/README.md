# Benchmark evidence

These files are retained measurement evidence, not product guarantees.

| File                                   | Scope                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `reading-scale.json`                   | 2026-09-20 SQLite-WASM/OPFS baseline for history, search, export and query plans at 50k/100k runs |
| `reading-rendering.json`               | Anchor restoration and unchanged-status refresh for 100/1,000 passages                            |
| `rendering-capabilities.json`          | CSS Custom Highlights, underline style, and hit-testing support                                   |
| [ci-speed-trial.md](ci-speed-trial.md) | One-worker versus two-worker local browser-suite trial and export fixture timings                 |

Generate reading/rendering candidate measurements with `pnpm benchmark` from `apps/saul`.
The [current scale case](../../tests/e2e/measurements.benchmark.ts) uses an isolated
native SQLite fixture. History and search measure cursor reads. `historyOffsetSql` measures the storage query at offset 9,000 directly and excludes protocol overhead. Keep it separate from the historical `historyOffset` measurement.
The CI-speed trial has its own reproduction commands. The reading/rendering command expands to:

```sh
pnpm build
pnpm exec playwright test --config tests/e2e/playwright.benchmark.config.ts
```

## Interpretation of reading/rendering evidence

- Runs use synthetic fixtures. Each result applies to its recorded local browser and storage runtime.
- Timings are warm local samples, not cold-start, end-to-end, supported-size, or latency commitments.
- `reading-scale.json` compares selected query indexes against a reduced query shape; it is not an old-release benchmark.
- Rendering measurements exclude React, messaging, cold layout, and paint time.
- Capability evidence applies only to the recorded browser build.
- `rendering-capabilities.json` predates timestamp capture; its browser build and Git history are its retained provenance.

The reading/rendering Playwright cases write candidate JSON files into each case directory under
root `.artifacts/saul/benchmark/<run>/results/` (`latest` by default, or the value
of `SAUL_TEST_RUN`). They do not overwrite these tracked records. After reviewing
the measurements and recording their source revision, command and conditions,
copy the accepted JSON files here and review the diff before committing. Preserve
any historical comparison needed for the decision. Promote accepted evidence
before [cleaning disposable artifacts](../../../../docs/artifacts.md).
