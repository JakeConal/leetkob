# Proposal

## Why

The PA#6 final demo assesses the integrated LeeTKOB deployment (60 points) and the team's documented use of an assistant (40 points). Individual explanations limit each member's mark, so the team needs a way to trace every claim to the version shown on screen.

## What Changes

- Define acceptance scenarios for the eleven features, their failure cases and the release used in the live slot.
- Map the fourteen workflow rows to Git history, tests and real decisions. Use the [approved SonarCloud brief](../../../docs/evidence/pa6-workflow/w1/sonar-brief.md) and its implementation for W1. Keep the [Gemini trials](../../../docs/evidence/pa6-workflow/w1/README.md) as a historical example with their original limits.
- Connect [W2](../../../docs/evidence/pa6-workflow/w2/README.md) to the tested checkout, the assistant’s test classification mistake in PR #93 and a replay of the official input check.
- Refresh [project instructions](../../../AGENTS.md) for the live stack and trace [W3](../../../docs/evidence/pa6-workflow/w3/README.md) from the PA#5 checkout discrepancy to a later verification decision.
- Trace [W4](../../../docs/evidence/pa6-workflow/w4/README.md) through the publication and worker decisions, the owner’s approval of the F7 contract, and the manual secret update. Keep credentials out of the evidence.
- Plan the four-section report, a timed Google Meet rehearsal, individual questions and the fallback procedure.
- Link the [Vietnamese evidence map](../../PA6.md) to the [five preparation phases](../../../plans/pa6-final-demo/plan.md).
- Allow an approved, SHA-confirmed F10 run on main while automatic calls remain paused.
- Verify F1 with authenticated PostgreSQL sessions and a populated queue. Limit TA forms to assigned classes and discard protected UI state when the account changes in another tab.

- Exercise F2 through a TA-created lab. Allow per-rule deduction edits, reject invalid replacements and preserve the creation key on unchanged retries. Verify sample visibility, private tests and exact deductions after reload.

- Exercise F3 with a stopped worker, a lost receipt and two student sessions. Follow each queued C++ submission to its own persisted verdict without reloading the page.
- Run the dedicated F4 sandbox job on PRs and main as well as the PA#3 tag. Require individual M1–M9 results and retain a report tied to the tested commit.
- Exercise F5 with an accepted student sort and a library sort. Keep iterator operations out of algorithm evidence and show which constraints reached each worker model attempt.
- Exercise F6 from counted AC work to TA review. Verify the sanitized request and repair, map verdicts and evidence to the submission, and keep a separately approved Gemini assessment tied to its tested SHA.
- Let the assigned TA set a smaller per-lab budget at creation and see the saved amount and review reasons. Exercise G1–G5 offline with PostgreSQL.
- Focus the F8 review screen on required findings, refresh every loaded page after decisions and verify current TA membership through the Publish transaction and replay.
- Check F9 appeal ownership and decision history across student and TA views, including refusals and grade recalculation after reload.
- Follow a fresh F11 submission by ID. Correlate worker diagnostics and stored spans, distinguish actual calls from offline or refused attempts and rehearse the SLO alert lookup.
- Extend the F10 required assessment to score the team cases offline and the complete official dev set independently, with evidence for each.

## Capabilities

### New Capabilities

- `final-build` covers integrated demonstration, release identity and F1–F11.
- `llm-workflow` covers repository evidence for W1.1–W4.3.
- `individual-oral` covers contribution reporting, individual explanation and supervised assessment.

### Modified Capabilities

None. Existing publication, grading, operations and quality rules remain in force. The three additions describe PA#6 assessment conditions.

## Impact

Source of record is the 13-page **PA#6 — Final demo and individual oral** rubric supplied on 22 December 2026. The report commit link is due 5 January 2027 at 22:00. The online session starts 7 January at 08:00, with individual slots on Classroom. Times use Vietnam local time.

F2 changes the authoring form and enforces the existing numeric deduction contract. F3 updates the student submission flow and recovery tests using the existing idempotency and status contracts. F5 changes header evidence and adds bounded constraint IDs to worker process logs. The trace API and database schema stay unchanged. F6 tightens semantic input sanitization and rejects blank or comment-only evidence. F10 changes the evaluation scripts, their tests and the quality workflow. F7 adds the approved optional lab limit to the Go API contract and the TA screens. It uses the existing database column. F8 changes the TA queue and the PostgreSQL publication transaction while preserving the API and grading policy. F9 changes the web client and regression tests with the existing appeals API. F11 updates worker logging, submission status and the observer dashboard within the existing API and SLO. PA#5 evidence, original datasets, scoring thresholds, CI permissions, branch protection, the paid pause switch, tags and deployment remain unchanged. The team retains ownership of contribution shares and coursework submission. No GitHub issue is created in this repository-only pass.
