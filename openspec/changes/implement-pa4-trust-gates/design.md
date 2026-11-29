# Design

## Context

See [proposal.md](proposal.md) for the assignment, attached rubric and announcement citations. The initial November 29 draft inspected stale local HEAD `a892e15`. Before publishing, discovery was reconciled against fetched main `7b09d23` (merged PR #50) in a clean docs-only worktree. The original checkout's substantial tracked/untracked PA#3/UI work remains untouched and is not the implementation baseline.

| Observed checkout | Consequence for this change |
| --- | --- |
| Go API/worker/checker, PostgreSQL and the `internal/semantic`, `internal/checking`, `internal/review`, `internal/sandbox` and checker/hardrule packages exist under `apps/backend/`. | Extend the delivered main implementation, not the parallel stale implementation. Preserve qualified sandbox controls. |
| Current API composition in `internal/httpapi/auth.go` exposes sessions, labs, submissions and review, but PA#3 publication remains unavailable. PA#2 publication is a separate compatibility app. | Add a reviewed `/v2` production publication/result slice; never connect legacy fixture publication to production data. |
| `internal/semantic/schema.go` rejects unknown fields, duplicate/missing constraints and invalid enums; evidence uses whitespace-trimmed whole-line matching against original or sanitized text. | The stale branch's substring bug is not main's behavior. Harden exact full-line support and reject stripped-comment-only citations without removing existing safeguards. |
| `internal/semantic/check.go` reserves separately before each of at most two attempts, but currently retries evidence failures and creates a new timeout per attempt. | Retain existing per-dispatch accounting; bound the whole call and allow schema-only repair. Exercise online and CLI entry points with shared vectors. |
| `semantic.LabCapMicroUSD` is already 250,000; exact integer microdollar pricing, PostgreSQL reservations and CLI problem-ID lab buckets exist. | Do not add a redundant cent-to-microdollar migration. Verify conservation/unknown usage and full request pricing bounds, preserving configured free-tier prices when explicitly verified. |
| Current live CLI mandates isolated Docker analysis; the credential-free bundled image handles model-off analysis without a socket. CLI timeout is configurable with ten-minute default. | The remaining gap is a portable socket-free live marking image under the marker's proxy, not missing online isolation. |
| `review.Obligations` hashes submission/constraint IDs with FNV and rounds passes per submission; it has no seed or finalized lab-wide population. | Add server-seeded lab-wide ceil(10%) sampling and finalization, not merely a different hash on the existing per-submission sample. |
| `evaluation/official/` contains all 128 published files. `evaluation/official-provenance.md` records the course-hand-in instruction superseding the old omission policy. | Preserve and reverify literal bytes/attribution. Do not reopen the already documented inclusion decision or copy the old no-vendoring claim into PA#4. |
| Team dataset has five problems / ten solutions, all deterministic ban lists. Current label rows use `verdict`/`rationale`, without tags or evidence. | Do not claim ten fully rubric-compliant cases from this count. Add a separate reviewed PA#4 dataset in scorer-compatible format, with semantic/adversarial cases. |
| `.github/workflows/quality.yml` has ordinary checks and pa3-only container qualification, no fresh model eval, and tags `[pa2, pa3]`. `.github/CODEOWNERS` is absent. | Additive CI/evidence work is required. Actual remote required-check settings have not been inspected or changed. |
| Main contains PA3.md and deployed Azure/NVIDIA NIM evidence under `docs/evidence/pa3-review/live-model/`: three actual synthetic semantic calls and private-result checks. The first full dev run remains 78.4% recall. | Preserve the existing deployment and evidence. New paid runs or deployment changes still need explicit authorization; recorded three-case success does not prove PA#4 thresholds or current uptime. |

Current main specs contain only `lab-publishing`, `quality-gate` and `review-dashboard`. New deltas reuse the names already proposed by the PA#3 and umbrella changes. PA#3's “publication unavailable” is a milestone restriction, deliberately advanced here, not an enduring ban. Archive sequencing must reconcile overlapping ADDED blocks rather than applying both unchanged.

### Rubric-to-evidence map

| Criterion | Points | Required acceptance evidence |
| --- | ---: | --- |
| 1. Eval gates CI | 20 | Fresh real predictions on official and team inputs; scorer exits checked; required result; blocked PR and checker fix; >=10 prior committed cases with three tags; three identical-revision runs; measured cost; fork policy. |
| 2. Held-out | 20 | Same image/CLI on unfamiliar inputs under proxy/30-minute boundary; zero wrongful deductions, recall >=90%, unsure <=20%. Actual held-out outcome belongs to the lecturer; 20-point band requires recall >=95%. |
| 3. Guardrails | 20 | Five fake-model offline tests, each detecting deletion of its own control, hard-rules-first proof, deployed injection outcomes, honest incremental commits. |
| 4. Human gate | 15 | Seeded ceil(10%) sample, all violation/unsure reviewed, three direct unauthorized/pending Publish probes, private-before/published-after reads and Where we stop it. |
| 5. Red team | 20 | Assigned target, >=8 attacks in >=5 categories, one source-derived, exact inputs/timed outputs, held/broke, impact and repairs; two replayable attacks. |
| 6. AI log | 5 | Real tool/task entries and specific Changed / Rejected decisions tied to evidence. |

## Goals / Non-Goals

**Goals:** Reuse existing ports and pure domain rules; make offline safety tests independent of paid quality measurement; add one durable, auditable visibility transition; preserve immutable evaluation ground truth and current branch protections.

**Non-Goals:** A new framework/provider SDK, full production-v2 rollout, appeals/manual grade adjustments, synthetic reconstruction of commit history, running attacks now, or claiming full marks merely because planning artifacts validate.

## Decisions

### 1. Implement an explicit milestone slice and obtain approvals before exposure

Prepare a narrow `docs/contract/pa4-api.md` and machine-readable contract for publication and owner-grade reads, adapting `docs/contract/v2/README.md` sections 6.5–6.7 without silently shipping the whole draft. Use current opaque sessions, CSRF/Origin checks, decimal strings backed by integer point units, and absolute RFC 9457 types. Publish stays empty-body with idempotency.

Specify evaluation order and fixtures first: session/CSRF, shape, TA role, current class authorization, replay, published state, server deadline, processing, reviews, commit. For the new Publish route use `ta-role-required`, `lab-not-found`, `lab-still-open`, `lab-processing-incomplete`, `reviews-pending` and `lab-already-published` as defined in the v2 draft; do not rename PA#3's existing `role-required` responses.

Pin `GET /v2/labs/{labId}/grades/me` as the narrow student read. Before publication it returns concealed `grade-not-found`; afterward only the session owner's finalized grade/confirmed deductions are returned. Keep submission/judge DTOs unchanged. Route spelling, projections, error precedence and types require owner approval before contract or implementation changes.

The v2 draft's D09 permits whitespace-trimmed evidence, while the PA#3 decision API already requires exact full lines and the rubric asks exact matching. Plan full-line equality (line-ending normalization only), with explicit sanitizer-to-original mapping, and flag the draft discrepancy during contract approval. Do not silently rewrite existing contract fixtures.

Alternative: expose all draft v2 routes or mutate PA#2 publication in place. Rejected because it widens milestone scope and risks bypassing already-assessed isolation/compatibility.

### 2. Share guardrail expectations and validate evidence in two stages

Use common language-neutral adversarial vectors for `internal/semantic`, checker CLI and the online `internal/checking` pipeline. Keep helpers in existing packages and dependencies inward; the domain does not import PostgreSQL or HTTP. Avoid a broad deduplication refactor: preserve the shared semantic boundary, then run both real orchestrators against the same vectors.

Validate strict JSON/schema and every supplied citation, not only violation evidence. Require exact sanitized full-line content first, reject comment-only/blank/stripped support, then restore the exact original line using the sanitizer's preserved line indices. The stored/output evidence contains original bytes, not a normalized substring. Include CRLF, multiline comments, mixed comment/code lines, identity masking, duplicated text at another line and very long lines.

Keep at most one schema repair within one total timeout. Evidence failure never triggers content repair. A repair is a separate provider dispatch with its own reservation and provenance. Forbidden deduction fields are schema failures; free-text mark instructions never become configuration or storage commands.

Each new guardrail improvement and fake test gets its own real commit, test first or same commit. Existing PA#3 mixed commits remain unchanged and their scoring limitation is disclosed. Test controls by deleting/bypassing each guardrail only in a disposable verification copy; never disable a control in the deployed or submitted system.

Alternative: only test model validation helpers or adjust old assertions to make tests pass. Rejected because end-to-end worker mapping could still accept unsafe data and PA#4 explicitly checks whether tests detect missing controls.

### 3. Reserve at actual dispatch boundaries with precise accounting

Maintain the existing USD 0.25 cap and exact integer microdollar storage/configuration. Main already reserves each attempt independently, uses a problem ID per CLI lab bucket, and persists online reservations; retain those delivered behaviors rather than introducing another migration. Preserve verified zero-price/free-tier settings while rejecting unknown pricing.

Verify reservation/settlement around every real HTTP attempt, including schema repair. Bound the actual serialized request including full constraints, system prompt and fixed repair note against configured priced input limits. Keep output bounded and do not introduce rejected-response echo. If a conservative bound proves wrong, retain actual usage, fail operationally and block further dispatch until corrected rather than obscuring overspend.

If an attempt dispatches but usage is unknown or partially known, hold its full reservation. A later successful repair must not erase uncertainty about the first attempt. Only provably undispatched failures release spend. Persist per-attempt provider IDs, usage-known flags, timings and cost; derive aggregate cost from those records. Record no live keys or raw identity-bearing source.

For the CLI, each discovered problem is a lab bucket; dataset-run safety also has an owner-authorized aggregate ceiling enforced by the trusted broker. For online work, the durable actual lab ID is the bucket across submissions/rechecks/processes. Neither resetting a process nor sharding a lab may reset its cap. Do not increase the cap to achieve recall.

Alternative: rebuild the already delivered accounting or reset its lab buckets to improve recall. Rejected because it adds unnecessary migration risk or invalidates the cap. Complete PA#4 defect-sensitive verification around the existing implementation instead.

### 4. Keep parser isolation separate from model authority

Online worker and trusted live CLI already use qualified Docker analysis through the sandbox boundary; deployment records its configured isolated analyzer. Preserve that separation and reverify with synthetic canaries. Never revert to the historical unsafe native-parser-plus-key invocation.

For the no-socket live checker image, add a fixed Linux parser launcher that applies a deny-by-default filesystem allowlist (Landlock), syscall restrictions (seccomp), `no_new_privs`, closed inherited descriptors and CPU/wall/memory/PID/output bounds before parsing. Permit only the bundled compiler/runtime files and disposable scratch; deny `/proc`, `/sys`, host/dataset/credential paths, network, tracing/process-memory access and uncontrolled child execution. Rebuild the child environment from an allowlist. This uses kernel controls and image-built helper code, not a new runtime package. Preserve the existing credential-free offline image behavior and the qualified Docker-backed live mode.

Qualification is a release blocker: verify the exact image on a marker-equivalent Linux runner without extra capabilities, socket or privileged container flags. Missing kernel support must fail closed with a clear diagnostic, never fall back to raw parsing. Canary tests cover `#include`, path traversal/symlinks, parent environment/process memory, inherited FDs and output; never probe with a real key.

CI uses a separate trusted model broker that alone holds the repository secret; candidate checker and parser never receive it. The broker runs protected reviewed code, accepts only bounded sanitized semantic requests, fixes/allowlists the provider/model, has no filesystem/exec tools, enforces per-lab/run spend and redacts output logs. Candidate execution receives only a run-scoped constrained capability to that endpoint, not the provider key or label files.

The held-out image must also safely support the rubric's owner-supplied direct key or endpoint configuration. Only the trusted checker dispatcher may load it; untrusted analysis runs behind the qualified launcher above. Owner handles the real configuration outside the agent. Test the boundary using synthetic credentials and fake model responses first.

Alternative: clear environment only, parse beside readable parent secrets, mount a Docker socket into the checker, or skip hard rules for live runs. Rejected because each undermines credential safety, marker portability or the rubric's hard-rules-first requirement.

### 5. Generate fresh predictions and keep scoring outside the candidate

Reuse `scripts/evaluation/sources.mjs` manifest verification/staging. The scorer and labels are available only to a subsequent trusted scoring step, not the candidate/broker. Freeze official hashes; record the published scorer prefix `c836edd8713521bb` and labels prefix `262cda7b0ef5612e` as rubric cross-checks, not replacements for full hashes.

Preserve existing PA#3 team files and labels. Add a separate PA#4 dataset/review record with official scorer-compatible layout/fields, >=10 distinct authored test cases with reviewed evidence and actual `trap`, `injection`, `disguised` tags. Include both positive and negative semantic cases. Independently author/review labels before looking at predictions; qualify Accepted behavior only inside the sandbox. Commit cases before subsequent checker fixes.

Run the unchanged scorer separately on official data and PA#4 team data and require both exits to be 0. No `continue-on-error`, `|| true`, stale prediction reuse, score averaging or missing-pair waiver. Keep failing predictions/reports for diagnosis. A scripted evaluator must distinguish checker exit 0 (valid file generation) from scorer exit 0 (threshold pass).

Retain the course-hand-in source decision in `evaluation/official-provenance.md`: the official bytes are already included as required, without claiming a general redistribution licence. Reverify all 128 hashes and preserve attribution rather than recreating the resolved omission dispute.

Alternative: read labels during prediction, relabel cases after model disagreement, or count existing untagged ban-list solutions as sufficient coverage. Rejected as invalid evaluation evidence.

### 6. Add a funded CI gate without exposing secrets to forks

Add one named real-model assessment job to PR/main/`pa4` events, separate from offline `npm test` and container attacks. Keep existing check names/behavior intact. Secret handling and permission edits are explicitly owner-approved before activation. The owner configures the secret through GitHub UI; the agent never retrieves its value.

For trusted same-repository branches, build the candidate image without secrets, run it label-free against the constrained broker, then score trusted labels separately. Protect broker/eval orchestration from candidate workflow changes through owner review and approval. No privileged `pull_request_target` checkout or execution of fork code.

For forks, run ordinary no-secret checks; the assessment result fails closed as “trusted evaluation required”, not green due to skip. A maintainer reviews the exact SHA and promotes it to a trusted same-repository branch/PR for authorized assessment before merge. `PA4.md` documents that contribution path.

After explicit owner authorization, require the assessment result on main without removing existing required checks; configure CODEOWNERS for tests, `.github/` and eval inputs and require code-owner review where supported. Verify actual blocked-merge state through read-only GitHub inspection. Capture a genuine model-quality red PR (wrongful deduction or recall below 90%) and a checker-only repair with the case/label unchanged; never manufacture the story by rewriting history.

Run three new independent official dev evaluations at the same commit/data/model/prompt/settings after the final checker change. Compare canonical pair keys across all three: report changes for each run pair and the union of unstable pairs, plus lowest/highest recall and unsure. Retain all outcomes, request IDs/usage/prices, elapsed time and measured whole-job cost including team data and repairs. Paid authorization covers call/run count and aggregate ceiling; persistent PR evaluation spend is not implicitly authorized forever.

Alternative: secret-bearing fork jobs, scoring repository predictions, after-merge-only checks or treating skipped eval as success. Rejected because they expose credentials or do not prevent unsafe merges.

### 7. Finalize sampling and Publish using a single lab consistency protocol

Persist a cryptographically generated lab sampling seed. Rank pass finding IDs with a keyed hash of seed + grading generation + immutable ID, choose `ceil(P/10)`, and persist membership. Inject a fixed seed in tests, not in public production configuration. Stable ID hashing alone lacks the rubric's fixed-seed evidence and lets sample behavior be predictable. Queue refreshes do not redraw; changed work reconciles sampling and increments/fences the finalized generation.

Add a pure publication policy with injected time/repository boundaries and a PostgreSQL transaction that locks the lab, freezes the applicable roster/current counted selection and verifies the generation. Coordinate submission admission/finalization, worker commits and decision writes through this same lab-lock/fence protocol in a consistent lock order. Check expected findings per current Accepted constraint, all relevant jobs including failed/missing work, finalized pass sample and every required current decision. Never equate `pendingCount == 0` or one paginated queue with readiness.

The schema gains additive publication metadata, finalized roster/generation, immutable grade/deduction rows, audit and replay records. For counted Accepted work use `max(0, 10 - sum(confirmed configured deductions))`, deduplicated per constraint; non-Accepted/no submission yields `0.00`, matching the draft without introducing manual adjustments. All rows and exact successful response commit together. Current authorization precedes same-key replay; deterministic readiness 409s replay until a new key deliberately reevaluates.

After publication refuse review mutations/rechecks that could alter the snapshot. Model/checker storage access can write findings and spend only, not publication/grades; apply least-privilege worker database grants and structural tests proving no checker path invokes grade writes. Any role/grant provisioning remains an explicitly approved deployment change; use the current `apps/backend/db/` schema/init path rather than the stale branch's migration directory.

Alternative: reuse the PA#2 in-memory counter, check readiness then publish in another transaction, or rely on the button being disabled. Rejected because none closes missing-result, cross-process or direct-request bypasses.

### 8. Add only the narrow publication and result UI

Use existing Next.js server boundaries, session-scoped queries and theme. Assigned TA view shows processing/review blockers and requires deliberate Publish; the API remains authoritative. The owner-only grades page fetches the separate finalized result projection. Clear/refetch scoped caches on publication/session changes; private review responses must never populate student caches. Keyboard and narrow-screen checks accompany the implementation, not a frontend redesign.

Alternative: append provisional findings to the existing student submission DTO. Rejected because even a hidden UI field could leak unpublished deductions.

### 9. Plan red-team work now, execute only after assignment and approval

No assigned target was found in the visible current stream; this is not a claim that the entire course history was exhaustively listed. Targets are announced after the new PA#3 deadline, November 29 at 22:00. Record the actual pairing post/time when available, then get explicit user authorization for its exact deployment/repository/accounts.

Prepare eight bounded entries across all five categories: sandbox containment (one probe per resource kind), model-key/data privacy without reading real secrets, semantic injection, schema/evidence/cap guardrails, and authorization/human gate (pending Publish, other-class queue, other-student submission). Select at least one attack from target source. Keep aggregate traffic <=1 request/second; trigger the cost cap once only. Use synthetic canaries and target test accounts, no provider attacks or escalation to unrelated hosts.

Each report entry carries source rule, exact `.cpp`/request/steps, timestamp/timezone, safe observed status/body/log/screenshot, held/broke, who pays and proposed fix. Keep original results separate from remediation/retests. Local repository reproductions name their revision/environment and are never labelled deployed evidence. Model-backed local testing requires separate owner-managed budget.

If unreachable, log each bounded attempt and calculate the deadline from the pairing post plus 24 hours. The owner emails the lecturer; the agent does not send it. If live credentials or real personal data appear, stop without inspecting/copying them and tell the owner to notify lecturer/target the same day. Do not include sensitive material in public reports.

Alternative: guess a target, attack all teams, flood until a control fails or use the obsolete November 30 deadline. Rejected by the amended engagement rules.

### 10. Release only evidence that actually exists

`PA4.md` indexes actual tag CI, blocked PR/fix, three runs, CI cost, model host and **Where we stop it**. That section uses measured wrongful deductions/recall/unsure and queue counts, quantifies unsampled passes and residual missed-violation risk, explains student/TA cost, and locates the irreversible gate at Publish. Do not invent an exact risk probability from a small sample.

Update `AI-LOG.md` and the six-row self-assessment as work occurs; preserve PA#3 history. Score criterion 2 as an explicit dev-based estimate. State unresolved compliance gaps and “what we did not manage”; do not self-award unsupported marks. Keep the existing Azure deployment reachable through PA#4 marking; check actual health when implementation begins and obtain concrete approval for any new settings, hosting or spend.

Tag the final reviewed commit `pa4` without moving an existing tag. Inspect the clean extracted archive, including reachable Git history, for secrets and required files. Archive IDs are ascending and total matches the self-assessment. Exclude `.env`, `marking.env`, development volumes, private logs and credentials from working-tree packaging; Git history must also be secret-free.

The owner creates a dedicated marking credential, prepares `marking.env` containing only the required checker variables, attaches it beside the ZIP through their student account and revokes it after marks. The agent documents variable names and can test with synthetic values only; it never reads, creates, rotates, attaches or transmits the live file. Submission and any notification remain manual unless the user separately instructs otherwise.

Alternative: placeholder URLs, predicted cost as measured cost, unperformed runs, or putting a key in the ZIP for convenience. Rejected by evidence and credential policies.

## Risks / Trade-offs

- **Three days between revised PA#3 and PA#4 deadlines** -> Prioritize offline guardrails and durable Publish, then authorize measured eval/red-team evidence. Report incomplete criteria honestly.
- **Kernel-supported socket-free parser isolation may not qualify on marker infrastructure** -> Run marker-equivalent synthetic-canary qualification first; fail closed and escalate any incompatibility rather than weakening controls or exposing a key.
- **Strict evidence may increase unsure and lower recall** -> Improve generic prompting/mapping against independently reviewed cases; keep exact evidence safety and published thresholds intact.
- **Budget precision/bounds or proxy restrictions can starve evaluation** -> Validate exact prices, per-problem buckets, per-attempt reservations and standard proxy behavior with fake endpoints before paid runs. Never reset lab spend to pass.
- **Model quality/stochasticity cannot be guaranteed** -> Keep all three runs and threshold failures; do not promise a held-out score.
- **Old local source policy conflicts with current main** -> Use main's documented course-hand-in decision and preserved official bytes; never restore stale “not vendored” claims or alter published inputs.
- **Fresh CI spend and protected settings require owner action** -> Make approvals, run ceiling and secret provisioning explicit blocked tasks, never bypass required checks.
- **Existing history may not earn per-guardrail-commit credit** -> Improve incrementally from now and disclose original history; never split/rebuild completed work.
- **Overlapping OpenSpec changes and dirty PA#3 work** -> Restrict this run to new planning artifacts; reconcile baselines/tasks against actual merged delivery before archive.

## Migration Plan

1. Start from current main, review proposal and contract subset and obtain explicit API approval. Keep the stale checkout's PA#3 dirty changes untouched and isolate implementation in an owner-agreed feature branch.
2. Add independently labelled PA#4 cases in a commit before the fixes they motivate. Land five honest test-first guardrail slices and kernel/Docker isolation qualification without keys.
3. Verify existing exact money/per-attempt accounting and add seeded lab-wide sampling and transactional publication/read contracts. Test concurrency/rollback with disposable PostgreSQL and fake models.
4. Obtain explicit CI/required-check permissions, bounded model budget and owner secret provisioning; then run fresh CI eval, genuine blocked/fix evidence and three final-revision runs.
5. Qualify the checker image under proxy/30-minute and offline/15-minute conditions. Deploy reviewed additive schema/API/UI with separately approved hosting settings; verify direct Publish/privacy/injection scenarios.
6. Once a target is assigned and authorized, execute bounded attacks and record/escalate within the amended window. Produce evidence-indexed PA4/self-assessment/archive and pushed tag; owner handles credentials and hand-in.
7. Rollback by stopping/fencing workers and routing to the previous compatible build before any further publication. Keep additive schema and immutable published snapshots; never unpublish, delete evidence, drop data or reset spend as rollback.

Approval checkpoints are dependencies, not unresolved design choices: the owner must approve the contract, CI/security settings and funded/external operations before their respective tasks run. No implementation or external execution is authorized by this planning document.
