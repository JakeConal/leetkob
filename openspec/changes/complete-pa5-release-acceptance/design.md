# Design

## Release decisions on 21 December

The team kept [`pa5` at `7786b4d`](https://github.com/JakeConal/leetkob/tree/pa5). [PR #96](https://github.com/JakeConal/leetkob/pull/96) records the release checks and walkthrough. [PR #97](https://github.com/JakeConal/leetkob/pull/97) records the subsequent load runs and provider switch. Use the [evidence map](../../PA5.md) to trace the six criteria to code, tests and measurements. The December 15 baseline and migration plan below describe the original alternatives.

| Decision | Evidence and consequence |
| --- | --- |
| Keep the tagged application | [Version and account checks](../../../docs/evidence/pa5-acceptance/2026-12-21.md#public-deployment) matched the tag. The [later runtime fixes](../../../docs/evidence/pa5-acceptance/2026-12-15.md#sources-and-revision-identity) are outside the measured build. |
| Change only the worker's provider configuration | [Run 5](../../../load/RESULT.md#run-5-on-azure) left 71 checker jobs at cutoff. A worker restart with DeepSeek and a 30-second timeout drained the backlog. The [rollback instructions](../../../PA5.md#backup-recovery-and-rollback) distinguish provider recovery from application rollback. The [recording](../../../PA5.md#6-walkthrough-recording-ai-log-and-self-assessment) predates this switch. |
| Keep the judge SLO unchanged | [Run 6](../../../load/RESULT.md#run-6-on-azure) passed the load runner, yet only 14/80 stored verdicts met the 60-second target. Provider errors appear in metrics. A dedicated checker alert remains [proposed](../../../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md#follow-up). |
| Check the extracted workload as the container user | The first archive gave the runner root-only read access. The [rebuild](../../../load/RESULT.md#run-5-on-azure) restored readable workload files. This observation alone cannot confirm the final private archive or its submission. |

The main specs incorporate the PA#5 requirements under [grading and appeals](../../specs/grading-and-appeals/spec.md), [production publication](../../specs/lab-publishing/spec.md#requirement-production-publication-remains-isolated-from-compatibility-data), [service operations](../../specs/service-operations/spec.md) and [release quality](../../specs/quality-gate/spec.md#requirement-pa5-public-release-identity-and-availability). Preserve the [scope split](../../../docs/evidence/pa5-acceptance/2026-12-15.md#openspec-ownership-reconciliation) when reconciling the other changes. The [issue checklist](https://github.com/JakeConal/leetkob/issues/94) remains authoritative even when OpenSpec reports `no-tasks`.

## Planning context on 15 December

See [proposal.md](proposal.md) for the published sources and motivation. This is a release-acceptance change over an existing implementation, not a replacement backend.

Observed on December 15, 2026 at `f2113cc01edc4afcfddfe9612fa758a12cc426eb`:

- `apps/backend/cmd/api/main.go` mounts durable publication, appeals, read-only operations and telemetry. The current backend is Go; `apps/api` preserves PA#2 compatibility. Do not apply the stale assumption that all production routes live in NestJS.
- The [production publication requirements](../implement-pa4-trust-gates/specs/lab-publishing/spec.md), [appeals contract](../../../docs/contract/pa5-appeals.md) and [operations contract](../../../docs/contract/pa5-operations.md) describe the relevant behavior. PostgreSQL `db/004_appeals.sql`, `005_telemetry.sql` and `006_operations.sql` already exist.
- `internal/publication`, `adapters/postgres` and HTTP integration tests cover appeal ownership, replay, reasoned decisions, atomic grades and adjustments. `apps/web/components/live/` supplies the workflow, automatic polling and operations views.
- `internal/telemetry`, `internal/operations`, judge/check workers and dedicated SQL projections implement correlated spans, metrics and durable SLO transitions. Later main fixes cover lease expiry, grade saves, lab-bound correlation and interrupted provisioning.
- `load/Dockerfile`, `run.mjs`, `api.mjs`, `report.mjs` and offline tests provide the network-only runner. `load/RESULT.md` records four earlier Azure runs. Run 4 on `b8d19ea` reports 80/80 final AC, no duplicates/5xx and 442.914 seconds elapsed, but only 14/80 verdicts within the separate 60-second objective and 50 provider 429s. These are retained report claims, not measurements made during this planning session.
- `docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md` contains the seven incident sections and original CI/fix links. `AI-LOG.md` has PA#5 work and measured-cost entries. Preserve their original provenance.
- `PA5.md` still says to keep the release through December 23. The acceptance matrix still says December 16 and calls the detailed rubric pending. The actual recording link is explicitly pending. The load report's screenshot is from Run 2 while the latest output is Run 4; disclose the pairing rather than relabel it.
- `pa5` peels to `7786b4dc0fe3719bfe101d5fc580969223755315`, which predates runtime fixes on current main. The live version was not checked in this workflow.
- The existing `REAL_EVAL_ENABLED` repository variable reads `false`. This workflow neither changes it nor treats a skipped real-model job as evaluation evidence.

The new specs use existing roadmap paths `grading-and-appeals` and `service-operations`. Their narrower PA#5 requirements overlap unarchived umbrella and PA#4 deltas; reconcile them by requirement name before any later sync/archive. Optional gradebook/CSV/email, broad onboarding and backend-cutover work remain with their original changes.

## Goals / Non-Goals

**Goals:**

- Make every rubric claim falsifiable against an identified revision and artifact.
- Reuse existing code and tests, verify them through actual entry points, and fix only demonstrated defects under the existing contracts.
- Separate historical evidence, candidate verification and owner-approved release operations.
- Preserve privacy, sandbox qualification, durable transaction boundaries and configured merge gates.

**Non-Goals:**

- No product implementation, contract edits, runtime dependency, CI/protection setting, deployment or release-tag edit occurs in this proposal PR.
- No target score, invented incident, fabricated alert, unexecuted load result or automatic coursework submission.
- No new telemetry vendor, auth migration, appeal reopening or broad rewrite of working publication/UI code.

## Decisions

### 1. Treat the rubric as an acceptance contract over existing code

Use the assignment and updated rubric for marking criteria, the December 14 amendment for dates, and pinned FAQ-02/03/08–14 for product semantics. Keep a criterion-to-evidence reconciliation in `docs/requirements/acceptance-matrix.md` during apply, with explicit missing items and SHAs. Do not mark a task done merely because a route or file exists.

Acceptance work is bounded by six rows: deployment 10; walkthrough 20; telemetry 20; load 20; incident 20; AI log 10. The existing self-assessed 94 is a historical claim to audit, not an acceptance target.

Alternative: reimplement the entire earlier roadmap. Rejected because the current baseline already implements the PA#5 slice and broader enhancements would obscure the release risks.

### 2. Preserve existing publication and appeal contracts

Use `/v2` sessions, CSRF/Origin checks, current class membership and assigned-TA access. Preserve concealed `deduction-not-found` responses for early/cross-student requests, seven-day half-open expiry, exact idempotent replay, optimistic revision conflicts and single-decision appeals. FAQ-14 rules out reopening; use two deductions to show rejection and acceptance. A subsequent TA correction remains separately audited.

Keep formula calculation in trusted domain/application code with injected storage and clock. Acceptance removes one deduction and commits its decision, grade version and audit together. Preserve the current signed manual adjustment across recalculation. Do not redefine PA#2 replay semantics to match production or expose provisional feedback to simplify the demo.

Reuse `TestPA5AppealsHTTPFlow`, publication/appeal integration tests, browser suites and the disposable model-off smoke flow. If a defect requires an external contract change, stop for owner approval with concrete proposed contract/test changes before editing them.

Alternative: reopening an appeal to follow the rubric literally. Rejected because the rubric makes reopening conditional on the FAQ and the existing FAQ explicitly forbids it.

### 3. Qualify the built-in operations stack

Retain the dedicated classless observer and allowlist, structured JSON logs, durable trace links and safe-field projection. Follow one newly accepted submission from API receipt through leased queue work, sandbox judge, isolated hard rules, each actual model attempt and stored outcome. Check lineage and durations under retry and contention; a completed database row alone does not prove trace continuity.

Verify all dashboard groups with explicit denominators. Distinguish known settled spend, open holds and unknown retained cost. A zero developer-tier charge can be measured, but a provider 429 with no tokens remains unknown usage. Never log source, identities inside prompts, secrets, hidden tests or raw provider errors to obtain diagnostic detail.

Keep the declared SLO of 95% final judge results within 60 seconds, the per-minute `[now - 16m, now - 1m)` window and durable no-data/firing/resolved behavior. Match existing firing history to original logs. The retained load-test miss must not be hidden by changing the target. The post-mortem correctly says this judge-latency SLO would not detect the CI-only provider incident; keep that limitation and verify its detection follow-up separately.

Alternative: add an external metrics/tracing vendor. Rejected because current built-in views cover the rubric and a new service/dependency adds unnecessary operational and credential work.

### 4. Keep workload timing and evidence boundaries explicit

Reuse the existing Node container and public API. Pre-authenticate exactly 80 independent student sessions, use one per-student idempotency key, dispatch the initial burst within ten seconds, and account for retries independently. Reconcile durable acknowledgements with student histories and the TA list so refused requests and duplicates cannot disappear from totals.

The rubric's cutoff is 15 minutes. The runner reserves time for reconciliation and final reporting inside that ceiling. Report both judge and checker drain; the final-judge criterion does not authorize ignoring lingering model holds or jobs. Confirm that the runner's stricter exit conditions remain documented rather than silently equating its exit code with the examiner's final mark.

Reuse earlier output only at its recorded SHA. A new run requires owner approval for live model use and any deployment change, matching starting/ending `/version`, a dashboard screenshot from that exact run, raw sanitized output and bottleneck evidence. Preserve prior runs, identify the resulting fix commit, and explain p95 changes (especially a rerun over twice the earlier p95). Independent-network measurement is useful follow-up, not a new mandatory rubric condition.

Alternative: rerun automatically on every documentation change. Rejected because live load consumes provider allowance and needs separate authorization; it also cannot retroactively validate a different tag.

### 5. Make release identity an explicit operator gate

The default for this planning merge is to preserve the existing public `pa5` tag and deployment. Record the tag/main diff and obtain a concrete owner release decision before any replacement tag or deployment. If the owner authorizes a corrected release before the deadline, bind the chosen commit, public tag, image version and evidence together and repeat affected checks. Never move a public tag merely to make a version comparison pass.

Correct documentation to December 23 at 22:00 Asia/Saigon for submission and December 30 at 22:00 for retention. Keep later PA#6 deployment work outside the PA#5 marking freeze. Rollback retains volumes, the previous image set and additive schema compatibility, with explicit recognition that a rollback serving another SHA is not a compliant `pa5` marking version.

The examiner tries twice on different days, at least six hours apart, allowing 60 seconds for cold start. One failure caps deployment at 4. Two failures make deployment 0 and cap recording-based criteria 2/3 and report-based criterion 4 at 17 each. A wrong live SHA routes criteria 2/3 to the recording; fixes deployed after the deadline do not count. The recording is therefore a required release artifact even when the app appears healthy.

Alternative: equate main's latest successful CI with tagged-release readiness. Rejected because existing measurements and tag point at different commits.

### 6. Separate the post-tag recording and private handoff from Git content

Keep a stable recording URL in `PA5.md`; verify that it resolves to an actual asset after capture. Record one continuous public six-step walkthrough, at most ten minutes, after the selected tag exists. Frame the video to exclude credentials, session tokens and private access files. If subsequent documentation commits add final asset metadata, identify them as evidence-only follow-ups, not a new runtime version. If the release tag changes by explicit authorization, recapture the recording after that tag decision.

`ACCESS.md` is already ignored. The owner prepares and verifies its marking-only accounts and places it only in the private zip. The agent never opens it or reads, prints, transmits or packages live credentials. Preserve `.git` in the archive, all six evidence rows, the actual limitations and the matching total in `23120045-23120124-23120175_<total>.zip`. Do not copy these marking credentials into main specs, issues, CI or videos.

Document late factors (up to two hours: −20%; two to 24 hours: −50%; over 24 hours: rejected) and the rubric's honesty adjustment in the final handoff checklist. Claims without evidence count as claimed-and-not-done; no self-assessment costs ten points. Do not predict the lecturer's score or future availability visits.

### 7. Track execution in one issue, with evidence-based completion

One GitHub issue is the checklist authority, referenced by `.openspec.yaml` and the proposal. No `tasks.md` is created. Existing implementation tasks begin unchecked until verified for this change; prior results are linked with their original SHAs. Separate model-off local verification from owner-controlled live checks and packaging. Tasks with external approval requirements remain pending until the authorized action and evidence actually exist.

Alternative: mark features done from PR #93 or duplicate a local task file. Rejected because neither establishes this release's evidence and two checklists would drift.

## Risks / Trade-offs

- **Tag predates fixes** → Preserve the diff, require a specific operator decision and never claim current-main checks cover the tag.
- **Provider 429s and missing tokens** → Keep per-lab caps, unsure/review behavior and honest unknown usage; do not relabel them as successful model verdicts.
- **Older screenshot and missing recording** → Retain their limitations and obtain contemporaneous replacements only during authorized execution.
- **Disk/queue saturation** → Keep the 60-second miss visible; tie any optimization to evidence and qualified sandbox tests, without expanding host resources automatically.
- **Synthetic model-off checks omit production behavior** → Identify exactly what they prove and separately qualify live spans/cost when authorized.
- **Overlapping OpenSpec deltas** → Reconcile additive requirement names against umbrella/PA#4 work before archival; do not discard broader pending obligations.
- **Existing paused paid CI** → Leave configuration unchanged, require all currently configured branch checks and state clearly when no fresh real-model result exists.

## Migration Plan

1. Merge only these planning artifacts and the issue reference after strict OpenSpec/format validation and normal protected-branch checks.
2. In an explicit later apply workflow, reconcile the acceptance matrix and release documents, audit prior evidence and run existing model-off tests against the chosen candidate. Add no migration solely for this proposal.
3. Fix only reproduced gaps. Run applicable root checks (`npm run lint`, `format:check`, `typecheck`, `test`, `build`, `security`) and targeted browser/integration coverage. Existing tests must not silently skip required PostgreSQL or sandbox coverage in qualified CI.
4. Present the tag/runtime diff and any concrete live-run or deployment plan for separate owner authorization. Keep secrets in owner-managed facilities and preserve previous images and backups.
5. Following authorization, verify public identity and role access, execute the walkthrough/trace/load qualification as needed, retain evidence, capture the post-tag recording and finalize assessment and owner-managed zip.
6. Keep the chosen `pa5` release reachable through December 30, 2026, 22:00 Asia/Saigon. A failure triggers documented recovery; it does not permit changing the marking revision silently.

Rollback of the planning PR is a normal revert through protected main. Any later runtime rollback follows the existing deployment/recovery runbooks and preserves PostgreSQL state and audit history; destructive down-migrations are not part of this design.
