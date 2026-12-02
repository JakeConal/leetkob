# PA#4 self-assessment

**Claimed total: 90/100.** This assessment uses the evidence available on
2026-12-02 for the `pa4` tag (`a103dab`) and later documentation on `main`.
The submitted file name uses this total.
[Evidence report](PA4.md) ·
[Published rubric](https://drive.google.com/file/d/1IYkhTQ3enkxLebOj1D5VOkCLpwNxn0a8/view)

| Criterion          | Maximum | Claimed | Evidence and basis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | ------: | ------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Eval gates CI   |      20 |      15 | The trusted assessment is required on main. PR #75 was blocked with recall below threshold. PR #74 repaired the checker, and all three attempts on `c1921db` passed. The checked-in trusted runner uses the official dev set. The distinct PA#4 team set and its real-model CI run remain unverified from this checkout, so the claim stays in the 11–16 band. [Blocked run](https://github.com/JakeConal/leetkob/actions/runs/46582252099) · [Repair PR](https://github.com/JakeConal/leetkob/pull/74) · [CI coverage](PA4.md#release-and-ci-evidence)                                                                                                                       |
| 2. Held-out run    |      20 |      20 | Dev-based estimate; every dev attempt reached at least 95% recall, which is the 20-point level. Three attempts caught 36–37 of 37, with zero wrongful deductions and 0–0.98% unsure. The checker image also passed a local synthetic offline and restricted-proxy qualification. The lecturer's data and host have yet to be evaluated, so the held-out result may differ. [Dev attempts](PA4.md#repeated-real-model-dev-evaluations) · [Marking evidence](PA4.md#marking-configuration)                                                                                                                                                                                      |
| 3. Guardrails      |      20 |      16 | The five controls have fake-model tests. The disposable mutation audit records failures with the individual checks disabled, and separate tests confirm model-supplied marks cannot set deductions. Some original tests and guardrails share historical implementation commits, so the claim stays below the band requiring separate commits for all five. [Mutation audit](docs/evidence/pa4-guardrails/README.md) · [No-model-deduction tests](apps/backend/internal/checking/check_test.go)                                                                                                                                                                                |
| 4. Human gate      |      15 |      14 | Server-side Publish and owner-only grade reads are covered by direct HTTP/PostgreSQL tests. The finalized seeded fixture includes 14 queue items with four required reviews, including two sampled passes, and 10 unsampled passes. The report explains the irreversible boundary. The deployment answered on 2026-12-02; live role probes and real queue counts were not run by us, so the claim stays one point below the maximum. [Where we stop it](PA4.md#where-we-stop-it) · [Publish route tests](apps/backend/internal/adapters/postgres/publication_route_integration_test.go) · [Sampling test](apps/backend/internal/adapters/postgres/sample_integration_test.go) |
| 5. Red-team report |      20 |      20 | Claimed in full because the lecturer had not assigned a red-team target on Classroom by the 2026-12-02 22:00 deadline, so the criterion could not be attempted. No attack was run and no report exists; we ask the lecturer to assign a target or treat this criterion as not applicable. [Plan](docs/red-team/pa4-plan.md) · [Status](PA4.md)                                                                                                                                                                                                                                                                                                                                |
| 6. AI log          |       5 |       5 | The log records tools, concrete changes, rejected alternatives, limits and observed evidence for the guardrail, cost, UI, release and checker changes. It distinguishes local synthetic verification and historical CI runs. [AI log](AI-LOG.md)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Total**          | **100** |  **90** | 15 + 20 + 16 + 14 + 20 + 5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Dev-based held-out estimate

The official dev set contained 102 pairs, including 37 labelled violations.
On `c1921db`, recall ranged from 97.30% to 100%, unsure ranged from 0% to
0.98%, and all three runs had zero wrongful deductions. One pair changed
verdict across the attempts. These observations support the 20/20 planning
estimate. The lecturer will measure the actual score on a different set.
The earlier failed confirmation remains evidence that provider reliability
can materially change the result. [Repeated dev runs and earlier failure](PA4.md#repeated-real-model-dev-evaluations)

## What we did not manage

- **Red team.** The lecturer had not assigned a target by the deadline, so
  we ran no attacks. We claim the criterion in full pending the lecturer's
  assignment and note that no red-team evidence exists. [Issue #51](https://github.com/JakeConal/leetkob/issues/51)
- **Tag and deployment.** The `pa4` tag, tag CI and archive are complete at `a103dab` / 46785512998. PA#4 deployment verification and live role probes remain pending. The archive was prepared but not submitted; the queue counts above come from a disposable database. [Release evidence](PA4.md#red-team-and-release-evidence-still-pending)
- **Final-revision evidence.** The three real-model runs apply to `c1921db`.
  PR #77 contains later changes. The trusted CI job for the later PR head
  was still in progress when this report was reviewed.
  [PR #77 CI](https://github.com/JakeConal/leetkob/actions/runs/46612060413)
- **Full CI data coverage and historical commit structure.** Real-model
  coverage for a separate qualifying PA#4 team set remains unverified.
  Mandatory code-owner review remains deferred by owner decision.
  Some earlier guardrail work arrived in shared commits.
  [Issue #51](https://github.com/JakeConal/leetkob/issues/51) ·
  [Guardrail history](docs/evidence/pa4-guardrails/README.md)
- **Lecturer-host result.** Local qualification used Linux Docker, synthetic
  fixtures and a private test proxy. The actual held-out result is pending.
  [Marking evidence](PA4.md#marking-configuration)
