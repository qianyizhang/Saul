# GitHub checks

## Pull requests

Every PR runs Linux pre-commit checks. For a [docs-only change](../scripts/ci-scope.mts)
(including `site/`), CI runs the [format, link and site checks](../README.md#develop)
with root dependencies only. Other changes run `pnpm check:shared` and
`pnpm check:saul` plus the jobs below.

| Change                                          | Additional jobs                                                                     |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| Saul or JS workspace dependencies               | Chromium smoke                                                                      |
| EZ implementation, tooling or previews          | Native lint, state checks or a debug build, plus selected core and installer checks |
| Shared credentials                              | Chromium smoke and native credential checks, plus affected EZ checks                |
| Shared design, contracts, CI or uncertain scope | Chromium smoke and all fast native checks                                           |

- **Selection** — The [scope script](../scripts/ci-scope.mts) compares the PR merge tree against its base and defines the documentation-only paths. Changes to shared design and contract Markdown select both platforms. An unreadable diff also selects both platforms.
- **Verdict** — [PR workflow](../.github/workflows/pr.yml) reports selected checks and expected skips. Failure, cancellation or an unexpected skip fails the verdict.
- **Reproduce** — Use [Saul testing](../apps/saul/docs/testing.md#commands) for smoke tests and the [EZ Makefile](../apps/ez/Makefile) for native targets. PR jobs use offline fixtures without live provider credentials.
- **Timing** — Aim for a two-minute routine verdict. Measure queue wait and execution separately.

## Main and manual runs

- **Deliverables** — Development ZIPs from full [browser](../.github/workflows/ci.yml) and [native](../.github/workflows/native.yml) workflows. Use the ZIP from the tested revision.
- **Project page** — [Pages workflow](../.github/workflows/pages.yml) runs `pnpm build:site` and deploys `.output/site` to GitHub Pages on manual runs and matching pushes to `main` (site, token, generator, build script or workflow changes).
- **High-risk PRs** — Exercise the relevant full workflow before merging storage, credentials, signing or harness changes.
- **Distribution** — [EZ release requirements](../apps/ez/docs/releasing.md#distribution).
