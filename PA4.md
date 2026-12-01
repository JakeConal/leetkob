# PA#4 evidence index — DRAFT

> **Status: draft with two passing post-pacing gate runs.** This file is an
> honest draft for PA#4 tasks 10.2 and 10.3. It describes main at `c8749a3`
> (2026-12-01). The `Real model assessment (trusted)` gate passed twice on the
> same revision after the provider-pacing repair; the red baseline, failed
> confirmation and repairs are recorded below. The `pa4` tag/CI,
> required-check activation, the third same-revision run with retained
> artifacts, measured PA#4 CI cost, PA#4 model host, deployment health check
> and red-team execution are **PENDING**. No PENDING item is treated as done,
> and no number below is a prediction of a held-out score.

LeeTKOB is a teaching-assistant workflow that checks whether accepted C++
submissions follow lab constraints before marks are released. PA#4 asks whether
that workflow can be trusted: a real-model eval must gate merges, guardrails
must fail closed, and only a deliberate TA Publish may expose deductions.

## 1. What this revision actually contains

Every row below is observable in this worktree. "Local check" means the command
was run while preparing this draft, in this worktree, with the recorded
toolchain; it is not a CI run.

| Slice                           | Where it lives                                                                                                 | What is implemented                                                                                                                                                                                                                                                                                                                   | Evidence status                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Five guardrails                 | `apps/backend/internal/semantic`, `apps/backend/internal/checking`                                             | Hard rules decide before any model dispatch; strict JSON/schema; exact original-line evidence; bounded total timeout; per-lab micro-USD cap.                                                                                                                                                                                          | The captured mutation baseline passes all five fake-model tests, and the two hard-rule tests were re-run for this draft. A real one-control-at-a-time mutation audit is captured in [`docs/evidence/pa4-guardrails/`](docs/evidence/pa4-guardrails/README.md): every baseline passed and every control deletion/bypass failed its intended test. The five original tests arrived through mixed PA#3 commits; that history limitation is disclosed there. |
| Exact budget accounting         | `apps/backend/internal/semantic`, `apps/backend/internal/broker`                                               | Integer micro-USD, USD 0.25 (`250000` micro-USD) lab cap, per-dispatch reservations, unknown/partial usage keeps the hold.                                                                                                                                                                                                            | PA#4 commits `c5c6172` and `be3d6a7` add fake-model/environment tests. AI-LOG records the focused runs. No live provider call was made.                                                                                                                                                                                                                                                                                                                  |
| Lab-wide pass sampling          | `apps/backend/internal/review/sample.go`                                                                       | Violations and unsures are always required; passes are ranked by HMAC-SHA256 over the persisted server seed, grading generation and immutable finding id; `ceil(P/10)` passes are selected.                                                                                                                                           | `apps/backend/internal/review/sample_test.go` covers fixed-seed IDs, 0/1/9/10/11/20/21 boundaries, arrival order, changed populations and mandatory non-pass flags. Local package run passed. PostgreSQL seed/reconciliation tests are recorded in AI-LOG, not re-run for this draft.                                                                                                                                                                    |
| Pure Publish policy             | `apps/backend/internal/publication/policy.go`                                                                  | Only explicit TA-confirmed violations deduct the configured amount, once per constraint; rejected findings and unsampled passes do not deduct; grades clamp at 0.00; counted non-AC or no submission is 0.00; pending mandatory review refuses publication.                                                                           | Seven policy tests pass locally. Snapshot independence and deterministic ordering are covered.                                                                                                                                                                                                                                                                                                                                                           |
| Durable Publish transaction     | `apps/backend/internal/adapters/postgres/publication.go`, `apps/backend/db/001_init.sql`                       | One lab-locked transaction checks deadline, prior publication, current generation/processing/reviews, freezes roster and writes publication, grades, deductions and audit together. Additive tables: `lab_publications`, `publication_roster`, `published_grades`, `published_deductions`, `publication_audit`; `labs.sampling_seed`. | PostgreSQL tests for readiness, rollback, race and replay are recorded in AI-LOG (commits `6aa1766`, `9a9c093`). They were not re-run for this draft because no disposable PostgreSQL instance was started.                                                                                                                                                                                                                                              |
| Publish and owner result routes | `apps/backend/internal/httpapi/publication.go`, `docs/contract/v2/openapi.yaml`, `apps/web/components/live/`   | `POST /v2/labs/{labId}/publish` requires session, TA/class authorization, CSRF/Origin, bounded idempotency key and empty body. `GET /v2/labs/{labId}/grades/me` returns only the owner's finalized grade and confirmed deductions.                                                                                                    | Local HTTP tests pass for missing session, student, other-class TA, CSRF, Origin, readiness mapping and owner concealment. 28 web tests pass, including the deliberate Publish gate and before/after owner projection. The v2 route spellings exist in the draft OpenAPI; **owner contract approval for these additions is not recorded in the repository**.                                                                                             |
| Freeze after publication        | `apps/backend/internal/review/decision.go`, `apps/backend/internal/checking/`                                  | Late TA decisions and late finding/sample writes are refused after a publication row exists; a source-level test proves the checker packages do not reference publication tables.                                                                                                                                                     | Structural test and HTTP/PostgreSQL tests are recorded in AI-LOG. Least-privilege database roles/grants remain an owner-approved deployment change and are **not** implemented, so task 5.5's grant half stays open.                                                                                                                                                                                                                                     |
| Parser isolation                | `apps/backend/native/parser-launcher/`, `apps/backend/internal/checker/canary_test.go`                         | The socket-free checker image parses behind a Landlock/seccomp launcher with `no_new_privs`, closed descriptors, rebuilt environment and rlimits. Missing Landlock exits 70; the checker refuses to fall back to raw parsing.                                                                                                         | Real Docker evidence on WSL kernel `6.6.87.2-microsoft-standard-WSL2`, Docker `29.5.3`, Landlock ABI 3 is in [`docs/evidence/pa4-parser-isolation/`](docs/evidence/pa4-parser-isolation/README.md). It is **not** marker-host qualification; the marker rerun remains PENDING.                                                                                                                                                                           |
| Trusted model broker            | `apps/backend/internal/broker/`, `apps/backend/cmd/model-broker/`                                              | Only the broker reads a provider token; candidates receive a signed run-scoped capability, one closed sanitized request shape, allowlisted host/model, per-lab/run spend and call ceilings, redirect refusal and bounded redacted provenance.                                                                                         | Broker package tests pass locally (capability scoping/expiry, budget and call refusal without dispatch, unknown-usage hold, provider failure redaction, redirect refusal, config rejection, ledger atomicity). No real provider call was made.                                                                                                                                                                                                           |
| CI wiring                       | `.github/workflows/quality.yml`, `scripts/evaluation/real-eval.mjs`, `scripts/evaluation/real-eval-policy.mjs` | A separate `Real model assessment (trusted)` job runs for PR/main/`pa4`, fails closed for forks and unapproved runs before checkout, keeps candidate and trusted-base checkouts separate, builds both images without provider secrets and scores in the trusted driver.                                                               | The offline workflow-contract suite passes 10/10 locally. The job is **wired and verified**: main push run [46424111221](https://github.com/JakeConal/leetkob/actions/runs/46424111221) passed on 2026-11-30, and post-pacing runs [46552995565](https://github.com/JakeConal/leetkob/actions/runs/46552995565) (attempts 1 and 2) passed on `c8749a3`. The required-check setting is still PENDING owner approval.                                      |
| Red-team preparation            | `docs/red-team/pa4-plan.md`                                                                                    | 19 bounded entries across the five rubric categories, including a source-derived entry; traffic/cost limits and stop conditions are written down.                                                                                                                                                                                     | Plan only. No target was assigned, no owner authorization was recorded, and **no attack was executed**.                                                                                                                                                                                                                                                                                                                                                  |
| Six-row self-assessment         | `SELF_ASSESSMENT_REPORT.md`                                                                                    | Conditional PA#4 rows, a dev-based held-out estimate and a not-managed section.                                                                                                                                                                                                                                                       | This draft. Provisional only; it does not total unsupported points as earned.                                                                                                                                                                                                                                                                                                                                                                            |

## 1a. Real-evaluation evidence (2026-11-30 to 2026-12-01)

The gate passed once, failed confirmation, then passed twice on the same
revision after the provider-pacing repair. The sequence was:

- **Red baseline, PR #63** (documentation-only candidate at main): 102
  predictions, 54 pass, 16 violation, 32 unsure (21 provider-failure, 11
  provider-timeout); unmodified scorer 0 wrongful, recall 43.2% (16/37),
  unsure 31.4%, exit 1.
- **Checker repairs:** #64 (broker deadlines, schema repair, numbered
  evidence, stricter prompt), #65 (keyword/container ban lists fall through to
  semantic checking), #66 (bounded run window), #67 (bounded 429/5xx retries).
- **Passing main push run**
  [46424111221](https://github.com/JakeConal/leetkob/actions/runs/46424111221):
  102 predictions, 64 pass, 36 violation, 2 unsure (1.96%, both
  provider-failure); broker 46 completed, 7 retried HTTP 429s and 1 timeout;
  unmodified scorer exit 0, so 0 wrongful, recall >= 90% and unsure <= 20%. The
  candidate ran for 30m21s inside the 50-minute window.
- The exact caught count was not printed on success before this run; the
  aggregate print is now unconditional. The safe aggregate is in the job log,
  not an uploaded artifact.

This is a genuine dev-set result on the unchanged official data. It is not the
lecturer's held-out result and not the three same-revision runs. Required-check
activation and a red PR blocked by that required check (8.3/8.4) remain PENDING
owner approval.

**Confirmation failed:** main run
[46431399896](https://github.com/JakeConal/leetkob/actions/runs/46431399896)
at `93125fc` caught 5/37 violations (13.51%), with 82/102 unsure (80.39%) and
zero wrongful deductions. The broker logged 2 completed requests, 31 timeouts
and 1 cancellation; the candidate reached its 50-minute ceiling. Ordinary
checks passed; trusted evaluation failed. Do not treat the earlier pass as
repeatable quality evidence. The
[reliability follow-up](docs/evidence/pa4-eval-reliability.md) records the narrow
repair, regression tests and required reviewed verification.

**Pacing repair and two passing runs:** both failures were dominated by HTTP
429 rate limiting (79 and 90 attempts). PR #70 added one shared broker pacer
(5s minimum spacing, 30s post-429 cooldown, hold only after the wait). Two fresh
evaluations of `c8749a3` then passed with **37/37 caught, 0 unsure and 0
wrongful**; 429s fell to **14 and 19**. Run 1 took 14m10s and run 2 21m56s.
These are two of the three same-revision runs required by 8.5; the third run
and retained predictions/call logs/scorer reports are still missing.

## 2. Local outputs observed while preparing this draft

These are real local commands, not CI. They were run on 2026-11-30 in this
worktree at `d6f2ffc`; Go was `go1.27.4 linux/amd64` under WSL and Node was
`v24.13.0`.

- `go test -count=1 ./internal/publication ./internal/review ./internal/broker` — `ok` for all three packages.
- `go test -count=1 -v -run 'TestPublishRequiresCurrentTAAuthorizationBeforeStoreAccess|TestPublishMapsReadinessErrorsAndPassesIdempotency|TestGradesMeIsOwnerOnlyAndConcealedBeforePublish|TestPublishedLabDecisionMapsToTheDocumentedProblem|TestGradesMeBeforeAndAfterPublicationIsOwnerOnly' ./internal/httpapi` — all named tests and subtests `PASS`.
- `go test -count=1 -v -run 'TestHardRuleDecisionDoesNotCallTheModel|TestHardRuleUnsureDoesNotCallTheModel' ./internal/checking` — both `PASS`.
- `npm run test --workspace @leetkob/web` — 28 tests, 28 pass, 0 fail, 0 skipped.
- `node --test scripts/evaluation/workflow-contract.test.mjs` — 10 tests, 10 pass, 0 fail.

The guardrail mutation transcript
([`mutation-audit.txt`](docs/evidence/pa4-guardrails/mutation-audit.txt)) and
the parser-isolation transcript
([`transcript.txt`](docs/evidence/pa4-parser-isolation/transcript.txt)) were
captured earlier on the same branch. They are cited as recorded outputs, not
re-executed for this index. The mutation audit used disposable copies; the
repository sources were not left mutated.

## 3. The three course questions

The PA#4 quality-gate scenario asks for three things. This draft answers them
without inventing a probability.

### Who pays?

Under the current design, the project owner/team pays for provider use, CI
minutes and hosting; students are not charged to submit or read their own result. The current recorded
provider configuration is the NVIDIA NIM developer tier, whose configured price
is USD 0.00 per token in the PA#3 evidence; the application still reserves
against an explicit USD 0.25-per-lab cap and rejects unknown pricing. PA#4 CI
spend is **PENDING**: no PA#4 real-model run has been executed, so no measured
PA#4 job cost exists. The checked-in workflow caps the run through
`REAL_EVAL_RUN_CAP_MICRO_USD` and the broker's per-lab/run ceilings, but a cap is
not a measurement. The TA cost is human time: every violation, every unsure and
the sampled passes each need a decision, while unsampled passes consume no
review time.

### How are errors measured?

The only completed full evaluation in this repository is the PA#3 dev run:
102 pairs, 0 wrongful deductions, 29/37 labelled violations caught, recall
**78.4%**, and 4/102 unsure (**3.9%**)
([`evaluation/dev-run/`](evaluation/dev-run/README.md)). That run is preserved
unchanged; it is a dev-set result, not a held-out result. The same recorded set
has 65 pass-labelled and 37 violation-labelled pairs.

For PA#4, the trusted gate ran once on the unchanged official dev set on
2026-11-30 (main push run 46424111221): 36 violation predictions and 2 unsure
(1.96%), scorer exit 0, so 0 wrongful, recall >= 90% and unsure <= 20%. The exact
caught count was not printed before this run; the aggregate print is now
unconditional. This is one dev-set run, not the three same-revision runs and not
the lecturer's held-out set. The PA#4 team dataset with at least ten tagged
(`trap`, `injection`, `disguised`) cases still does not exist; the current team
set is five problems / ten solutions. The three runs, pairwise verdict changes
and whole-job cost remain PENDING.

### Where we stop it

The irreversible boundary is **Publish**, not an individual verdict and not the
model response. A checker verdict is reversible: an assigned TA can reject a
violation, confirm an unsure or decide an unsampled pass, and the review record
keeps the audit trail. Publish is different. One successful
`POST /v2/labs/{labId}/publish` writes the publication row, frozen roster,
grade version and confirmed deductions together, and after that the code refuses
late decisions and late finding/sample writes. There is no unpublish in this
revision.

Publish is allowed only after the server deadline, only when counted work is
finalized, all required judge/check results exist, the pass sample is finalized,
and every required current review has an explicit decision. An empty queue page
is not readiness; missing, failed or unfinished work blocks with
`lab-processing-incomplete`, pending reviews block with `reviews-pending`, and a
still-open lab blocks with `lab-still-open`. The student sees nothing
provisional; before publication `grades/me` is concealed, and after publication
only the owner sees the finalized grade and confirmed deductions.

### Unsampled passes and residual risk

Violations and unsures are always reviewed. Passes are not: the sampler requires
`ceil(P/10)` of the `P` pass pairs, so the other `P - ceil(P/10)` passes are
not reviewed unless a TA chooses to inspect them. Unit tests pin the boundary
behaviour at 0, 1, 9, 10, 11, 20 and 21 passes, including a 12-pass population
that selects 2.

No PA#4 lab queue exists in this revision, so its actual pass count and
unsampled-pass count are **PENDING**. For scale only, the recorded PA#3 dev set
has 65 pass-labelled pairs; applying the same ceiling to that evaluation
population would require 7 pass reviews and leave 58 unreviewed. That is
arithmetic on evaluation data, not a PA#4 production queue and not evidence
that those 58 contain a violation.

Residual risk is real but is not assigned a probability here. The measured PA#3
dev run missed 8 of 37 labelled violations (some predicted `pass`, some
`unsure`), so "the model can miss a violation" is observed, not hypothetical.
A single small dev sample cannot justify a probability that a particular
unsampled pass in a future lab is wrong. The design response is therefore
process-based: always review violations/unsures, sample passes, require a
deliberate TA decision only at Publish, freeze the result, and publish only
after the deadline and complete processing. Improving recall is a separate
PA#4 requirement; this draft does not claim it has been achieved.

## 4. What is PENDING (and must not be inferred from this file)

| Item                                                      | State                | Why it is not claimed                                                                                                                                                                                                                                                |
| --------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pa4` tag and matching tag CI                             | **PENDING**          | This worktree has no `pa4` tag ref; no PA4 tag workflow run is recorded. Tag CI must match the final reviewed commit.                                                                                                                                                |
| Real red PR blocked by the eval, then checker-only fix    | **PARTLY EVIDENCED** | Red PR #63 failed the trusted assessment (recall 43.2%, unsure 31.4%); checker-only repairs #64-#67 followed and main push run 46424111221 passed. The merge was not blocked by a required check because the check is not yet required (8.3 pending owner approval). |
| Three same-revision real-model runs                       | **PENDING**          | One passing main run exists, but the three same-revision runs, retained predictions/call logs/scorer reports and pair-change counts do not.                                                                                                                          |
| Measured PA#4 CI cost                                     | **PARTLY EVIDENCED** | The passing run's candidate summary and broker outcomes are in the job log; the configured free-tier price is USD 0.00, but the exact token/cost artifact is not retained.                                                                                           |
| PA#4 model host and provider configuration                | **PARTLY EVIDENCED** | The passing run used the repository variables (NVIDIA NIM host, minimaxai/minimax-m3.1-flash, zero free-tier prices) recorded in the job log; a separate host/model artifact is not retained.                                                                        |
| Deployment health and current public URL check            | **PENDING**          | No PA#4 health check was performed for this draft. The README's public URL is the PA#3 deployment and is not revalidated here.                                                                                                                                       |
| Red-team results                                          | **PENDING**          | Only the bounded plan exists. No target, authorization, attack, timed output or replay evidence was produced.                                                                                                                                                        |
| PA#4 team dataset (>=10 tagged cases)                     | **PENDING**          | The current team set is five problems / ten solutions without `trap`/`injection`/`disguised` tags.                                                                                                                                                                   |
| Owner approval of the v2 Publish/grade contract additions | **PENDING**          | The route code and draft OpenAPI exist, but no owner approval is recorded in this repository.                                                                                                                                                                        |
| Marker-equivalent parser qualification                    | **PENDING**          | Evidence is from WSL, not the marker's Linux host; the README states the limitation.                                                                                                                                                                                 |
| Least-privilege PostgreSQL roles/grants                   | **PENDING**          | AI-LOG records that the source-level no-write proof landed but the grant half is an owner-approved deployment change and was not added.                                                                                                                              |
| Final `AI-LOG.md` entry for tasks 10.2/10.3               | **PENDING**          | This draft does not edit `AI-LOG.md`; the task says to update it as slices land, but the final release entry is not written here.                                                                                                                                    |
| Secret-free archive and manual hand-in                    | **PENDING**          | No archive was built, inspected, tagged or submitted. `marking.env` is owner-managed and must stay outside Git and the ZIP.                                                                                                                                          |

## 5. Exactly what remains

1. **Eval gate activation.** Obtain owner approval for paid CI/provider spend and
   secret provisioning; configure `MODEL_API_KEY`, the `REAL_EVAL_*` repository
   variables and `REAL_EVAL_APPROVED`; make the assessment result required on
   `main` without changing existing checks; then run the three same-revision
   evaluations and retain predictions, scorer output, request IDs, usage, time
   and measured cost.
2. **Real blocked-PR/fix evidence.** Create or use a genuine PR whose fresh
   evaluation fails on model quality, record the blocked merge, then repair the
   checker without changing the case or label and re-run it. Do not edit data to
   create green.
3. **PA#4 team data.** Author and independently review at least ten tagged cases
   covering `trap`, `injection` and `disguised`, including semantic cases, and
   commit them before the repair they motivate.
4. **Held-out readiness.** Run the documented image under the marker's 30-minute
   bound with egress only to the model host through a proxy, then record the
   actual outcome separately from this dev-based estimate. Qualify the parser
   launcher on the marker-equivalent Linux host and retain the kernel/image
   digest.
5. **Deployment and Publish probes.** Health-check the public deployment and run
   the three direct Publish probes (assigned TA, other-class TA, student) plus
   private-before/published-after reads against real data. Record actual queue
   counts and unsampled-pass counts; do not reuse unit-fixture numbers.
6. **Red team.** Obtain the assigned target and explicit owner authorization for
   its exact deployment/repository/accounts, execute the bounded plan, and record
   exact inputs, timestamps, held/broke outcomes, impact and repairs. If the
   target is unreachable, record bounded attempts and the 24-hour escalation
   deadline instead of inventing results.
7. **Contract and deployment approvals.** Obtain owner approval for the
   `/v2` Publish and owner-grade route spellings/projections, the additive schema,
   least-privilege database grants and any deployment change. No approval is
   recorded in this worktree.
8. **Release mechanics.** After all of the above, update `AI-LOG.md` and this
   index with the real references, calibrate the self-assessment total, run the
   normal checks, merge through protection, push `pa4` without moving an existing
   tag, inspect a clean secret-free archive, and leave coursework upload and
   `marking.env` to the owner.

## 6. Factual scope of this draft

- The statements about code, tests, history and PENDING items are based on this
  worktree at `d6f2ffc` and the local refs/logs visible there. This draft did
  not run a remote GitHub query, so it does not assert the current state of
  remote branch protection, required checks, secrets, PRs or tags beyond what is
  recorded in the repository.
- No live credential was read, printed or transmitted. Variable names only are
  used.
- No model call, deployment, red-team execution, tag push, PR, commit or
  coursework upload was performed for this draft.
