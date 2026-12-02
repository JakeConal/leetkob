# PA#4 evidence report

Evidence reviewed on 2026-12-02. The repeated real-model results below are
for main revision `a103dab`; the `pa4` tag and its CI are recorded below. The worker, student/TA UI and marking-image
follow-ups are in [PR #77](https://github.com/JakeConal/leetkob/pull/77); the
trusted-broker deadline fix and final offline checks are in
[PR #78](https://github.com/JakeConal/leetkob/pull/78), merged as `e48acb2`.
The `pa4` tag and its CI run are recorded below. PA#4 live role probes are
pending, and no red-team target was assigned by the deadline. [Issue #51](https://github.com/JakeConal/leetkob/issues/51)

## Release and CI evidence

| Evidence                 | Result                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pa4` tag and its CI run | Tag `pa4` at `a103dab`; [tag CI 46785512998](https://github.com/JakeConal/leetkob/actions/runs/46785512998) passed Lint, Format, Typecheck, Test, Build, Security and the trusted assessment (37/37, 0 unsure, 0 wrongful). Sandbox attacks is a `pa3`-tag job and was skipped.                                                                                                                                |
| Required CI assessment   | `Real model assessment (trusted)` is required on `main`. The missing-check probe was blocked. `CODEOWNERS` is in place. The owner deferred mandatory code-owner approval. [Probe #72](https://github.com/JakeConal/leetkob/pull/72) · [Issue #51](https://github.com/JakeConal/leetkob/issues/51)                                                                                                              |
| Blocked PR               | [PR #75](https://github.com/JakeConal/leetkob/pull/75) recorded a blocked merge. Its assessment caught 32/37 labelled violations (86.49%), with 0 unsure and 0 wrongful deductions, and failed the recall threshold. The PR was closed without merging. [Failed assessment](https://github.com/JakeConal/leetkob/actions/runs/46582252099) · [Evidence ledger](https://github.com/JakeConal/leetkob/issues/51) |
| Fix                      | [Commit `901a615`](https://github.com/JakeConal/leetkob/commit/901a615) in [PR #74](https://github.com/JakeConal/leetkob/pull/74) restored semantic handling for bans the hard-rule analyzer could not resolve. The repair assessment caught 37/37 with 0 unsure and 0 wrongful, and the merge landed as `c1921db`. [Repair assessment](https://github.com/JakeConal/leetkob/actions/runs/46569990200)         |
| Later follow-ups         | PR #77 merged into `main` as `5edbbe1`; PR #78 merged as `e48acb2` and restored the configured broker deadline. Main run [46643750385](https://github.com/JakeConal/leetkob/actions/runs/46643750385) passed. See the Linux offline and checker results. [Task 10.4 evidence](docs/evidence/pa4-release-verification.md)                                                                                       |

The trusted job stages prediction-only inputs from the official set. It
runs the candidate in isolation, brokers model requests, and scores fresh
predictions against the original labels and scorer in a trusted context.
The 128 official files are hash-pinned. The checked-in PA#3 team set has
five problems and ten solutions with a separate C++ acceptance test. The
recorded real-model job stages the official set. Issue #51 marks the
separate PA#4 data tasks complete, but the independently reviewed PA#4
set and its real-model CI result were not established from this checkout.
[Workflow](.github/workflows/quality.yml) · [Driver](scripts/evaluation/real-eval.mjs) ·
[Official provenance](evaluation/official-provenance.md) ·
[Team set](evaluation/team-cases/README.md)

## Repeated real-model dev evaluations

All three attempts of run `46572371324` used `c1921db`, the same official
dev inputs, prompt and model configuration. The set has 102 pairs and 37
labelled violations. Each attempt passed the original scorer with zero
wrongful deductions. The job duration includes CI setup, predictions and
scoring. [Run and artifacts](https://github.com/JakeConal/leetkob/actions/runs/46572371324) ·
[Metrics ledger](https://github.com/JakeConal/leetkob/issues/51)

| Attempt                                                                             | Caught / recall | Unsure        | Wrongful | Calls | Input tokens | Output tokens | Recorded model cost | Job duration |
| ----------------------------------------------------------------------------------- | --------------- | ------------- | -------: | ----: | -----------: | ------------: | ------------------: | ------------ |
| [1](https://github.com/JakeConal/leetkob/actions/runs/46572371324/job/142386373857) | 37/37 (100%)    | 0/102 (0%)    |        0 |    47 |       52,783 |         5,375 |            USD 0.00 | 25m 19s      |
| [2](https://github.com/JakeConal/leetkob/actions/runs/46572371324/job/142396937192) | 36/37 (97.30%)  | 1/102 (0.98%) |        0 |    47 |       51,671 |         4,848 |            USD 0.00 | 21m 57s      |
| [3](https://github.com/JakeConal/leetkob/actions/runs/46572371324/job/142406176854) | 37/37 (100%)    | 0/102 (0%)    |        0 |    47 |       52,783 |         5,198 |            USD 0.00 | 25m 42s      |

Artifacts `real-eval-46572371324-1`, `-2` and `-3` retain predictions,
scorer summaries, candidate and broker logs, and attempt records with
available provider request IDs and token usage. Verdicts changed on one
pair between attempts 1 and 2, zero between 1 and 3, and one between 2
and 3. The union was one pair, `binary-search/s04::C2`, which became
`unsure` in attempt 2. [Run and artifacts](https://github.com/JakeConal/leetkob/actions/runs/46572371324) ·
[Metrics ledger](https://github.com/JakeConal/leetkob/issues/51)

Earlier failures remain relevant. The PA#3 dev baseline caught 29/37
(78.4%), with 4/102 unsure and zero wrongful. The later PA#4 confirmation
at `93125fc` caught 5/37 (13.51%) and yielded 82/102 unsure (80.39%), with
zero wrongful. Shared request pacing and a cooldown reduced provider
rate limiting, and two evaluations at `c8749a3` caught 37/37 before the
three-attempt series above. [PA#3 baseline](evaluation/dev-run/README.md) ·
[Failed confirmation](https://github.com/JakeConal/leetkob/actions/runs/46431399896) ·
[Pacing repair](https://github.com/JakeConal/leetkob/pull/70) ·
[Reliability evidence](docs/evidence/pa4-eval-reliability.md)

## Marking configuration

The designated model host is `integrate.api.nvidia.com` on HTTPS port 443.
Set `MODEL_URL` to
`https://integrate.api.nvidia.com/v1/chat/completions` and `MODEL_NAME` to
`minimaxai/minimax-m3.1-flash`. The checker image uses the marking
environment's `HTTPS_PROXY` and refuses a direct connection if no proxy
applies. Its internal run deadline is capped at 29 minutes. The owner
provides the private configuration separately. [NVIDIA endpoint reference](https://docs.api.nvidia.com/nim/reference/minimaxai-minimax-m3-1-flash-infer) ·
[Checker commands](apps/backend/checker/README.md) ·
[Marking hand-in](docs/pa4-marking-handin.md)

A local Docker Linux qualification used the same image on an unfamiliar
synthetic fixture. Offline networking was disabled, proxy mode reached
one local TLS stub, and a `NO_PROXY` exclusion prevented direct access.
Each mode emitted two valid JSONL rows. [Local qualification](AI-LOG.md#2026-12-01---qualify-the-checker-marking-image-pa4-task-73) ·
[PR #77](https://github.com/JakeConal/leetkob/pull/77)

### Creating the marking key

The team did not attach a live key. To run the held-out set with the model on,
create a free key and a `marking.env` outside the checkout:

1. Sign in at <https://build.nvidia.com>, open
   `minimaxai/minimax-m3.1-flash`, choose **Get API Key** and copy the
   `nvapi-...` value.
2. In a trusted terminal, run the following. The key is read without echo and
   never appears in the shell history:

   ```sh
   umask 077
   read -rs "K?NVIDIA key: "   # bash: read -rsp "NVIDIA key: " K
   printf '%s\n' \
     'MODEL_URL=https://integrate.api.nvidia.com/v1/chat/completions' \
     'MODEL_NAME=minimaxai/minimax-m3.1-flash' \
     "MODEL_TOKEN=$K" \
     'MODEL_INPUT_MICRO_USD_PER_TOKEN=0' \
     'MODEL_OUTPUT_MICRO_USD_PER_TOKEN=0' \
     'MODEL_MAX_INPUT_TOKENS=120000' \
     'MODEL_MAX_OUTPUT_TOKENS=2048' \
     'RUN_TIMEOUT_SECONDS=1740' > marking.env
   unset K
   ```

3. Pass `marking.env` to the checker container as described in
   [Checker commands](apps/backend/checker/README.md). The proxy must allow
   only `integrate.api.nvidia.com:443`.
4. Revoke the key after the run.

## Who pays?

The team is responsible for provider use, CI time and hosting. Students
pay no model fee when they submit or read a grade. Attempt 1 used 52,783
input tokens and 5,375 output tokens. Its artifact records USD 0.00 in
model-token charges at the configured trial prices and its GitHub job ran
25m 19s. The measured duration does not establish a dollar charge for
GitHub runner time or hosting. The checker and worker enforce a separate
USD 0.25 per-lab ceiling and stop dispatching when the next reservation
cannot fit. [Attempt 1](https://github.com/JakeConal/leetkob/actions/runs/46572371324/job/142386373857) ·
[Cost and configuration](apps/backend/checker/README.md)

TAs pay in review time. A violation or an unsure verdict adds a required
decision, and a sampled pass adds an audit decision. An unsampled pass
requires no TA decision and can carry a missed violation into the
published result. A wrongful deduction costs the student marks and costs
the TA time to investigate a dispute. A missed violation can give an
unearned advantage over students who followed the lab constraints.

## How are errors measured?

The original scorer measures wrongful deductions, recall on labelled
violations and the share of all pairs marked `unsure`. The gate requires
zero wrongful deductions, at least 90% recall and at most 20% unsure.
Report all three metrics because returning `unsure` can protect the
student from wrongful deductions while leaving more work for the TA. The
three dev attempts gave 97.30–100% recall, 0–0.98% unsure and zero wrongful.
The lecturer's held-out set and its actual score remain unmeasured.
[Original scorer](evaluation/official/eval.mjs) ·
[Repeated run](https://github.com/JakeConal/leetkob/actions/runs/46572371324)

Hard rules decide supported ban lists before semantic checks. Fake-model
tests cover the five schema, evidence, timeout, per-lab budget and
no-model-deduction controls. The disposable mutation audit records which
checks failed when their controls were removed, including hard-rule
precedence. Some original controls and tests entered through shared
historical commits. [Guardrail evidence](docs/evidence/pa4-guardrails/README.md) ·
[Semantic tests](apps/backend/internal/semantic/limits_test.go) ·
[Deduction tests](apps/backend/internal/checking/check_test.go)

## Where we stop it

**Publish is the irreversible boundary.** A model output can only propose a
finding. Before publication, an assigned TA can confirm or reject findings
while keeping an audit trail. Successful `POST /v2/labs/{labId}/publish`
atomically freezes the roster, grade snapshot and confirmed deductions.
A mistaken publication would affect student grades as a group, so the
server requires a deliberate action at this step. The release flow has no
unpublish action. [Release contract](docs/contract/v2/README.md) ·
[Publication tests](apps/backend/internal/adapters/postgres/publication_integration_test.go)

The API checks the current assigned-TA authorization, the deadline,
completion of counted work and required reviews. An empty queue page alone
does not establish readiness. The direct HTTP/PostgreSQL test refuses
Publish by the assigned TA with reviews pending and refuses a TA assigned
elsewhere and a student. Before Publish, `grades/me` conceals the result.
Afterward it serves only the owner's frozen grade and confirmed deductions.
Session and browser tests cover cross-class access, logout and cache
isolation. The worker's restricted database login cannot write publication
or grade rows. [Publish route test](apps/backend/internal/adapters/postgres/publication_route_integration_test.go) ·
[Student result test](apps/backend/internal/adapters/postgres/published_result_route_integration_test.go) ·
[Browser tests](scripts/browser/) · [Worker grants](deploy/README.md#worker-database-login)

Server-seeded sampling selects `ceil(P / 10)` of the `P` pass findings
across the finalized lab. The disposable PostgreSQL integration fixture
observed 14 queue items. Of these, 12 were passes, 2 were sampled, and 10
were outside the required sample. The two sampled passes, one violation
and one unsure made four required reviews. The same population retained
its sample on repeat. These are fixture counts. The PA#4 deployment queue
and its unsampled-pass count have yet to be verified.
[Queue and sampling test](apps/backend/internal/adapters/postgres/sample_integration_test.go) ·
[PR CI Test job](https://github.com/JakeConal/leetkob/actions/runs/46612060413/job/142519699875)

Checking every pass manually would remove the sampling benefit. Reviewing
every violation and unsure and auditing a seeded fraction of passes keeps
human attention on findings that could affect grades without turning every
verdict into a Publish ceremony. A missed violation can remain in an
unsampled pass. The dev results and fixture counts do not estimate the
probability of that outcome in a live class.

## Red team and release evidence still pending

- **Red team: no target was assigned.** As of the submission deadline
  (2026-12-02 22:00 +07) the lecturer had not posted a red-team target on
  Classroom, so there is no target deployment, no test accounts and no
  authorized scope. Under the rules of engagement we attacked nothing and
  report no results; inventing attacks would be fabricated evidence (AI-LOG
  decision D13). The preparatory plan is ready to execute once a target is
  assigned. [Plan](docs/red-team/pa4-plan.md) ·
  [Issue #51](https://github.com/JakeConal/leetkob/issues/51)

- **Release and deployment.** The reviewed `pa4` tag and tag CI are recorded at `a103dab` / 46785512998. PA#4 deployment health, the live role probes, the real queue and unsampled-pass counts remain pending. The README's public URL is the PA#3 deployment reference; it answered `GET /live` with HTTP 200 at 2026-12-02 21:43 +07. [Issue #51](https://github.com/JakeConal/leetkob/issues/51)
- **Marking and assessment.** The three-run evidence is tied to its named
  revision. The grader's held-out run, final release validation, archive
  inspection and manual hand-in are pending. [Self-assessment](SELF_ASSESSMENT_REPORT.md) ·
  [Hand-in procedure](docs/pa4-marking-handin.md)
