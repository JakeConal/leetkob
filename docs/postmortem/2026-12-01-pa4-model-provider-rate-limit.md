# PA#4 trusted-evaluation CI failed during provider throttling

## Summary

On December 1, 2026, the PA#4 trusted model assessment on `main` failed twice after NVIDIA NIM returned 79 and 90 HTTP 429 responses. The team added broker-wide pacing and a shared cooldown after a 429. The same evaluation passed on both subsequent attempts with 37 of 37 expected violations caught. [Incident notes][incident-notes] · [Recovery results][recovery-results]

## Impact

The failure affected the maintainers responsible for one PA#4 CI gate. Two attempts scored 102 evaluation pairs each. The scorer caught 33 of 37 expected violations on the first attempt (89.19%) and 31 of 37 on the second (83.78%), below the 90% recall threshold. Both attempts reported zero wrongful deductions. The gate stayed red for 57m 38s from the first failed step to the first passing step. The job scored evaluation fixtures in CI and wrote no student marks, so no student received an incorrect grade from this incident. [First attempt][failed-1] · [Second attempt][failed-2] · [Score record][incident-notes] · [Scorer thresholds][scorer] · [First passing attempt][passed-1]

## Timeline

All times are on December 1, 2026, in UTC. The Actions API records step times to the second. The commit time comes from Git.

- **00:32:47 UTC** — The trusted broker, candidate prediction and scoring step began on `e749e00`. This is the earliest timestamp for the affected evaluation. [Failed assessment step metadata][failed-jobs]
- **00:41:52 UTC** — The step failed. The incident record reports 79 provider HTTP 429 responses and 89.19% recall for this attempt. [First failed step][failed-1] · [Step metadata][failed-jobs] · [Incident notes][incident-notes]
- **00:53:16 UTC** — A rerun on the same revision also failed. The incident record reports 90 provider HTTP 429 responses and 83.78% recall. [Second failed step][failed-2] · [Step metadata][failed-jobs] · [Incident notes][incident-notes]
- **01:19:12 UTC** — Git recorded `3687963`, the broker pacing and cooldown change. [Fix commit][fix]
- **01:23:47 UTC** — GitHub recorded PR #70 merging to `main` as `c8749a3`. [PR merge metadata][merge-metadata]
- **01:39:30 UTC** — The first assessment on `c8749a3` passed. The recorded result was 37 of 37 violations caught, zero unsure, zero wrongful deductions and 14 HTTP 429 responses. The gate recovered at this point. [First successful step][passed-1] · [Step metadata][passed-jobs] · [Recovery results][recovery-results]
- **02:04:00 UTC** — A rerun on `c8749a3` confirmed recovery with the same scorer result and 19 HTTP 429 responses. [Second successful step][passed-2] · [Step metadata][passed-jobs] · [Recovery results][recovery-results]

## Detection

GitHub Actions reported the first scorer failure 9m 05s after the assessment step began. Maintainers diagnosed throttling from the broker's HTTP status counts in the job logs. The surviving record gives no timestamp for the first 429 or the first human acknowledgment. Public Actions metadata verifies the step timings and outcomes. The aggregate counts come from the team's incident notes committed that day. [Step metadata][failed-jobs] · [Incident notes][incident-notes] · [Same-day evidence commit][same-day]

The PA#5 judge-latency SLO measures how quickly accepted student submissions reach a judge result. The CI job runs the checker against evaluation fixtures, outside that submission path. The judge-latency alert would therefore miss a recurrence confined to CI. [CI recovery job][passed-1]

## Root cause

The broker bounded retries and kept a ledger for every physical dispatch, including retries. It sent requests as soon as they were ready, with no minimum spacing across requests. A 429 triggered backoff inside that request's retry loop. The next request could still dispatch immediately when the previous request finished or exhausted its retries. Rejected attempts consumed call allowance while returning no model verdict. After exhausting its retries on a 429, the broker returned a provider failure. The checker recorded `unsure` on that path, so the scorer could no longer count a violation as caught for that pair. The retained aggregates show the high 429 counts and failing recall. They give neither a per-pair cause nor the total traffic the provider counted toward its quota. [Original dispatch path][original-dispatch] · [Original retry and failure path][original-retry] · [Checker error handling][checker] · [Incident notes][incident-notes]

## Fix

Commit `3687963` uses one pacer per broker to serialize physical dispatches. The default wait is five seconds between calls, with a shared 30-second cooldown after a 429. The cooldown survives a canceled caller or exhausted retries. The broker reserves each call and spend hold after the pacing wait, so an expired waiter consumes neither allowance. [PR #70][pr] · [Pacer implementation][pacer] · [Dispatch and cooldown implementation][fixed-dispatch] · [Default settings][defaults]

Tests with a fake provider asserted spacing across concurrent callers, cooldown after cancellation and no dispatch or reservation for an expired waiter. Both real assessments on the merged commit exited successfully with 100% recall, 0 of 102 unsure and zero wrongful deductions. The provider still returned 14 and 19 HTTP 429 responses. The comparison verifies recovery on the PA#4 evaluation set. [Regression tests][tests] · [First successful job][passed-1] · [Second successful job][passed-2] · [Recovery results][recovery-results]

## Follow-up

| Action                                                                                                                                                                                                                                                                                                                                                                                                                       | Owner        | Status                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Detect a regression before dispatching to the live provider. Assert request spacing across simultaneous candidates and verify that a 429 delays the next caller even if the first caller cancels.                                                                                                                                                                                                                            | `@JakeConal` | Done in [PR #70][pr]. [Fake-provider assertions][tests]                                                                 |
| Keep broker diagnostics and the aggregate scorer summary on failed and successful assessments for 14 days.                                                                                                                                                                                                                                                                                                                   | `@JakeConal` | Done in [the evidence-retention change][artifact]. The upload step succeeded on a [later failed assessment][later-job]. |
| Surface provider HTTP 429 counts and their share of dispatches in the CI summary so maintainers can see worsening throttling even when recall still passes.                                                                                                                                                                                                                                                                  | `@JakeConal` | Proposed.                                                                                                               |
| Watch for a recurrence in production. Provider throttling returned during the PA#5 80-submission load tests on the live deployment: HTTP 429 on 45, 52, 46 and 50 of 80 model calls in Runs 1–4. Each affected C2 check became `unsure` for TA review, with no wrongful deduction. The operations dashboard now counts model calls, errors and timeouts and the `unsure` share per lab, so throttling is visible outside CI. | `@JakeConal` | Done. [Model call metrics][ops-metrics] · [Run 4 model results][run4-model] · [Runs 1–2 throttling][run12-model]        |
| Alert when the model error share or the `unsure` share for a lab crosses a threshold. The judge-latency SLO alert does not watch the checker path.                                                                                                                                                                                                                                                                           | `@JakeConal` | Proposed.                                                                                                               |

[incident-notes]: https://github.com/JakeConal/leetkob/blob/3687963a96a5ac1f11f9d653b86055b8b20bac01/AI-LOG.md#L842-L859
[recovery-results]: https://github.com/JakeConal/leetkob/blob/009ecaf788306c8f6d0b9a9fe464cf237c4d408c/docs/evidence/pa4-eval-reliability.md#post-pacing-verification-december-1
[failed-1]: https://github.com/JakeConal/leetkob/actions/runs/46545871352/job/142296303038
[failed-2]: https://github.com/JakeConal/leetkob/actions/runs/46545871352/job/142301892151
[failed-jobs]: https://api.github.com/repos/JakeConal/leetkob/actions/runs/46545871352/jobs?filter=all
[passed-1]: https://github.com/JakeConal/leetkob/actions/runs/46552995565/job/142320901249
[passed-2]: https://github.com/JakeConal/leetkob/actions/runs/46552995565/job/142328458701
[passed-jobs]: https://api.github.com/repos/JakeConal/leetkob/actions/runs/46552995565/jobs?filter=all
[fix]: https://github.com/JakeConal/leetkob/commit/3687963a96a5ac1f11f9d653b86055b8b20bac01
[merge-metadata]: https://api.github.com/repos/JakeConal/leetkob/pulls/70
[same-day]: https://github.com/JakeConal/leetkob/commit/009ecaf788306c8f6d0b9a9fe464cf237c4d408c
[original-dispatch]: https://github.com/JakeConal/leetkob/blob/e749e00001a24e6d86c900313894e3b7eae6d0e2/apps/backend/internal/broker/broker.go#L213-L244
[original-retry]: https://github.com/JakeConal/leetkob/blob/e749e00001a24e6d86c900313894e3b7eae6d0e2/apps/backend/internal/broker/broker.go#L255-L288
[checker]: https://github.com/JakeConal/leetkob/blob/e749e00001a24e6d86c900313894e3b7eae6d0e2/apps/backend/internal/semantic/check.go#L58-L76
[scorer]: https://github.com/JakeConal/leetkob/blob/e749e00001a24e6d86c900313894e3b7eae6d0e2/evaluation/official/eval.mjs#L15
[pr]: https://github.com/JakeConal/leetkob/pull/70
[pacer]: https://github.com/JakeConal/leetkob/blob/3687963a96a5ac1f11f9d653b86055b8b20bac01/apps/backend/internal/broker/pacing.go#L8-L37
[fixed-dispatch]: https://github.com/JakeConal/leetkob/blob/3687963a96a5ac1f11f9d653b86055b8b20bac01/apps/backend/internal/broker/broker.go#L220-L295
[defaults]: https://github.com/JakeConal/leetkob/blob/3687963a96a5ac1f11f9d653b86055b8b20bac01/apps/backend/internal/broker/config.go#L20-L25
[tests]: https://github.com/JakeConal/leetkob/blob/3687963a96a5ac1f11f9d653b86055b8b20bac01/apps/backend/internal/broker/pacing_test.go#L14-L115
[artifact]: https://github.com/JakeConal/leetkob/blob/c1921db05b69baedb5d46e7423c02500625ce152/.github/workflows/quality.yml#L268-L283
[ops-metrics]: https://github.com/JakeConal/leetkob/blob/7786b4dc0fe3719bfe101d5fc580969223755315/docs/contract/pa5-operations.md
[run4-model]: ../../load/RESULT.md#traces-alerts-and-model-spend
[run12-model]: ../../load/RESULT.md#what-changed-between-runs-1-and-2
[later-job]: https://github.com/JakeConal/leetkob/actions/runs/46627732552/job/142573793329
