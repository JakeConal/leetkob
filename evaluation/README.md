# Evaluation source baseline (task 1.4)

The official dev dataset and scorer are pinned together at
[`552c811db2d35a23d641bc4fdffc1ac120be1a28`](https://github.com/fithcmus/awad-leetkob-eval/tree/552c811db2d35a23d641bc4fdffc1ac120be1a28).
`official-source.json` records SHA-256 over the original bytes of all 128 tracked
files, including the README, scorer, labels, statements, constraints, tests and
solutions. Git commit identity and individual content hashes serve different
purposes; a README blob hash alone does not pin the dataset.

Provenance: the lecturer's [evaluation repository](https://github.com/fithcmus/awad-leetkob-eval)
is referenced by the [reconciled class requirements](../docs/requirements/acceptance-matrix.md).
At this revision it has 6 problems, 47 solutions and 102 labelled pairs (65 pass,
37 violation), as documented by upstream. The pinned tree has no license file,
SPDX declaration, or explicit reuse grant. Do not infer an open-source license
from public access. The lecturer explicitly requires unchanged dev-set bytes
in the course submission; all 128 files are included in `official/` for that
purpose. [Provenance](official-provenance.md) records the instruction without
claiming a general open-source redistribution license.

## Fetch and verify

Requires Git and Node >=22.13, with no added packages. Run from the repository root.
Choose new directories outside the checkout; do not reuse a candidate workspace.

```bash
git clone https://github.com/fithcmus/awad-leetkob-eval.git /tmp/leetkob-official
git -C /tmp/leetkob-official checkout --detach 552c811db2d35a23d641bc4fdffc1ac120be1a28
node scripts/evaluation/sources.mjs verify /tmp/leetkob-official
node scripts/evaluation/sources.mjs stage /tmp/leetkob-official /tmp/leetkob-prediction-inputs
```

Verification rejects changed bytes, missing or extra files, and symbolic links.
Only `.git` metadata is excluded from inventory verification. The upstream scorer
must pass verification before and after scoring. Never format, patch, or wrap its
contents to change evaluation outcomes. Run it directly in the trusted scoring
step:

```bash
node /tmp/leetkob-official/eval.mjs --data /tmp/leetkob-official --predictions /tmp/predictions.jsonl --json /tmp/summary.json
node scripts/evaluation/sources.mjs verify /tmp/leetkob-official
```

Treat scorer exits 1 (threshold failure) and 2 (invalid inputs) as failures. The
fixed thresholds are zero wrongful deductions, recall >=90% with labelled original
line evidence, and unsure <=20%. Do not derive predictions from ground truth.

## Prediction and scoring separation

The trusted preparer copies only these paths, preserving bytes and identifiers:

```text
prediction-inputs/
  problems/<problem-id>/statement.md
  problems/<problem-id>/constraints.json
  solutions/<problem-id>/sNN.cpp
```

The staging command does not copy `labels.jsonl`, tags, tests, scorer, README,
Git metadata, or other files. A fresh destination is mandatory; stale directories
and all input symlinks are rejected. Problem IDs are discovered, not hard-coded.

Run the checker as `checker --data <prediction-inputs> --predictions
<output.jsonl>` inside the separately qualified candidate execution boundary.
Mount only staged inputs and a prediction output location. Keep the original
source tree, labels, source manifest, team review records and trusted scorer
outside that boundary. Directory separation by itself does not stop a process
from reading the host: do not run untrusted prediction code directly on the
trusted host. Prediction generation receives no labels; the subsequent trusted
scoring process receives labels and the prediction artifact. Never pass provider
credentials to candidate code, including environment variables.

The qualified checker image and execution commands are documented in
[`apps/backend/checker/README.md`](../apps/backend/checker/README.md). The committed
real first run is in [`dev-run/`](dev-run/README.md). The input preparation tests
verify separation and integrity; the image and actual-host tests verify the
execution boundary independently.

## CI real-model assessment (PA#6 F10)

[Quality Gate](../.github/workflows/quality.yml) keeps the required **Real model assessment
(trusted)** job for PRs targeting main, pushes to main and the pa4 tag.
`REAL_EVAL_ENABLED=false` pauses automatic live runs. A skipped job has no live score. The required
**Test** job runs the checker and the pinned scorer twice on every PR to main and
on main pushes. Both offline scores must pass independently with zero missing
predictions. Download `offline-eval-<run-id>-<attempt>` for the two summaries.

### Offline dev regression

[Run the two commands](../apps/backend/checker/README.md#pa6-team-and-dev-evaluation)
against one checker image. Team cases use `MODEL_OFF=1`. The
[dev driver](../scripts/evaluation/dev-replay.mjs) exercises the checker's broker
path with a local fixture. Docker disables external networking for both containers.
Only the fixture sees the recorded batches. The candidate receives staged inputs
and writes new predictions. It computes all 31 hard-rule decisions and checks
the schema and evidence for 71 semantic decisions.

The fixture reconstructs normalized responses from the [23 December Gemini
run](../docs/evidence/pa6-semantic/2026-12-23-main/README.md). It uses recorded
verdicts and evidence, without reading official labels or copying a prediction
file into the candidate. The 47 [prompt hashes](../docs/evidence/pa6-semantic/2026-12-23-main/prompt-hashes.json)
come from artifact `real-eval-51227173967-1`. Each checker hash matched the broker
hash. Each completed initial batch matched the saved token counts, elapsed time
in the broker and cost in order. The archived predictions matched byte for byte.

The driver pins all three evidence files by SHA-256. It checks the system prompt
and exact request bytes, accepts each digest once and verifies both logs. A
changed prompt, missing or extra call, repair, stale evidence or scorer failure
blocks Test. For intentional prompt changes, review fresh authorized provider
evidence and the new digests before updating fixtures. Never derive them from
labels. Replay does not measure current provider accuracy or availability.

### Live assessment

When the trusted job runs, it rejects forks and missing maintainer approval before
checkout. The candidate checker and trusted broker build without provider secrets.
The trusted scripts, labels and pinned scorer come from the PR base revision
(or the pushed commit). The base must contain both evaluation drivers.
The same candidate runs on two separate datasets.

1. [Team](../scripts/evaluation/team-eval.mjs) uses `MODEL_OFF=1` without network
   access. A failure stops the job before the live step.
2. [Official dev](../scripts/evaluation/real-eval.mjs) uses Gemini 3.1 Flash-Lite
   through the trusted broker. The non-root, read-only candidate receives only
   prediction inputs and a signed run-scoped capability on an internal network.
   Only the broker container mounts the provider credential. Each dataset must
   pass the original scorer independently with no missing rows.

### One approved F10 run on main

Land both reviewed drivers on main through a PR while the existing automatic
pause is in place. Never load a missing trusted script from the candidate.
For a separately authorized live assessment, open **Actions → Quality Gate →
Run workflow**. Select main and confirm the exact 40-character main SHA.
The CLI equivalent below triggers **one potentially billable evaluation**.
Use it only after confirming the commit matches the reviewed merge and the
provider project is authorized for these inputs. Do not also use the UI.

```bash
sha=$(gh api repos/JakeConal/leetkob/commits/main --jq .sha)
gh workflow run quality.yml --repo JakeConal/leetkob --ref main -f confirm_sha="$sha"
```

The first step rejects other refs, mismatched SHAs, reruns and missing
maintainer approval before checkout. The trusted driver independently checks
the dispatch. A new dispatch is a new spending decision. This does not turn
on automatic charges for PRs. A manual run on main only proves that commit.
Check the job conclusion and the broker log for a completed response matching
the run, lab and model. Download `real-eval-<run-id>-1` within 14 days.
Replay both prediction files with the pinned scorer using the
[offline commands](../docs/evidence/pa6-gemini/2026-12-22-retest/README.md#chấm-lại-cả-hai-bộ-từ-thư-mục-gốc)
with `d` set to the extracted artifact directory.

### Gemini configuration for CI only

The trusted step pins `gemini-3.1-flash-lite` and Google's
[OpenAI-compatible endpoint](https://ai.google.dev/gemini-api/docs/openai)
`https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`.
The broker allows only that host and model. The legacy NVIDIA provider variables
and secret stay available to old revisions. The new workflow ignores them.
The Azure worker retains its separate [DeepSeek configuration](../PA5.md).

| Setting                                                                                            | Source                           | Purpose                                                                                          |
| -------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GEMINI_API_KEY`                                                                                   | GitHub Actions repository secret | Bound to the driver's `MODEL_API_KEY` only in the trusted live step. Missing key stops the step. |
| `REAL_EVAL_PROVIDER_URL`, `REAL_EVAL_MODEL`, `REAL_EVAL_ALLOWED_HOSTS`, `REAL_EVAL_ALLOWED_MODELS` | Literal step environment         | Change the provider and secret binding together in a reviewed workflow revision.                 |
| `REAL_EVAL_APPROVED`                                                                               | Repository variable              | Must equal `true` for the trust gate.                                                            |
| `REAL_EVAL_INPUT_MICRO_USD_PER_TOKEN`, `REAL_EVAL_OUTPUT_MICRO_USD_PER_TOKEN`                      | Repository variables             | Missing rates fail closed. Gemini reserves at least 1 and 2 micro-USD per token.                 |
| `REAL_EVAL_MAX_INPUT_TOKENS`, `REAL_EVAL_MAX_OUTPUT_TOKENS`, `REAL_EVAL_RUN_CAP_MICRO_USD`         | Repository variables             | Preserve token limits and the run ceiling. The lab ceiling is USD 0.25.                          |

Before resuming, verify the project's [pricing and data use](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite)
and [quota](https://aistudio.google.com/rate-limit). The [Gemini policy](../scripts/evaluation/real-eval-policy.mjs) limits
each run to USD 0.25 in reservations and 100 attempts, with at most 8,192 input
and 2,048 output tokens per request. Lower limits and higher rates take
precedence. The broker rejects oversized input without truncation, spaces calls
by 6.5 seconds and applies a shared cooldown on HTTP 429. The ledger measures
reserved spend. Only provider billing can establish the actual charge.

### What the model can assess

The [checker](../apps/backend/internal/checker/run.go) applies hard rules first.
For each solution with semantic constraints, the model receives the statement,
those constraints and the full numbered source after [sanitization](../apps/backend/internal/semantic/sanitize.go).
It receives no labels, hidden tests, other submissions or repository history.
The [prompt](../apps/backend/internal/semantic/types.go) asks for an independent
decision per rule and a check for contrary evidence. A matching citation
confirms that the line exists. It cannot establish that the line proves a
violation. The [application](../apps/backend/internal/checking/check.go) requires
review for both `violation` and `unsure`. The model never sets the deduction.

### Handling a stalled request

The [broker](../apps/backend/internal/broker/broker.go) shares one deadline
across pacing, provider calls and backoff. If at least 70 seconds plus one
pacing interval remain after the initial wait, the first call gets 35 seconds.
A timeout on that first call permits one retry if at least 35 seconds plus
pacing remain. The retry must reserve a new call and spend allowance. The
timed-out call retains its full reservation. An unresolved timeout leaves
the affected pairs `unsure`. [Virtual-clock tests](../apps/backend/internal/broker/attempt_timeout_test.go)
cover recovery, cancellation by deadline and budget exhaustion.

Run the offline contract tests without a key or provider request.

```bash
node --test scripts/evaluation/{workflow-contract,f10,reliability,sources}.test.mjs
(cd apps/backend && go test -race -count=1 ./internal/broker ./internal/semantic ./internal/checking)
```

[PA#4 reliability evidence](../docs/evidence/pa4-eval-reliability.md) describes
the earlier provider. See [PA#6 observations](../plans/pa6-final-demo/phase-01-build-audit.md#f10)
for the current verification status.

## Separate team dataset layout

Keep reviewed team cases in a distinct directory, never overlay the official set:

```text
team-dataset/
  problems/<new-problem-id>/statement.md
  problems/<new-problem-id>/constraints.json
  problems/<new-problem-id>/tests/01.in
  problems/<new-problem-id>/tests/01.out
  solutions/<new-problem-id>/s01.cpp
  labels.jsonl
team-review/                         # trusted, not staged for prediction
  provenance.json
  accepted-validation.json
  label-review.json
```

Use the upstream schemas: constraints carry id/text/deduction; labels carry
solution (`problem-id/sNN`), constraint, pass|violation label, evidence line numbers
and upstream-supported tags. Predictions use pass|violation|unsure and original
line/text evidence. Use lowercase hyphenated problem IDs and `sNN.cpp` filenames.
Provenance records authorship, reuse permission/license, anonymization, source
revision and per-file SHA-256. Accepted validation records C++17 compilation
(`g++ -std=c++17 -O2`), all test input/output hashes and token comparison results.
Independent human label review records reviewer, reason, evidence, revision and
date before checker predictions are inspected. Do not change labels to improve
scores. The actual team cases and their provenance are in `team-cases/`.

## Requirement-to-test design

| Requirement / risk                                | Input or state                                                     | Independent expected result / defect detected                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| No labels or scoring tags reach prediction inputs | Unfamiliar problem plus sentinel labels/scorer/test output         | Exactly three allowed input paths, original bytes; detects recursive copying or allowlist expansion |
| No stale labels or link escape                    | Existing destination, nested destination, source symlink to labels | Preparation rejects; detects reuse and dereference leaks                                            |
| Pinned upstream remains unchanged                 | Missing file, extra file, changed bytes                            | Verification rejects; detects skipped inventory or hash validation                                  |

Run `node --test scripts/evaluation/sources.test.mjs` (also included in `npm test`).
Verify the real pinned checkout with the command above. These are deterministic,
free checks, with no provider access and no manipulation of upstream ground truth.

## Official bytes in the submission

`evaluation/official/` contains the exact pinned published tree. The root
`npm test` first verifies all 128 files against `official-source.json`.
`.gitattributes` disables line-ending rewriting for those files; lint and format
ignore only that immutable directory. Never edit labels, tests, scorer or source
to improve the score. The course hand-in instruction and license limits are in
[`official-provenance.md`](official-provenance.md).

## Team cases (task 7.3)

`evaluation/team-cases/` holds five team-authored cases (ten solutions) in
the layout the checker discovers, plus `tests/` for Accepted validation and
`labels/labels.jsonl` for independent labels. Tags cover traps (a student
function named `sort`, correct-output violations) and injection (prompt text
in comments and a string literal). Labels were written by reading each
solution before running any tool and cover only deterministic ban-list pairs.

```bash
node --test scripts/evaluation/team-cases.test.mjs
```

The test compiles every solution with `g++ -std=c++17 -O2` and compares output
tokens. On 2026-11-24 the checker image under `--network none` with
`MODEL_OFF=1` produced 10 predictions that matched the labels exactly, so the
labels are not tuned to predictions. The image test in
`apps/backend/internal/checker/image_test.go` repeats this comparison.
