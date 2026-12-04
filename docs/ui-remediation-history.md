# Saul and EZ UI remediation

Historical record of the December 2026 review. The original audit described
`d4455be149de`. A rendered review of `af09345` produced 22 follow-up findings.
The visual acceptance fixes landed in `c8fefa1`, and `5bd4e10` added the
case-based screenshot board.

| Historical record                                                                                                                      | Contents                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [Original audit](https://github.com/qianyizhang/Saul/blob/6086ed99b09077ea4c1b2aadb44f51bf89cd9c17/docs/issues.md)                     | Baseline findings, file references and proposed changes                                                         |
| [Accepted remediation scope](https://github.com/qianyizhang/Saul/blob/6086ed99b09077ea4c1b2aadb44f51bf89cd9c17/docs/ui-remediation.md) | Reader, Settings, History, browser styling and native organization decisions, plus the numbered visual findings |
| [Coverage ledger](https://github.com/qianyizhang/Saul/blob/6086ed99b09077ea4c1b2aadb44f51bf89cd9c17/docs/ui-remediation-coverage.md)   | Dispositions, test links and native chooser investigation                                                       |

The native chooser investigation reproduced a presentation failure by delaying
host layout. The repaired harness waited for visible, laid-out controls before
clicking and checked focus on open, dismissal and reopening. The original
intermittent trigger remained unverified. The historical screenshots and logs
were local review outputs.

Current behavior lives in [Presentation](../contracts/presentation.md),
[Saul product](../apps/saul/docs/product.md) and [EZ surfaces](../apps/ez/docs/surfaces.md).
The [UI Review workflow](artifacts.md#screenshot-review) describes how to capture
and compare a new baseline.
