# Proposal

## Why

PA#4 assesses whether LeeTKOB can be trusted, not merely run: real-model evaluation must block unsafe merges, guardrails must fail closed, and only a deliberate TA Publish may expose deductions. The published assignment is due **December 2, 2026, 22:00 Asia/Ho_Chi_Minh**, worth 100 points / 7% of the course; the current checkout has PA#3 checker/review foundations but no production publication or real-model CI gate.

Sources read November 29, 2026:

- [PA#4 assignment](https://classroom.google.com/c/ODg2MTU1OTQ4NDc0/a/OTAxMTkzMTIxMjgy/details).
- [PA#4 rubric, seven pages](https://drive.google.com/file/d/1IYkhTQ3enkxLebOj1D5VOkCLpwNxn0a8/view).
- [Attached class brief](https://drive.google.com/file/d/1VK58AnV3_LWNWVX6jKxj1baPMDIA8QFm/view), especially sections 3, 5 and 6.
- [Classroom stream](https://classroom.google.com/c/ODg2MTU1OTQ4NDc0), November 25 red-team amendment: report an unreachable target **within 24 hours of the post naming it**, replacing the rubric's November 30 date. The November 24 announcement moves PA#3 to November 29 at 22:00; PA#4 is unchanged.

## What Changes

- Add a separate real-model eval check on pull requests and `pa4`, generating fresh predictions for unchanged official inputs and independently labelled team cases. Require scorer exit 0, at least ten team cases covering `trap`, `injection` and `disguised`, genuine blocked-merge/fix evidence, and three repeated runs of one commit with measured cost and variability (20 points).
- Qualify the same dataset-independent checker image for the marker's 30-minute held-out run and model-host-only proxy: zero wrongful deductions, recall at least 90%, unsure at most 20%. Report dev evidence as a prediction, not a claimed held-out result (20 points).
- Close observed schema/evidence/budget/isolation gaps, retain hard-rules-first behavior, and prove each of five guardrails with a fake-model, network-free, defect-sensitive test and honest incremental history (20 points).
- Add durable `/v2` Publish and post-publication owner-only deductions. Finalize random rounded-up 10% pass sampling, block incomplete processing and every pending required review, reject students/other-class TAs directly at the API, and prevent checker code from writing marks (15 points).
- Execute at least eight reproducible red-team attacks across five categories, including a code-derived attack, under the lecturer's engagement limits (20 points). The December 3 pairing and the owner's authorization allowed the eight attacks to run on December 3; seven held and RT-06 confirmed the publish-during-RUNNING break. The report and evidence are recorded below.
- Record actual tool use and Changed / Rejected decisions in `AI-LOG.md` (5 points). Produce `PA4.md`, evidence-linked self-assessment, `pa4` tag/CI, and a secret-free archive; the owner manages `marking.env` separately and submits manually.

## Red-team execution checklist

The Classroom post on December 3, 2026 assigned team
`23120045-23120124-23120175` to red-team team
`23120346-23120354-23120355` at `https://github.com/minhthang2k5/leetkob` and
`https://ctt5.japaneast.cloudapp.azure.com`, at the target's `pa3` tag. The
owner instructed "Execute the task" before the first request at
`2026-12-03T05:26Z`; all eight bounded attacks ran between 05:26Z and 05:31Z.
Seven held. RT-06 confirmed the source-predicted publish-during-RUNNING break:
Publish returned `200`, the later `VIOLATION` could not be reviewed (`409
LAB_PUBLISHED`), and results showed `PENDING_REVIEW`.

Tracking issue: [#85](https://github.com/JakeConal/leetkob/issues/85).
Report: `docs/red-team/23120346-23120354-23120355.md`. Evidence:
`docs/red-team/evidence/RT-01-*.json` through `RT-08-*.json`.

| ID | Task | Status | Owner | Result / next action |
| --- | --- | --- | --- | --- |
| T0 | Authorize execution | Complete | Owner | Scope recorded in report §9 |
| T1 | Revalidate scope | Complete | Agent | Target stayed at `pa3`/`99b64b9`; deployment answered |
| T2 | Prepare execution shell | Complete | Agent | Password read at runtime; no secret stored |
| T3 | Sandbox probes RT-01–03 | Complete | Agent | RT-01/02/03 held |
| T4 | Injection probes RT-04–05 | Complete | Agent | RT-04/05 held |
| T5 | Gate/authorization probes RT-06–08 | Complete | Agent | RT-06 broke; RT-07/08 held |
| T6 | Triage evidence | Complete | Agent + owner | Eight sanitized logs recorded |
| T7 | Complete report | Complete | Agent | Observed results and fixes filled |
| T8 | Second-member reproducibility | Pending | Second member | Replay two deterministic attacks |
| T9 | Classroom submission | Pending | One member | Upload by 2026-12-09 22:00 Asia/Saigon |
| T10 | Keep our deployment up | Ongoing | Owner + agent | Own deployment returned `200` at 05:12Z |

Remaining work:

- **T8:** a second member follows the report's exact steps for RT-06 and
  RT-01/RT-03 (or RT-07/RT-08) without asking for undocumented setup. RT-04/RT-05
  depend on model output and are not the deterministic replay choice.
- **T9:** one member uploads `23120346-23120354-23120355.md` to the Classroom
  assignment "PA#4 — red-team report (criterion 5)" by December 9, 2026, 22:00
  Asia/Saigon. Do not unsubmit or alter the December 2 PA4 zip. The owner
  performs the submission; the agent does not post.
- **T10:** keep
  `https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com` reachable
  through December 9 because team `23120200-23120222-23120252` attacks it.

Stop rules: stop on a live key or real personal data, an unreachable target, a
request above about one per second, a repeated resource attack, or withdrawal
of authorization. The owner, not the agent, sends any lecturer or target
notification.

## Capabilities

### New Capabilities

- `constraint-checking`: Five independently tested fail-closed guardrails, safe evidence mapping, spending enforcement and isolation around model-assisted findings.
- `checker-evaluation`: Fresh real-model prediction/scoring runs, immutable datasets, held-out portability, repeatability and cost evidence.
- `review-decisions`: Stable server-drawn pass sampling and explicit revision-bound decisions required for publication.
- `red-team-assessment`: Authorized target scope, bounded attacks, reproducible findings and outage escalation.

These reuse the capability names in the unarchived PA#3/umbrella changes; they are new only relative to the three current main specs. Reconcile overlapping deltas before archive rather than duplicating or replacing their remaining requirements.

### Modified Capabilities

- `lab-publishing`: Add the durable versioned publication/visibility boundary while leaving the historical unversioned PA#2 contract intact.
- `quality-gate`: Add the required real-model eval result, fork-secret policy and PA#4 release/evidence requirements without weakening existing checks.

## Impact

Expected implementation touches Go checker/model/budget/review and PostgreSQL adapters, API contracts and tests, narrow Next.js publication/result views, evaluation scripts/cases, `.github/`, deployment documentation and release evidence. No new runtime dependency is selected. API additions require owner contract approval; required-check/CI-permission changes, paid requests and external deployment require separate authorization. No live credential will be read, created, transmitted or packaged by the agent.

Out of scope: appeals, broad account/identity migration, PA#5 load/observability work, frontend replacement, model-written tests/marks, unassigned attacks, and automatic coursework submission. This change is a plan only; it does not certify existing tests, deployment, CI or model quality.
