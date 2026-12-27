# Design

## Context

The [proposal](proposal.md) covers one assessment across the Next.js live screens, Go API, PostgreSQL, workers, isolated checker and CI. PA#5 remains the deployment baseline through the marking window. The December 22 review used local `3510b53`, public main `b19303c` and tag `pa5` at `7786b4d`. None of these is declared as the final PA#6 demo commit.

## Goals / Non-Goals

- Give each rubric row an evidence location, a reproducible observation and a clearly stated gap where relevant.
- Keep the PA#5 report and historical measurements intact. Reuse [publication](../../specs/lab-publishing/spec.md), [grades](../../specs/grading-and-appeals/spec.md), [operations](../../specs/service-operations/spec.md) and [quality](../../specs/quality-gate/spec.md) requirements.
- Exclude a new load test, a new video, slides and external deployment. F7 includes the approved lab authoring and review changes.

## Decisions

### 1. Keep one evidence map

[PA6.md](../../PA6.md) records weights, implementation, evidence and uncertainty. [Plans](../../../plans/pa6-final-demo/plan.md) group the work by dependency. Keeping scores in the official PDF avoids maintaining a second grade sheet. Only the final build is graded Full, Partial or None. Workflow rows follow their own bands.

The [offline E2E runner](../../../scripts/pa6/run.mjs) owns a disposable Compose project. Six isolated Chromium contexts sign in from the web app. Use [page controls](../../../scripts/pa6/ui.mjs) for every successful business action, from the TA's file imports to both appeal decisions. Use [same-session HTTP checks](../../../scripts/pa6/flow.mjs) for forbidden writes, concealed reads, saved state and replay with the UI's own idempotency key. Do not mock responses or override the clock. Use UTC in the browsers and round the deadline up to a full minute to match the TA form. Stop only the project worker for Q1. Drain both CLI output streams before waiting for exit, keeping the shared output cap and deadline active. The [regression test](../../../apps/backend/internal/sandbox/attach_test.go) uses a trusted delayed writer.

The [rehearsal](../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#demo-accounts) uses the same isolated runner with a [separate seed](../../../scripts/pa6/demo.compose.yaml). The ordinary E2E seed includes labs and the PA#5 directory includes a load cohort. A fresh project needs only five catalog users plus a classless observer. Keep the random login handoff inside the temporary volume and a short-lived private directory. The [file exporter](../../../scripts/pa6/files.mjs) runs independently of Docker and copies only named public examples. Local checks cannot certify deployment access.

The [API checks](../../../scripts/pa6/api-checks.mjs) exercise real refusals through the six existing demo sessions. [The browser runner](../../../scripts/pa6/check-browser.mjs) observes the assigned TA's latest lab creation and verifies the open lab and server identity before requests. Signed requests stay in their own tab. Publish reports the same 403 for a bad CSRF proof and the wrong role. H3 first checks the student's proof through the appeal route, which distinguishes those errors. H2 requires exclusive use of the demo lab because the pending count can change between the check and Publish. See the [operator sequence](../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#api-checks).

The [worker checks](../../../scripts/pa6/worker-checks.mjs) remember the latest 202 per student in the new lab. A replacement receipt invalidates Q1 progress. The student reads the stored verdict, the observer reads diagnostics and the TA compares source with the fixed public example inside the tab. Only the comparison result and finding metadata leave the review page. [Trace checks](../../../scripts/pa6/trace-checks.mjs) use the judge queue to select the original POST and verify parent links, attempts, successful stores and matching logs. A separate HTTP read cannot repair a missing span. A provider label cannot establish the configured endpoint. Pair the trace with the host preflight and the worker log for constraint IDs.

Only the [disposable runner](../../../scripts/pa6/run.mjs) passes a [worker controller](../../../scripts/pa6/local-worker.mjs). Stop and start the exact container discovered in its random project. Starting the Compose service can rerun one-shot dependencies including the seed. Compare the queued job to the stored verdict and test counts using fixed local queries. The live runner receives no controller. See the [rehearsal steps](../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#worker-checks).

The [browser regression suites](../../../scripts/LOCAL.md#browser-regression) share the workspace Playwright version and a local production web server. Their synthetic API responses exercise rendering, retry and session changes. Keep the fixture clocks inside the intended scenario and exercise real deadlines separately in Compose. PostgreSQL lab authoring uses the pinned repository dataset unless a verified copy is explicitly selected. A missing input or missing team label file fails its test when the required services are available.

### 2. Separate release, report and demonstration

Compare the deployed version and each checkout against a pushed commit. Record the PDF commit separately and tell the examiner which rows changed since submission. Use live sessions for admin, the assigned TA, two students and a TA from another class. This deployment also needs a separate classless observer to show F11. Use a fresh lab and a compliant solution plus an Accepted solution that breaks a constraint. Wait for the real deadline before isolating a pending-review refusal.

The [preflight](../../../scripts/pa6/preflight.mjs) checks a fixed HTTPS origin without credentials or redirects. Demo mode checks a clean HEAD against fetched origin refs and the deployed SHA. The separate `--pa5` mode pins the published release during marking. Both modes verify page titles and anonymous API denials. The optional `--host` probes loopback health and reads selected Docker metadata and the result of a fixed worker configuration check. Keep host access out of CI. [Fixture tests](../../../scripts/pa6/preflight.test.mjs) cover failure paths without a live worker or provider. Follow the [runbook](../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#preflight) to collect the remaining live evidence.

### Release and recovery

The [operator guide](../../../deploy/PA6.md) separates switching images from recovering data. The PA#5 and candidate schemas match at the tested revision. Keep both image sets, the original database, the Caddy volumes and the external DeepSeek override. Preserve the worker’s fixed analyzer and sandbox image IDs before retagging. The [recovery drill](../../../deploy/pa6-recovery.sh) checks an isolated PostgreSQL restore and a round trip through both API versions. A later schema or Compose change requires a fresh compatibility review. See [local evidence and outstanding host checks](../../../plans/pa6-final-demo/phase-04-demo-rehearsal.md#release-pa6).

### 3. Distinguish CI configuration from executed evidence

[Main run 51001390333](https://github.com/JakeConal/leetkob/actions/runs/51001390333) on `b1e3f37` passed Test and skipped the dedicated sandbox and real-model jobs. The [F10 workflow](../../../.github/workflows/quality.yml) now runs [team scoring](../../../scripts/evaluation/team-eval.mjs) in Test and before [dev scoring](../../../scripts/evaluation/real-eval.mjs) in Real model assessment (trusted). The same candidate image runs twice in the latter job. A team failure prevents paid work. The team cases contain only hard rules, so running them offline adds no model calls. The required Test job now also runs [dev replay](../../../scripts/evaluation/dev-replay.mjs) with the same image used for the team cases. A pinned Node container has only loopback. The candidate shares that network namespace and mounts only inputs and its own output. The fixture returns normalized semantic findings for exact prompt hashes from the recorded Gemini run. Both logs must cover all 47 requests exactly once. The original scorer evaluates fresh predictions. The offline artifact contains separate summaries and makes no claim about current Gemini behavior.

For the paid PR job use the trusted base revision for both drivers, labels and scorer. The temporary adapter assigns sorted per-problem solution IDs, translates the original verdicts and adds independently identified evidence lines. It stages a second, label-free tree for the sandbox. Each dataset keeps separate predictions and a summary. The original scorer can count a missing prediction as unsure and still pass, so both drivers additionally require zero missing rows. See [local results and pending evidence](../../../plans/pa6-final-demo/phase-01-build-audit.md#f10).

The [CI provider configuration](../../../evaluation/README.md#gemini-configuration-for-ci-only) binds the Gemini-specific Actions secret to Google's chat endpoint and `gemini-3.1-flash-lite` in the same trusted step. A missing secret fails before the broker starts. Earlier NVIDIA workflows retain their original variables. The deployed DeepSeek worker stays independent. Offline adapter checks establish request compatibility only. [Manual assessment](../../../evaluation/README.md#one-approved-f10-run-on-main) requires approval, the exact main SHA and a fresh dispatch. This lets the team establish evidence on a reviewed merge without enabling paid calls on other PRs. On the initial PR the trusted base lacks the new team driver. Land the driver under the existing automatic pause, then use the merged commit for both checkouts. Never substitute a candidate script for a missing trusted file.

The driver rejects logs without a completed broker response for this run, lab and model. Gemini uses the conservative rates, bounds and pacing of the verified retest, preserves stricter limits and retains failed reservations. The accounting ceiling is independent of whether the provider project is on a free tier.

[December 24 evidence](../../../docs/evidence/pa6-gemini/2026-12-24-main/README.md) covers required Test and one approved Gemini dispatch on `89a3686`. Both datasets passed independently. All 102 dev verdicts agreed, while nine evidence selections differed. The fixture still uses the December 23 record.

The [verified main run](../../../docs/evidence/pa6-gemini/2026-12-22-main/README.md) used `ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18` after PR #99. Both scores passed independently. The manual assessment is the live evidence. The automatic PR and push runs kept their existing pause.

### F1 · Class membership and account changes

Use the complete class list returned by `/v2/auth/me` to decide whether to show authoring and invitation controls. Keep the existing student restrictions and administrator inspection rights. PostgreSQL remains authoritative on every request. Compare the unrelated TA's lab and queue responses to unknown IDs, then remove membership and repeat with the original TA's active session.

Clearing TanStack Query alone leaves React form state mounted. Key the workspace by the session change counter. Preserve the verification and invitation entry pages because they consume a one-use URL fragment before sign-in. Test both the grade table and the appeal card before verifying that neither retains the prior student's reason.

The owner approved four class-independent administrator reads in [the v2 contract](../../../docs/contract/v2/README.md). They cover lab detail, the review queue, the submission list and individual judge status. The review queue already contains source for findings. Keep that projection separate from safe judge fields and the standalone source download. Test the denied submission with the worker stopped and compare the two receipts before restarting it.

### F2 · Verify exactly what the TA creates

Use the existing JSON import formats and let the assigned TA adjust the deduction for each rule before creation. Accept a decimal comma or point in the editor. Send JSON numbers, using the existing hundredths decoder at the API boundary. Reject quoted numbers and check the upper bound before multiplying by 100. The checker continues to classify the saved text.

Each file selection supersedes its predecessor. Discard stale asynchronous reads and block submission while reading or after an invalid replacement. Keep the last serialized request and key in the mounted form only. When the response is lost, retry the identical content with that key. A changed request gets a new key. Match the lab ID shape, class and title before offering the link. After leaving the form, check the class list before resubmitting.

Read the database to confirm that hidden cases were actually saved. Use separate TA and student reads to verify that only sample cases, the statement, schedule, model notice and intended rules are visible. The F2 exercise ends before judging and makes no provider request.

### F3 · Recover one submission and follow its verdict

Keep the unconfirmed source and idempotency key in memory within the mounted session, student and lab. A lost response can follow a successful commit. Retry identical code with its original key. Use a fresh key for changed code or an intentional submission after confirmation. After a reload, check history before submitting again. Drafts never carry request keys.

Check the receipt against the lab and the status against the submission and embedded lab. Require a verdict only in the judged state. Poll the result and open history while work remains, honor Retry-After on throttled reads and stop on terminal results. A short judging interval can fall between polls. Observe it inside the [PostgreSQL test](../../../apps/backend/internal/adapters/postgres/jobs_integration_test.go).

For Q1, stop the worker **before** enqueueing. Count attempts, executions and stored results after restart. If a lease expires during execution, another worker can retry. The stale attempt cannot commit a second verdict. Keep that recovery case distinct from Q1.

### F4 · Verify each sandbox control

Run the existing full Go sandbox suite without test caching in a separate Linux Docker job on PRs, main and the pa3 tag. The job runs in parallel with Test. Keep the original controller, attack fixtures, negative controls, checker image tests and parser canaries. Model credentials are absent. No branch protection setting changes.

Use structured Go events for the isolated compile/run smoke test and all nine controls. The [reporter](../../../scripts/evaluation/sandbox-report.mjs) rejects a missing case even if the package passed. A skip, failure, duplicate or truncated stream also fails. Shell pipefail preserves Go failures. The job summary and artifact expose test names, fixture names and durations without raw output. Retain the main push report because a PR SHA may identify a synthetic merge.

The [main report](../../../docs/evidence/pa6-sandbox/2026-12-22-main/README.md) records all nine controls and the isolated compile/run check on `c763f870f0c458906bd7f32ab22f618b01cb2b5e`. The PR artifact uses its own synthetic merge SHA. Neither report identifies the deployed VM.

### F5 · Separate library calls from iterator operations

The analyzer follows the first include path to a declaration. With `<algorithm>` included first, an implicit range-for dereference can resolve to a standard library iterator operator under that header. Exclude resolved overload operators from the C++17 algorithm header rule. Keep explicit bans on named functions, including swap, independent. Compare two accepted programs on the same input and require the library call's original line as the only evidence for each ban.

Log the ordered IDs decided by the checker at `check.hard_rules`. Derive each `model.call` or `model.offline` list from the sanitized batch sent for initial evaluation and repair. Log only valid ID lists within the lab limit. Keep the field out of stored spans and HTTP responses. Confirm `check.store` succeeded before interpreting a missing model event. A refused reservation, an interrupted check or a missing trace alone cannot prove D1.

### F6 · Verify the data sent and the findings retained

Run the existing sanitizer before reservation. Match known display names and user IDs literally with Unicode case folding. Mask address-shaped tokens in the statement, constraint text and program without granting workers access to the email column. An identity collision in a constraint ID must stop dispatch. This covers known values and ordinary addresses, not arbitrary aliases or encodings.

Replace block comments with whitespace to keep C++ tokens apart. Preserve literals and derive physical line numbering from the original file, including a final comment without a newline. A blank or comment-only sanitized line cannot support a violation. Validate the line number and text and restore the original line for the TA.

Use the [isolated submission test](../../../apps/backend/internal/adapters/postgres/semantic_submission_test.go) to check both HTTP bodies with an in-process transport. An invented grade and deduction trigger one fixed repair. Results arrive out of order. Check the stored ID, verdict, review obligation, evidence and original TA amount. Separately use a single SHA-confirmed main assessment to establish provider execution. The official evaluation is independent of the deployed worker and TA queue.

### F7 · Enforce a smaller lab budget before dispatch

The TA enters USD with up to six fractional digits. Convert the digits directly to integer micro-USD. The [lab contract](../../../docs/contract/pa3-openapi.json) accepts optional `limits.budgetCapMicros` from 1 through 250000 at creation. Omission preserves the existing ceiling. The assigned TA sees the stored value on refresh. Student and admin lab reads omit the field at the database projection. Existing observer telemetry remains separate.

Use the existing lab row lock and ledger for every attempt. If the initial reservation exceeds the remaining allowance, return `budget-exhausted` without dispatch. A failed repair reservation retains the original schema or evidence reason. The review queue explains each code and keeps the TA deduction. [Integration tests](../../../apps/backend/internal/httpapi/guardrails_integration_test.go) use the injection fixture with simulated judge and analyzer outputs. A live rehearsal on the selected deployment is still required.

### F8 · Separate mandatory reviews from other findings

The [server](../../../apps/backend/internal/adapters/postgres/findings.go) persists a random seed and reconciles the rounded-up 10% pass sample across the current counted AC population. Every violation and unsure requires a decision. The [queue](../../../apps/web/components/live/review-queue.tsx) defaults to required rows. Other passes remain available for inspection. Counts on loaded pages are labelled separately from the server's lab-wide pending count. Cursor pages share a single query so a decision or conflict refreshes every loaded page.

The Publish handler authenticates before calling storage. After acquiring the lab lock, the [transaction](../../../apps/backend/internal/adapters/postgres/publication.go) checks and locks the actor role and current membership before any replay or new publication. The server checks the deadline, counted work, final sample and explicit decisions before committing grades. The [HTTP test](../../../apps/backend/internal/adapters/postgres/review_gate_route_integration_test.go) checks that the student's grade remains concealed after the last decision until the assigned TA publishes.

### F9 · Keep the decision and effective grade consistent

Read the effective grade from the server. An accepted appeal removes only its deduction. Recomputing from the remaining deductions, applying the manual adjustment and clamping can give a different result from adding the disputed amount to the previous grade. A rejection preserves the grade version. Keep both decisions in the owner’s history even after later adjustments.

Validate lab, student, deduction and revision before updating the cache. A resolved appeal needs a reason, actor, timestamp and grade version. An accepted appeal and a removed deduction must occur together. Invalidate the TA grade list on a conflicting decision as well as a successful one. The [HTTP test](../../../apps/backend/internal/adapters/postgres/appeals_http_integration_test.go) checks refused writes and compares both views through a fresh PostgreSQL connection.

### F11 · Follow one submission across requests and workers

Use the submission UUID from the student status screen for the observer lookup. Select the trace containing `judge.queue` ahead of other HTTP roots, such as polls and replays. Keep the complete log list for this ID. Compare process logs with persisted spans by their IDs and verify the dashboard projection again after reconnecting. Worker audit failures carry the submission, trace and model span IDs without including provider data.

The dashboard reads completed spans. While the trace is partial it refreshes every three seconds for at most 30 successful reads, preserving expanded rows. A successful `judge.store` provides the verdict. A non-AC result needs no checker. For AC, wait for a successful `check.store`. Flag missing parents and keep manual refresh available. Count each `model.call` including repairs and timeouts, excluding `model.offline` and rejected budget reservations. Use the existing [global SLO and alert history](../../../docs/contract/pa5-operations.md#judge-result-slo) independently of dashboard lab filters.

### 4. Reconstruct decisions only from evidence

For [W1](../../../docs/evidence/pa6-workflow/w1/sonar.md), start with the failing analysis at `e54b118` and the approved brief at `6056046`. Compare the flag-only CLI at `d626f03` with the [owner’s review](../../../docs/evidence/pa6-workflow/w1/sonar.md#w14) and the exact-path compatibility fix at `860e8c4`. Keep Test on a disposable, pinned PostgreSQL image with a random password and loopback port per run. Restrict evaluation artifacts to known paths and keep the grading data, branch checks and model pause intact. Distinguish the PR's changed lines from the main branch's longer new-code period when reporting SonarCloud results.

Keep [the original Gemini example](../../../docs/evidence/pa6-workflow/w1/README.md) available. The first trial used `b52f7ab`. Its application code is identical to the evidence commit `dcb491b`, the parent of the fix `c7b226f`. Provider errors and the input reservation changed between trials, so the measurements cannot isolate the prompt's effect.

Distinguish the user's request for rework from Codex's implementation. Neither the changed paths nor commit metadata establish the original file allowlist, exact handoff time or a manual patch. The [worker comparison](../../../docs/evidence/pa5-local/phase1.md) remains a second example if asked.

For [W2](../../../docs/evidence/pa6-workflow/w2/README.md), compare the deployed SHA with the revision in the checkout log. The PA#5 PR job reports the tag commit as its head but ran a temporary merge with an identical tree. The main push at `c658cc0` ran the exact revision. Keep Test, skipped jobs and the independent SonarCloud result separate.

PR #93 illustrates the assistant's missed test classification. Show the original assertions, both analysis results and the configuration-only repair. Review test and contract diffs separately from the official inventory check. Even a correct verifier cannot protect against simultaneous edits to the verifier or its manifest.

Use [W3](../../../docs/evidence/pa6-workflow/w3/README.md) to show why the checkout rule matters. The W2 audit found that the PA#5 tag matched the PR head while the runner checked out a different commit. Commit `fb70c15` added the comparison to AGENTS.md. Applying it to the subsequent Format job in PR #123 identified another temporary merge. Record that job against `e3c53e7` and the separate local format check against `fb70c15`. Keep the FAQ-12 history as an example of a business rule without inferring that later developers consulted the instructions.

For [W4](../../../docs/evidence/pa6-workflow/w4/README.md), use D11 for the changed deadline check and the measured worker experiment for the rejected policy. Commit `b8d19ea` preserves the measurements and the retained implementation. The F7 decision in `34a2657` identifies the project owner as the approver of the API and TA interface. It grants no spending authority.

Record the owner's 23 December confirmation separately from the 22 December activity. Only the manual Gemini secret update qualifies for `Tool: none`. The earlier probes establish connection outcomes. The owner supplied the reason for keeping the update private. Show the log entry and leave credential settings closed.

## Risks / Trade-offs

- **Timing** — Rehearse from a cold start and allow a real review window. If the backend is unavailable for three minutes, continue workflow and individual questions before the single end-of-session retry.
- **Safety and cost** — Keep compilation and analysis isolated. Use fake model tests and the documented offline checker. Live requests and deployments need separate authorization. Keep credentials, private access material and session data off screen and out of Git.
- **Ownership** — Members agree on contributions based on work and review evidence. Git counts alone omit work such as diagnosis and validation.
- **Tracking** — This is a repository-only plan. No public issue or local OpenSpec task file was created. The CLI reports the task artifact outstanding.
