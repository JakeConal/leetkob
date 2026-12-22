# Design

## Context

The [proposal](proposal.md) covers one assessment across the Next.js live screens, Go API, PostgreSQL, workers, isolated checker and CI. PA#5 remains the deployment baseline through the marking window. The December 22 review used local `3510b53`, public main `b19303c` and tag `pa5` at `7786b4d`. None of these is declared as the final PA#6 demo commit.

## Goals / Non-Goals

- Give each rubric row an evidence location, a reproducible observation and a clearly stated gap where relevant.
- Keep the PA#5 report and historical measurements intact. Reuse [publication](../../specs/lab-publishing/spec.md), [grades](../../specs/grading-and-appeals/spec.md), [operations](../../specs/service-operations/spec.md) and [quality](../../specs/quality-gate/spec.md) requirements.
- Exclude a new load test, a new video, slides, runtime changes and external operations from this planning pass.

## Decisions

### 1. Keep one evidence map

[PA6.md](../../PA6.md) records weights, implementation, evidence and uncertainty. [Plans](../../../plans/pa6-final-demo/plan.md) group the work by dependency. Keeping scores in the official PDF avoids maintaining a second grade sheet. Only the final build is graded Full, Partial or None. Workflow rows follow their own bands.

### 2. Separate release, report and demonstration

Compare the deployed version and each checkout against a pushed commit. Record the PDF commit separately and tell the examiner which rows changed since submission. Use live sessions for admin, the assigned TA, two students and a TA from another class. This deployment also needs a separate classless observer to show F11. Use a fresh lab and a compliant solution plus an Accepted solution that breaks a constraint. Wait for the real deadline before isolating a pending-review refusal.

### 3. Distinguish CI configuration from executed evidence

The [workflow](../../../.github/workflows/quality.yml) includes a PA#3-tag sandbox job, ordinary Go tests and a trusted model assessment. [Main run 50850952324](https://github.com/JakeConal/leetkob/actions/runs/50850952324) passed Test while skipping both dedicated jobs. The [driver](../../../scripts/evaluation/real-eval.mjs) scores official data. [Team cases](../../../apps/backend/internal/checker/image_test.go) have a separate image check. The required combined dev and team scoring path needs evidence or a separately scoped fix. Do not turn a skipped run into an assessment result.

### 4. Reconstruct decisions only from evidence

Use the [worker comparison](../../../docs/evidence/pa5-local/phase1.md) to explain why the first priority policy was discarded. A parent SHA cannot establish who wrote a patch. Locate the original brief and handoff before claiming full W1 credit. Keep the human approval, instruction chronology and unaided task independently verifiable.

## Risks / Trade-offs

- **Timing** — Rehearse from a cold start and allow a real review window. If the backend is unavailable for three minutes, continue workflow and individual questions before the single end-of-session retry.
- **Safety and cost** — Keep compilation and analysis isolated. Use fake model tests and the documented offline checker. Live requests and deployments need separate authorization. Keep credentials, private access material and session data off screen and out of Git.
- **Ownership** — Members agree on contributions based on work and review evidence. Git counts alone omit work such as diagnosis and validation.
- **Tracking** — This is a repository-only plan. No public issue or local OpenSpec task file was created. The CLI reports the task artifact outstanding.
