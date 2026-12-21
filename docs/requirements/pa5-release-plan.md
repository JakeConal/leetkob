# PA#5 release decision and bounded verification plan

> **21 December update.** The hand-in retains `pa5` at `7786b4d`. See the [release checks and recording](../evidence/pa5-acceptance/2026-12-21.md). The December 15 document below records the earlier assessment and alternatives.

Prepared December 15, 2026 for [issue #94](https://github.com/JakeConal/leetkob/issues/94), tasks 4.3–4.4 and 6.2–6.6. This is a concrete proposal, not authorization or execution evidence. Local pinned-toolchain/container verification remains incomplete after network failures. Do not execute the live phase before that gap and the owner gates are resolved.

## Exact revisions and requested decision

- **Current public/tagged release:** `7786b4dc0fe3719bfe101d5fc580969223755315`, confirmed by public `/version` on December 15 at `13:07:58Z`.
- **Proposed corrected candidate:** `88e2194b29ebf98297a7c12a1f5aec404e7bba2f`. It includes the runtime fixes `6afbd45` and `dce5534`, merged planning PR #95 and the corrected root release documentation/acceptance audit. The later commit containing this execution plan is documentation-only; it does not alter the proposed candidate.
- **Runtime source:** identical to `80e47b58f5f192a4f8c859e26552333bd2a7658c`; the difference from the public tag is enumerated in [the acceptance audit](../evidence/pa5-acceptance/2026-12-15.md).
- **Owner decision needed:** retain the current `pa5` revision and its explicit limitations, or authorize replacement of the existing public tag and deployment of the proposed candidate before December 23 at 22:00 Asia/Saigon. No branch name is an acceptable substitute for the chosen full SHA. This plan does not move the tag.

## Prerequisites before a live run

1. Run the documented root checks and focused publication/appeal, operations/SLO, recovery, sandbox and browser/smoke coverage on the candidate with the pinned tools, disposable data and `MODEL_OFF=1`. Verify no required PostgreSQL or isolation coverage was skipped; retain exact results. Existing unit/contract tests must use fake models.
2. Present any remaining test failure with its reproducer. Repair and rerun it before requesting a release decision. Contract/dependency or CI/protection changes need their own approval.
3. If replacement is selected, obtain explicit approval for tag replacement and deployment to the existing host. Use [PA5.md](../../PA5.md) and existing deployment/recovery runbooks; do not add cloud resources or change caps, network access or sandbox controls.
4. Have the operator retain a verified backup and record the current images/Compose configuration privately. Confirm that rollback can restore the current public SHA `7786b4d`, preserving volumes and audit history. The older `b8d19ea` rollback example in PA5.md is historical; do not assume it identifies the currently deployed image manifest.
5. Provision/validate marking accounts through the existing owner-managed procedure without revealing credential values to the agent, Git, issue, logs or video. Keep walkthrough and load classes separate; the observer remains read-only and classless.

## One bounded public verification phase

**Public origin:** `https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com`.

**Proposed authorization scope:** the selected deployment/tag action (if any), one six-step walkthrough with two students, observer trace/metrics/alert inspection, and one 80-student load burst. Existing policy stays USD **0.25 per lab**, **160 calls per lab**, **1,000 calls per UTC day**, with the existing NVIDIA NIM model. The operator must verify remaining daily allowance before dispatch. A zero developer-tier price is not permission to exceed these limits or omit unknown usage. A rerun requires a new bounded decision, not unlimited retry authorization.

Use the existing `load/Dockerfile` and the exact command in PA5.md, with no bind mounts and only the public base URL and privately injected marking configuration. All 80 distinct students submit once to one lab within ten seconds. Stop within the examiner's 15-minute ceiling; retain partial output if anything fails. Do not disable the sandbox or hide refusals, 5xx, duplicates, timeouts, rate limits or cap-induced unsure results.

Required observations:

- Full `/version` hashes before and after, agreeing with the selected tag; UTC times and chosen SHA in every new artifact.
- Six-step FAQ-compliant walkthrough, including early/cross-student refusal, private pre-publication feedback, all required reviews and reasoned rejection/acceptance on separate deductions.
- One new submission's complete safe trace across HTTP, queues, judge, isolated rules, each actual model attempt and stored verdict; matching structured logs and read-only dashboard access.
- Existing real alert history matched to logs. Do not manufacture a new firing event or change the SLO to conceal a miss.
- Full load output: admissions, final judge outcomes, failures/statuses, duplicates, p50/p95, both queue drains and measured model usage/cost; dashboard screenshot taken during this same run; first bottleneck and its linked change. Preserve older runs unchanged.

## Recording, packaging and retention

After the final selected `pa5` tag exists, capture one continuous public six-step recording of at most ten minutes. Verify that its actual link is accessible and its time/revision identifiable. Keep sign-in secrets and session material outside the recording. A replacement tag invalidates the timing of any earlier recording, requiring recapture.

Finalize the six-row self-assessment only against the selected release and actual evidence. The present 94-point claim is historical. The owner validates private `ACCESS.md` and creates `23120045-23120124-23120175_<total>.zip`, including `.git` and required files, without committing the access file or any real model credential. The agent does not open private credentials or submit coursework.

Keep the exact selected release up through **December 30, 2026, 22:00 Asia/Saigon**. Record availability and recovery honestly. A rollback to another SHA or a fix deployed after the submission deadline is not evidence of a compliant marking version. Late factors, fallback scoring and honesty adjustments are listed in [the acceptance matrix](acceptance-matrix.md#pa5-published-rubric-and-release-acceptance).
