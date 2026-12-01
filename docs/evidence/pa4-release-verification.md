# PA#4 release verification (task 10.4)

Tested revision `5edbbe11778e3e3812a861a170444a7fcf5a7021`, the merge of
PR #77 into `main` on 2026-12-01. The local test-compilation follow-up
described below was verified separately. [Merge commit](https://github.com/JakeConal/leetkob/commit/5edbbe11778e3e3812a861a170444a7fcf5a7021) ·
[PR #77](https://github.com/JakeConal/leetkob/pull/77) ·
[Issue #51](https://github.com/JakeConal/leetkob/issues/51)

## CI on the merge commit

The main Quality Gate run finished with **Failure**. Lint, Format,
Typecheck, Test, Build and Security passed. The PA#3 tag-only Sandbox
attacks job was skipped by its workflow condition. The Security job
covers the network-dependent vulnerability checks. [Merge CI run](https://github.com/JakeConal/leetkob/actions/runs/46627732552) ·
[Security job](https://github.com/JakeConal/leetkob/actions/runs/46627732552/job/142573792856)

`Real model assessment (trusted)` failed with exit 1 after 30m 35s.
The public job page did not give the scorer metrics. The successful
local checks below leave this release gate unresolved. This verification
did not trigger another real-model run. [Failed assessment](https://github.com/JakeConal/leetkob/actions/runs/46627732552/job/142573793329)

## Linux with network access cut after setup

The source came from the merge commit. Node.js 22.13.0 and Go 1.27.4
matched the CI versions. Preparation ran `npm ci --ignore-scripts --no-audit --no-fund` and
`go mod download`, and `go mod verify` succeeded. The checks ran on
Debian 12 in Docker. The test process shared only the loopback namespace of
a disposable PostgreSQL 18.7 container started with `--network none`.
The runner saw only `lo`. There was no Docker socket or provider
credential in this runner. The shell applied a 15-minute timeout to the
ordinary checks.

| Command                                                              | Result                                                                              |         Wall time |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------: |
| `npm run lint`                                                       | Passed, including Go vet                                                            |               78s |
| `npm run format:check`                                               | Passed, including Go format                                                         |               14s |
| `npm run typecheck`                                                  | Passed, including OpenAPI drift and Go build                                        |               31s |
| `npm test`                                                           | Passed. Verified 128 pinned files, 119 Node tests and Go race tests with PostgreSQL |              195s |
| `npm run build`                                                      | Passed, including API and Next.js production builds                                 |               15s |
| `python3 -m unittest discover -s deploy -p test_configure_nim.py -v` | 7 tests passed                                                                      |                1s |
| Focused fake-model guardrails and hard-rule precedence               | 7 tests passed                                                                      |                9s |
| **Total**                                                            | **Exit 0**                                                                          | **343s (5m 43s)** |

The first archive inherited Windows Git's CRLF conversion and Go format
reported the affected files. The completed run used a fresh archive with
`core.autocrlf=false`, preserving the committed LF bytes. The correction
was to the archive preparation.

A separate offline container ran the credential pattern scan on the exact
merge commit and its reachable history. It passed. The existing fake-model
mutation audit, also offline, passed all five baselines and observed the
five expected failures when each control was disabled in a disposable
copy. The audit detected hard-rule routing, schema, evidence, timeout and
budget changes. [Mutation audit procedure](pa4-guardrails/README.md)

## Checker image and native analyzer

Go on Linux drove the following tests against the exact merge revision.
The Docker socket was attached to the test driver only. The checker
process kept its read-only filesystem, dropped capabilities and isolated
network profile. Docker Engine 29.9.3 on WSL2 kernel
`6.18.58.1-microsoft-standard-WSL2` built the qualification image
`sha256:76ba3cac8024b099f78806aed300455227a8cbc4bfb7a960af13bb22b835e143`.

| Test                              | Observed result                                                                                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TestImageMatchesTeamCaseLabels`  | Passed. Model-off predictions matched the committed team labels.                                                                                                                                                          |
| `TestParserLauncherCanaries`      | Passed the launcher self-check, fail-closed check and synthetic canaries.                                                                                                                                                 |
| `TestMarkingImageProxyAndOffline` | Passed offline with no network, through the one-host test TLS proxy, and with direct access refused under `NO_PROXY`. All three modes produced two valid JSONL rows. The proxy saw one CONNECT and one synthetic request. |

The Debian 12 ordinary runner lacks Docker and libclang. The three
checker-image checks above ran separately with zero skips. A separate
offline Debian 13 runner using the image's clang 19.1.7 found that
`CompileAnalyzer`, the Go native-test helper, omitted the POSIX feature
flag used in the production Dockerfile. Its original compile failed on
`PATH_MAX` and `realpath`. The local follow-up matches the production
`-D_XOPEN_SOURCE=700` flag. The complete `internal/checker/hardrule` test
package, including all 14 native subtests, and `go vet` for that package
then passed with the stock compiler. The production Dockerfile and the
runtime parser isolation controls already used their existing settings.
[Checker README](../../apps/backend/checker/README.md) ·
[Checker Dockerfile](../../apps/backend/checker/Dockerfile)

The CI `Sandbox attacks` job is a PA#3 tag job. Its Docker-backed judge
tests are outside this checker qualification. The lecturer-host run and
the final `pa4` tag's CI are separate release evidence.

## Trusted assessment deadline follow-up

The trusted driver passes its configured `REAL_EVAL_RUN_TIMEOUT_SECONDS`
through as `RUN_TIMEOUT_SECONDS`. Merge `5edbbe1` capped every checker
run at 1740 seconds. A regression test reproduced the mismatch for the
recorded 3000-second CI window. The failed GitHub job took 30m 35s overall,
consistent with the checker reaching its cap after setup. The aggregate
scorer and candidate logs require sign-in, so the job's precise failure
causes remain unconfirmed. [Failed CI job](https://github.com/JakeConal/leetkob/actions/runs/46627732552/job/142573793329)

The fix honors the trusted broker's configured deadline and logs the
effective value. Direct and model-off marking still cap it at 1740
seconds. The workflow, scoring thresholds and broker controls are
unchanged. The deadline tests, Go checker and broker suites, vet and 12
Node workflow and reliability tests passed.

The checker and trusted broker Dockerfiles also passed a local smoke test
on separate internal Docker networks with a TLS fake provider. The same
candidate environment helper passed a 3000-second timeout, the checker
reported 3000 seconds, and the broker made one synthetic request. The
original scorer accepted two JSONL predictions on the synthetic fixture
with 1/1 caught, zero wrongful and zero unsure. The marking image also
passed the model-off, proxy and `NO_PROXY` checks. Model quality still
depends on a live assessment on the candidate revision.
