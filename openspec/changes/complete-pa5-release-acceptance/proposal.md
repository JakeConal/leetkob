# Proposal

> **22 December 2026** · [PA#5 evidence map](../../PA5.md) · [Release decisions](design.md#release-decisions-on-21-december) · [Issue #94](https://github.com/JakeConal/leetkob/issues/94)
>
> The team retained `pa5` at `7786b4d`. All four capability deltas are now reflected in the main specs. The change stays open for verification and handoff. The proposal below records the scope as of 15 December.

## Why

PA#5 assesses a finished public LeeTKOB service and verifiable operational evidence, worth 100 points and 3% of the course. Current `main` already contains the core implementation, but its release dates, tagged revision and remaining evidence need reconciliation against the published rubric before the **December 23, 2026, 22:00 Asia/Saigon** deadline and **December 24–30 marking window, ending at 22:00**.

Sources read December 15, 2026:

- [PA#5 assignment](https://classroom.google.com/c/ODg2MTU1OTQ4NDc0/a/OTAzMzMxODY3ODY1/details), updated December 14.
- [PA#5 rubric](https://drive.google.com/file/d/10GAdNWuSsWCTpEBGBpPXASxZINRvnrMk/view), modified `2026-12-14T06:13:54.809Z`.
- [December 14 deadline amendment](https://classroom.google.com/c/ODg2MTU1OTQ4NDc0/p/ODI3MDA1ODY5ODAx), replacing December 16 and the December 17–23 marking window.
- [Product-owner FAQ](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md), particularly FAQ-02, 03 and 08–14.

Baseline: fetched `origin/main` is `f2113cc01edc4afcfddfe9612fa758a12cc426eb` ([PR #93](https://github.com/JakeConal/leetkob/pull/93)); existing `pa5` resolves to `7786b4dc0fe3719bfe101d5fc580969223755315`. This proposal records requirements and remaining acceptance work, not proof that the public deployment currently passes them.

Task authority: [issue #94](https://github.com/JakeConal/leetkob/issues/94). Its numbered checklist is the single execution record; no local task file is created.

## What Changes

- Reconcile all six rubric criteria with implemented publication/appeals, live polling, telemetry, observer access, SLO history, load runner and post-mortem. Preserve working features; repair only demonstrated gaps.
- Qualify the six-step TA/student walkthrough, including private pre-publication feedback, early and cross-student appeal refusal, reasoned rejection and accepted-appeal grade updates. FAQ-14 disallows reopening; use separate deductions to demonstrate both outcomes.
- Qualify correlated structured logs and cross-queue traces, complete dashboard measurements, measured model usage/cost and an SLO alert that actually fired. A documented SLO breach remains a breach; the load rubric's 15-minute cutoff is separate from the 60-second judge objective.
- Qualify the mount-free container workload: 80 distinct students, one lab, all initial sends within 10 seconds, all 80 final judge results within 15 minutes, zero duplicates and no HTTP 5xx. Tie output, screenshot, bottleneck diagnosis and resulting commit to the measured revision.
- Audit the existing seven-section incident report and AI log against retained evidence; reconcile self-assessment without inventing measurements or claiming future marking results.
- Correct the release calendar, resolve the tag/main difference explicitly, and complete the post-tag continuous recording (at most 10 minutes), runbook and owner-managed archive handoff. Do not move the existing tag or deploy automatically.

## Capabilities

### New Capabilities

- `grading-and-appeals`: Private/live student results, owned published deductions, single-decision appeals and atomic audited grade corrections.
- `service-operations`: Observer-only telemetry, SLO/alert evidence, reproducible 80-student workloads, recovery and evidenced incident analysis.

These paths already occur in the unarchived `complete-leetkob-product-workflow` roadmap. PA#5 introduced both [grading and appeals](../../specs/grading-and-appeals/spec.md) and [service operations](../../specs/service-operations/spec.md) to the main specs. Broader roadmap features and historical PA#3/PA#4 obligations remain separate.

### Modified Capabilities

- `lab-publishing`: Add explicit durable `/v2` publication acceptance requirements while preserving the historical PA#2 endpoint and PA#4 safety gates.
- `quality-gate`: Add PA#5 evidence, version/calendar, recording and private archive requirements without replacing PA#2 evidence or weakening configured checks.

## Impact

Future apply work primarily affects `PA5.md`, the acceptance matrix, self-assessment, AI log and release evidence. Relevant existing implementation is in Go `internal/publication`, `adapters/postgres`, `httpapi`, `telemetry`, `operations`, judge/check workers, Next.js live screens, `load/` and `deploy/`. Existing PA#4/PA#5 contracts remain authoritative; any API contract change or runtime dependency requires separate owner approval before editing.

This workflow changes planning artifacts and creates one GitHub task issue only. Paid model runs, external deployments, release/tag replacement, private credential handling and coursework submission are not authorized by merging these documents. Public signup, transactional email, exports and unrelated PA#6 work are out of scope. Reconcile overlapping unarchived deltas before archival; merging this proposal does not sync them into main specs or certify completed implementation.
