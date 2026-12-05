# AI Log

## Tools

- **Codex**: requirements analysis, OpenSpec planning, implementation, tests, documentation, CI, and review.
- **OpenSpec 1.14.3**: proposal, capability specifications, design decisions, tracked tasks, and verification.
- **Google Classroom / Drive reads**: source PA#2 rubric and LeeTKOB class brief.
- **Image generation**: early full-screen dashboard concept; later superseded by the user-provided repository theme.
- **Vercel React guidance**: server/client boundary, bundle discipline, and query-state implementation review.

## Decisions

### D1 — Changed: deterministic tests only

- **Suggestion considered:** wire a real model provider early so tests resemble the later PA#3 flow.
- **Changed:** PA#2 has no model integration. Unit and contract tests use only local deterministic inputs and are prohibited from making real model calls.
- **Why:** a live provider makes tests nondeterministic, spends money, and risks exposing a model key.
- **Evidence:** `AGENTS.md` Never section and the test suite.

### D2 — Rejected: trusted role headers

- **Suggestion considered:** use `X-Role` and `X-Class-Ids` headers to simplify contract tests.
- **Rejected:** the HTTP boundary verifies an HMAC-signed bearer claim instead.
- **Why:** trusted role headers let any client forge TA access and invalidate the ownership test.
- **Evidence:** `AGENTS.md` Never section and `apps/api/src/auth/token.ts`.

### D3 — Changed: correlate response type with its body

- **Initial output:** represented every stored response with one union body unrelated to its content type.
- **Changed:** made `StoredResponse` a discriminated union: JSON success always carries Publication, and problem JSON always carries Problem Details.
- **Why:** `npm run typecheck` correctly rejected contract tests that accessed problem fields without proof that the response was a problem.
- **Evidence:** `apps/api/src/domain/types.ts` and the `assertProblem` checks in `apps/api/test/domain/publication-service.test.ts`.

### D4 — Rejected: broad keyword secret scanning

- **Suggestion considered:** fail on generic words such as `token`, `password`, or `secret` anywhere in the repository.
- **Rejected:** the scanner checks only high-confidence credential shapes and private-key markers, scans reachable Git blobs, and reports locations without matched values.
- **Why:** broad keywords would flag documentation and security tests while adding little evidence that a live credential exists.
- **Evidence:** `scripts/scan-secrets.mjs`; its temporary synthetic credential fixture was rejected while the repository passed.

### D5 — Changed: modern framework workspace

- **Initial output:** the green baseline used Node's built-in HTTP server and no runtime dependencies.
- **Changed:** after explicit user approval, migrated to npm workspaces with NestJS 12 on Fastify for the API and Next.js 16 App Router with TanStack Query for the web application.
- **Why:** the chosen combination provides a structured backend boundary and a current frontend architecture while preserving one clone, lockfile, and quality gate.
- **Evidence:** `apps/api/package.json`, `apps/web/package.json`, and OpenSpec decision “npm workspaces with NestJS/Fastify and Next.js”.

### D6 — Rejected: TanStack Router beside Next.js

- **Suggestion considered:** use TanStack for both queries and routing.
- **Rejected:** Next.js App Router already owns application routing; only TanStack Query is used for API server state.
- **Why:** two routers would duplicate responsibility and add complexity without satisfying another PA#2 requirement.
- **Evidence:** `apps/web/app` and `apps/web/components/system-status.tsx`.

### D7 — Changed: repository theme overrides concept styling

- **Initial output:** the dashboard concept used a conventional blue, amber, and green SaaS palette.
- **Changed:** applied `docs/design/theme.md` as the authoritative source for the Swiss Minimalist grid, typography, square controls, exposed rules, and restrained red signaling while preserving the concept's information hierarchy.
- **Why:** the user explicitly selected the repository theme after the layout concept was generated.
- **Evidence:** `apps/web/app/globals.css` and `docs/design/theme.md`.

### D8 — Changed: resolve optional SonarCloud findings

- **Initial output:** every repository-controlled CI job passed, but optional SonarCloud analysis reported one security and seven maintainability findings.
- **Changed:** CI installs with `npm ci --ignore-scripts`, reduced-motion CSS no longer relies on `!important`, and query-state rendering uses explicit branches instead of nested ternaries.
- **Why:** the findings were substantiated and could be fixed without weakening a test, changing the contract, or altering the rendered states.
- **Evidence:** `.github/workflows/quality.yml`, `apps/web/app/globals.css`, and `apps/web/components/system-status.tsx`.

### D9 — Rejected: merge an intentionally broken publication rule

- **Suggestion considered:** treat the deliberate regression as evidence once the Test job failed, then move on without repairing the same pull request.
- **Rejected:** the contract and tests stayed unchanged, the implementation was repaired in the same protected pull request, and merge waited for all required checks to return green.
- **Why:** a red check proves the gate can detect a violation only if GitHub also prevents that revision from entering `main`.
- **Evidence:** [PR #2](https://github.com/JakeConal/leetkob/pull/2), failing commit [`4e808f7`](https://github.com/JakeConal/leetkob/commit/4e808f7a96d46c0c67d794b5f452866162ace116), failing [Test job](https://github.com/JakeConal/leetkob/actions/runs/40078757471/job/120827694233), repair commit [`bf6cb02`](https://github.com/JakeConal/leetkob/commit/bf6cb02cc6d0b5e336de97fb121b9060000382cc), and green [run 40078849258](https://github.com/JakeConal/leetkob/actions/runs/40078849258).

### D10 — Changed: derive required checks before enabling protection

- **Initial output:** the workflow existed, but the required-check names had not yet been observed from a real GitHub run.
- **Changed:** established a green baseline, read the emitted check contexts, then protected `main` with strict `Lint`, `Format`, `Typecheck`, and `Test` contexts plus administrator enforcement and pull-request flow.
- **Why:** GitHub branch protection matches status contexts by exact name; guessing could leave a required command unenforced or make every pull request unmergeable.
- **Evidence:** [`docs/evidence/main-branch-protection.json`](docs/evidence/main-branch-protection.json), baseline [run 40053375307](https://github.com/JakeConal/leetkob/actions/runs/40053375307), and protected merge commits [`1706076`](https://github.com/JakeConal/leetkob/commit/1706076781afafb30d443e7aaf20345fa8cd9eed) and [`fd74035`](https://github.com/JakeConal/leetkob/commit/fd74035535e83049665692953cf16a6aaf47cbaa).

### D11 — Changed: add the product-owner deadline gate

- **Initial output:** publication required an empty review queue but did not model the lab's submission deadline.
- **Changed:** after the user approved the externally visible contract update, the lab model gained an RFC 3339 deadline and the publication service returns `409 lab-still-open` before checking reviews when server time is earlier. The rejection participates in exact-response idempotency.
- **Why:** [product-owner FAQ-12 at immutable commit `2b82b90`](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-12) requires both the submission deadline to have passed and every queue item to have a TA decision before whole-lab publication.
- **Evidence:** `docs/contract/publish-lab.md`, `apps/api/src/domain/publication-service.ts`, and the deadline cases in both publication test suites.

### D12 — Changed: make rubric evidence publicly auditable

- **Initial state:** the GitHub repository was private, so the independent grader capped the current result at 97/100 and external evidence links could not be audited anonymously.
- **Changed:** after explicit user approval, changed `JakeConal/leetkob` to public while preserving protected `main` and its required checks.
- **Why:** the PA#2 hand-in rules require a public repository, and public evidence is necessary for the lecturer and the later red team.
- **Evidence:** <https://api.github.com/repos/JakeConal/leetkob> reports `visibility: public`; protected settings remain captured in `docs/evidence/main-branch-protection.json`.

### D13 — Changed: PA#3 dependency and API approval recorded; contract published

- **Initial state:** the PA#3 dependency inventory and API draft were awaiting owner approval, so no Go routes or modules could start.
- **Changed:** on November 23, 2026 the owner approved both documents as the PA#3 implementation boundary. The approved subset is published as OpenAPI 3.1 (`docs/contract/pa3-openapi.json`) with versioned internal schemas (`docs/contract/schemas/job-envelope.v1.json`, `checker-prediction.v1.json`) and exact RFC 9457 bodies (`docs/contract/fixtures/pa3-problems.json`) before any route exists.
- **Interpreted:** the approved error enumeration has exactly one 403 type, so CSRF/Origin mutation rejections reuse `role-required`; unsure causes were initially pinned as timeout, provider-failure, schema-invalid, evidence-invalid and sanitization-unsafe. The cause list was expanded on 2026-12-04 to match the causes the worker actually persists (see the UI/UX workflow repair entry); both interpretations are recorded here for review.
- **Why:** issue #38 task 1.1 requires recorded approval plus published contracts before new routes; paid-model access, public hosting and coursework upload remain separately authorized and are still undecided.
- **Evidence:** `docs/requirements/pa3-dependencies.md`, `docs/contract/pa3-api.md`, `docs/contract/pa3-openapi.json`, and this decision.

## Session record

### 2026-10-24 — PA#2 planning and baseline

- Retrieved the PA#2 rubric and class brief, then selected `POST /labs/{labId}/publish` as the highest-risk contract.
- Created and strictly validated OpenSpec change `establish-pa2-quality-gate`.
- Chose Node's built-in HTTP stack to keep PA#2 at zero runtime dependencies.
- Implemented signed bearer verification, in-memory ports/adapters, serialized publication state transitions, and the HTTP adapter.
- Added a five-job GitHub Actions quality gate and ran all five commands locally; 28 tests passed and the dependency audit found no vulnerability.

### 2026-10-24 — Framework and dashboard migration

- Migrated the OpenSpec before implementation and added the `review-dashboard` capability.
- Moved the unchanged domain, authentication, and in-memory adapters into `apps/api`.
- Replaced the raw HTTP edge with NestJS controllers, a Fastify bootstrap, and a global RFC 9457 exception filter while preserving publication contract behavior.
- Added the responsive Next.js dashboard, isolated TanStack Query to API health, and added frontend health-contract tests.
- Applied the user-provided `theme.md` as the complete UI source of truth and removed the superseded concept asset from the project.

### 2026-10-24 — Protected gate demonstration

- Opened PR #2 with an implementation-only change that bypassed the pending-review guard; the unchanged contract test failed and GitHub reported the pull request as blocked.
- Restored the guard in the same pull request without editing the contract, test, expected result, or label.
- Waited for all repository checks and SonarCloud to pass, then merged through protected `main`.

### 2026-10-25 — Product-owner FAQ alignment

- Reviewed the owner FAQ and identified that FAQ-12 added a deadline precondition missing from the original publication contract.
- Amended OpenSpec and the standalone contract before implementation, then added domain and HTTP contract cases for ordering, exact-deadline behavior, state safety, and replay; the domain case demonstrated the original mismatch before the implementation changed.
- Added the injected-clock deadline guard and exposed both publication preconditions on the theme-driven dashboard.

### 2026-10-25 — Final grading and hand-in verification

- Ran a fresh lockfile install and all five local rubric checks; 36 tests passed, the reachable-history credential scan passed, and the dependency audit reported zero vulnerabilities.
- Asked an independent grading agent to rescore the public repository; it reported 100/100 with no substantiated rubric deduction and separately identified tag/archive completion as the remaining hand-in operation.
- Pushed annotated tag `pa2`, waited for green tag run 40152904321, and created `23120124_100.zip` from that tag with complete Git metadata.
- Extracted the zip into a clean directory and verified `.git`, `PA2.md`, `AI-LOG.md`, `SELF_ASSESSMENT_REPORT.md`, `README.md`, the lockfile, a clean Git status, and matching `HEAD`/`pa2` commit IDs.

### 2026-11-05 — Reconcile class requirements for task 1.1

- Tool used was Codex with OpenSpec, authenticated Classroom/Drive readers, and GitHub source reads.
- Requested work was the cited acceptance matrix for the class brief and published checkpoint rubrics against the product-owner FAQ and proposal.
- Kept the brief's fixed thresholds, sandbox minimums, stack freedom, and milestone outcomes, with source versions and implementation-evidence obligations.
- Changed the source register after retrieving the original brief and PA#2 rubric. Identified PA#4's assigned-team red-team report as an earlier requirement than the current operations-phase schedule captures.
- Rejected treating binary units, precise time boundaries, conditional compilation timeout, or unpublished later rubrics as lecturer-confirmed details. Recorded those distinctions and the responsible follow-up reviews in `docs/requirements/acceptance-matrix.md`.

## Changed

- Replaced generic agent guidance with LeeTKOB-specific prohibitions and approval tiers.
- Required exact-response idempotency for both success and deterministic client errors.
- Replaced an uncorrelated response-body type after the type checker exposed unsafe problem-field access.
- Added a bounded, high-confidence secret scan over the working tree and reachable history.

## Rejected

- Rejected a production database for PA#2; storage stays behind an interface for replacement in PA#3.
- Rejected status-code-only tests; contract tests must assert problem types and response fields.
- Initially rejected a web framework before it was requested; the later user-approved migration is recorded in D5 and keeps the same domain and contract boundaries.
- Rejected adding TanStack Router alongside Next.js App Router.
- Rejected logging unexpected exception details; the `internal-error` response is fixed and generic.

### 2026-11-09 — Evidence refresh before final hand-in

- Re-graded the repository against the PA#2 rubric with Claude Code and found an estimate of about 94–96. The team claim stays at **96**, which supersedes the 100/100 independent-agent estimate recorded on 2026-10-25.
- The submission archive is named `23120045-23120124-23120175_96.zip` (all three student IDs in ascending order and the claimed total). It replaces the earlier `23120124_100.zip` draft, which listed one ID and the outdated total.
- `PA2.md` and `SELF_ASSESSMENT_REPORT.md` linked tag runs from earlier tag positions (40152904321, 40177068435). They now link the filtered `pa2` run list, because a commit cannot contain the ID of the run its own tag push triggers.
- Re-captured `main` protection: the active ruleset now requires one approving review (previously 0) and has no bypass actors. The four required checks are unchanged.
- Aligned the install command in `AGENTS.md` with README and CI (`npm ci --ignore-scripts`).

### 2026-11-13 — Draft production contracts for task 1.3

- Tool used was Claude Code, reading the OpenSpec change, the acceptance matrix, and the pinned official evaluation README.
- Requested work was the language-neutral `/v2` OpenAPI schema, the versioned judge/checker envelopes, and contract fixtures before any implementation.
- Kept the v1.1 contract and its suite untouched. The nine shared problem types keep their URI, status, and title, and a test compares them with `docs/contract/publish-lab.md`.
- Rejected separate seconds and mebibyte members for execution limits. Both contracts use base units (`cpuTimeLimitMs`, `memoryLimitBytes`) so they share one representation and the binary-unit choice (D01) is explicit in the numbers.
- Changed the first test run's metadata after it failed: `setUserRole` takes `expectedRevision` but was annotated as not revision-checked, and `createSubmission` and `createAppeal` had no `invalid-request` scenario.
- Rejected a hand-written JSON Schema checker; added `yaml`, `ajv`, and `ajv-formats` as development-only dependencies of the API workspace instead. `ajv` and `ajv-formats` were already installed transitively.
- Rejected marking the task complete: contract review and the product-owner answer on D01 are still pending and are recorded as pending in the contract.
- Injected ten faults into the contract, fixtures, and envelope schema in turn (a shared problem status, a missing CSRF problem, a role member on registration, acceptance at the deadline, a dropped adjustment, inner-whitespace evidence, a changed replay, a leaking concealed 404, an open finding schema, a drifting table). Each failed the intended assertion and the files were restored byte for byte.

### 2026-11-20 — Separate PA#3 Go change

- Tools: Codex, authenticated Classroom/Drive and GitHub readers, local repository inspection, OpenSpec CLI and Prettier. Read the exact PA#3 assignment/rubric and current class brief; no model-provider request or deployment was made.
- The owner requested Go implementation, then asked that proposals match PA#3 and that a separate change be created. Created `implement-pa3-go-prototype` with proposal, design, eight capability deltas and the sole task checklist in [issue #38](https://github.com/JakeConal/leetkob/issues/38). All 37 implementation tasks remain unchecked.
- Changed: the first API/dependency draft included registration, rotating JWT sessions and broader account administration. Revised it to the assessment-account sign-in, authoring, judging, checking and private TA review needed for PA#3; removed the JWT dependency. Concrete dependency/API approval remains pending.
- Changed: reconciled the now-published eight-criterion rubric and advanced public deployment/private review into PA#3 scope. Distinguished valid first-run scorer exit 1 from invalid-input exit 2 without changing the later eval thresholds.
- Rejected: treating the full remaining-product roadmap as this checkpoint, inventing an overall PA#3 eval pass requirement, exposing unconfirmed findings to students, or interpreting a request for a new change as approval for dependencies, paid calls or hosting.
- Preserved the existing umbrella proposal/specs, PA#2 implementation/contracts/tests, official hash manifest and unrelated staged `.opencode` files. No production implementation was edited. Planning validation is separate from evidence that the planned system works.

### 2026-11-23 — PA#3 contract approval and task 1.1

- Tools: OpenCode (GLM-5.3) with the OpenSpec CLI, the in-app browser for the Classroom assignment re-read, GitHub API reads for issue #38, and local repository inspection. No model-provider request or deployment was made.
- Re-read the live PA#3 Classroom assignment, re-audited the change against every requirement, and confirmed the plan covers the assignment without conflict.
- The owner approved the PA#3 dependency inventory and API draft, authorized implementation to start, deferred the paid model run, and asked for free hosting research. Recorded approval in both documents and here as D13.
- Published the approved contract subset before any route exists: OpenAPI 3.1 `pa3-openapi.json`, versioned `job-envelope.v1` and `checker-prediction.v1` schemas, and the `pa3-problems.json` fixtures pinning every RFC 9457 body including the closed-window and stale-revision conflict extensions.
- Added `apps/backend` (task 1.2): Go 1.27.4 module `github.com/JakeConal/leetkob/backend` with `cmd/api`, `cmd/worker` and `cmd/checker` on injected domain ports, bounded Argon2id hashing, the unavailable problem response, and startup/health/shutdown documentation with module pins and transitive licenses. Verified by build/vet/test-race and a live three-command smoke including clean SIGTERM exits.
- Extended the root checks to Go (task 1.4): `lint` also runs `go vet`, `format:check` also runs `gofmt -l`, `typecheck` also compiles the module, `test` also runs `go test -race`, and `security` runs pinned `govulncheck v1.10.0` via `scripts/go-check.mjs`, which fails rather than skips when the pinned toolchain is absent. Demonstrated defect detection with a deliberate failing Go test (root Test exit 1, restored exit 0) and a deliberately unformatted file (root Format exit 1, restored exit 0); neither fault was committed. Added the rubric's concrete never-list (fabricated evidence, unisolated parsing with live keys, weakened sandbox controls) to `AGENTS.md`.
- Added the Go compatibility composition for the PA#2 publication contract (task 1.3): `apps/backend/internal/compatpub` mirrors the HMAC bearer boundary, publication service order, exact-response idempotency scope, per-lab serialization and every RFC 9457 body. The seeded/fixed-clock scenarios in `docs/contract/fixtures/publication-scenarios.json` now run unchanged against both the NestJS app (`apps/api/test/contract/publication-scenarios.contract.test.ts`) and the Go composition (race-enabled), covering authentication, input limits, ownership concealment, the deadline gate, problem bodies/media types, replay and concurrent publication. The original PA#2 suites remain untouched and green (45 API tests).
- Captured the reproducible NestJS/Go comparison (task 1.5): `npm run compare:backends` drives the identical 4,680-request seeded workload against both compositions and writes `docs/evidence/backend-comparison.json` and `backend-comparison.md` from one run. Measured zero errors on both sides, Go compatpub at ~2.7x throughput (2,860 vs 1,047 req/s), p50 0.343 vs 0.849 ms, startup 21.5 vs 175 ms, warm-cache build 641 vs 2,058 ms, with revisions, hardware, warmup/run counts and caveats recorded. Review acceptance stays pending and no default backend switch was made: `apps/api` remains the assessed PA#2 application.
- Added the additive PostgreSQL store (task 2.1): embedded versioned migrations create the durable PA#3 schema (users, sessions, classes, memberships, labs, constraints, tests, submissions, counted-selection uniqueness, idempotency records, jobs, findings, decisions, budget reservations) with `CREATE ... IF NOT EXISTS` only and no destructive path; the API applies them idempotently at startup. The store adds a domain-owned transaction boundary and an atomic lab-creation adapter. Verified against pinned PostgreSQL 18.7 in disposable containers: clean + repeated init records version 1 once, duplicate-key and invalid-schedule writes roll back every row (no orphan constraints/tests), and data survives a pool restart. Documented loopback-only setup and the migration policy in `apps/backend/README.md`.
- Added synthetic-account sign-in and sessions (task 2.2): `cmd/provision` creates the five PA#3 accounts, two classes and memberships idempotently, printing generated passwords once and never resetting existing credentials; the auth domain applies generic credential failures, eight-hour opaque sessions with SHA-256 digest storage, per-session CSRF proofs, origin rejection and durable login throttling (10/min per address, 10/15 min per account). `/v2/auth/login`, `/v2/auth/me` and `/v2/auth/logout` are wired through the published problem fixtures. Verified at three levels: service unit tests (digest-only storage, generic failures, both throttle windows, expiry, revocation, CSRF), PostgreSQL integration tests (provisioning idempotency with unchanged password verification, session round-trip and revocation, window enforcement after the address window clears), and HTTP contract tests for PA3-ID-01/02/06 (each account signs in and sees only its class, logout invalidates, cross-origin and missing/wrong CSRF return the recorded 403, 429 carries Retry-After).
- Added current-role authorization and TA lab authoring (tasks 2.3, 2.4): server-owned role/membership checks that re-read the store per request, concealed cross-class 404s, safe paginated class/lab listings, atomic lab creation with every documented bound, CSRF plus idempotency replay/content-conflict, and sample-only projections. HTTP contract tests cover PA3-ID-03/04/05 and PA3-LAB-01/02/04 plus PostgreSQL listing/idempotency tests. Deliberate-fault evidence: unknown-field acceptance failed the invalid-creation test before restoration.
- Built the PA#3 screens (task 2.5): hand-derived contract types with an OpenAPI drift check enforced by the root typecheck, a same-origin `/v2` proxy with a strict allowlist so the HttpOnly cookie never reaches JavaScript, and theme-compliant sign-in, class, TA-authoring and lab views with memory-only CSRF/protected state cleared on sign-out, 401 and account change. 30 node tests; the CSRF-injection fault failed its focused test before restoration. Ran the real walkthrough against PostgreSQL 18.7 + the Go API + Next.js: TA One signed in, created the two-constraint sort lab with a hidden test, and the lab view showed the model notice with only the sample test; TA Two saw the concealed `resource-not-found` 404 for the same lab. Narrow-viewport keyboard walkthrough remains a manual browser step (the review pane cannot be resized from the agent tools).
- Built the sandbox (task 3.1): digest-pinned C++17 image and a Go controller with no network, non-root, read-only root, one disposable mount, dropped capabilities, memory/swap equality, PID/CPU limits, bounded output, source cap, host-killed wall deadlines and CE/TLE/MLE/RE mapping separate from infrastructure errors. Attack fixtures came first and all nine controls were exercised with real containers, including a test-only `--user 0:0` negative control. Fault evidence: running as root failed the root probe before restoration.
- Added submission acceptance (task 4.1): one transaction commits source, counted selection, judge job intent, receipt sequence and the replay record; same-key identical content replays after the deadline, changed content conflicts, out-of-window requests write nothing, and counted selection advances generations. HTTP ingress enforces student role, CSRF, Origin, key/UUID/source bounds and the fixture problems. A trigger-injected failure proved zero partial rows.
- Added leased job store groundwork (task 4.2): SKIP LOCKED leasing with attempt fences, fence-checked single-verdict commits, expired-lease re-issue, restart persistence and bounded retries ending in a visible failed job; the failure-state commit was verified after fixing a rollback-on-error bug.
- Added the analyzer (task 5.1): libclang image resolving real declarations with 21 trap cases (none skipped), strict wire validation in Go, original-line evidence checks, and an unsure-only fallback; disabling evidence validation failed three focused cases before restoration.
- Added sanitization (task 5.2): lexer-aware comment removal preserving line mapping, identity redaction, four unsafe-input refusals, and a structural test proving the package imports no file/env/network packages. The first fault attempt escaped detection because the fixture lacked an embedded quote; the strengthened fixture then failed correctly.
- Added the guarded model adapter (task 5.3): strict schema/evidence validation, one bounded repair, distinct unsure causes, MODEL_OFF refusal before credentials, fake-only tests with the default transport blocked, and rejection of score/deduction fields (fault evidence restored).
- Added budget reservations (task 5.4): conservative rounded-up integer-cent reservations serialized on the lab row, settlement reconciliation, unknown-usage retention, unknown-price refusal and release; 20-way concurrency proved exactly 5 reservations succeed under a 10-cent cap (fault: bypassing the check made all 20 succeed).
- Delivered the generic checker (task 7.1): four dataset layouts, deterministic JSONL matching the pinned schema, labels/scorer never opened (fault evidence restored), digest-pinned scratch image producing byte-identical output under `--network none`, with honest all-unsure verdicts until 7.2 wiring.
- Committed the previously uncommitted November 20 planning artifacts on `codex/implement-pa3-go-prototype`, preserving the unrelated staged `.opencode` files.

### 2026-11-26 — Seeded local shell launcher

- Tool: Codex, local shell, Go/Node checks and the local Docker Engine. Asked for synthetic seed data and one shell script to run the application locally for E2E testing.
- Kept: `scripts/run-local.sh` runs the API, worker and Next.js on the host, with a separate local PostgreSQL volume and the existing qualified C++ execution/analyzer containers. The seed creates five accounts, two classes, eight labs and five submission fixtures through the real web proxy/API. Passwords stay in a private ignored state file. `MODEL_OFF=1` is selected without forwarding provider credentials.
- Changed: the first local smoke run caught CE for compliant code because the launcher's restrictive umask made source copies unreadable to the container UID. The worker now uses the qualified environment's normal file mask while private parent directories, logs and account state retain their restricted permissions. New submissions preserve the failed results in history; no expected verdict was changed.
- Rejected: requiring an application-container build as the primary local workflow after the owner clarified that a shell launcher was wanted. C++ source is still compiled and analyzed only inside the existing isolation boundaries; there was no paid model request, external deployment or coursework submission.
- Verification: the local HTTP smoke run passed compliant/violation/injection AC cases, WA and CE, real hard-rule findings, model-off unsure findings, student privacy, role/class isolation, expired-deadline rejection and an empty queue. Loopback bindings were checked for ports 3000, 8080 and 5545. Duplicate-launch protection and Ctrl+C cleanup were exercised. Browser interaction remains a manual check. Targeted lint/format, shell syntax, analyzer adapter tests and analyzer regressions passed; the earlier repository-wide lint run reported an undefined `URL` in `scripts/evaluation/team-cases.mjs`, and the root test wrapper reported a Go-suite failure, so no claim is made that all repository checks pass.

### 2026-11-29 — Begin PA#4 source reconciliation

- Tools/parts: OpenSpec apply workflow, GitHub issue #51, Go/Node tooling and
  the unchanged official scorer. Verified sources on a clean temporary worktree
  at merged main `7d43d56`; left the original dirty PA#3/UI checkout untouched.
- Added `docs/requirements/pa4-evidence.md` with the six rubric rows, amended
  deadlines and explicit pending status for unverified deployment, CI and
  target claims. The merged-main checkout's verifier reported all 128 pinned
  official files valid before and after scoring the already-committed
  predictions. The unchanged scorer returned exit 1: zero wrongful deductions,
  78.4% recall, 3.9% unsure. The current older PA#3 checkout lacks those
  official files and is not claimed to have reproduced that check.
- Rejected treating the historical run as a fresh model call or pass, reopening
  the resolved official-source inclusion decision, editing official data, or
  claiming target/deployment/required-check evidence without verification.
  No provider call, deployment, API change or external test was made.
- `npm ci --ignore-scripts` installed the locked development tools in the
  temporary verification worktree and reported nine moderate audit findings.
  `npm test` is not green there: three existing evaluation tests assume POSIX
  path construction, and isolated C++ acceptance is skipped because `g++` is
  unavailable. A Go suite also has one worker audit-privacy test failing; no
  test was changed. Contract approval remains pending.

### 2026-11-29 — Prepare approved PA#4 contract slice

- Tool: OpenCode with OpenSpec apply workflow; direct edits in the project
  folder. The owner explicitly approved the two-route contract and exact-line
  evidence rule before these artifacts were written.
- Added `docs/contract/pa4-api.md`, the narrow `pa4-openapi.yaml`, and
  `fixtures/pa4-contract-vectors.json`. The approved scope is Publish plus the
  session owner's published grade projection; authorization precedes replay;
  RFC 9457 problems use absolute type URIs; PA#2/PA#3 contracts remain
  unchanged. Exact sanitized full-line evidence is mapped to its original line,
  with line-ending normalization only. The broader v2 draft's D09 trimming
  rule is explicitly identified as superseded only for this PA#4 slice.
- Added contract vectors for role/class concealment, authorization-before-
  replay, readiness ordering, atomic publication, before/after owner privacy,
  and evidence edge cases. They are acceptance vectors for future direct HTTP
  tests, not evidence that either route is implemented.
- No API code, database schema, dependency, paid model call, deployment, or
  external request changed. The prior OpenSpec apply worktree was removed after
  the documentation was applied in this project folder.
- Targeted Prettier, JSON/RFC-vector consistency checks, OpenAPI parsing, and
  `git diff --check` passed. The existing `go test ./internal/httpapi` suite
  failed locally with widespread 401s in unrelated PA#3 fixtures; no API or
  authentication code was edited, so this is recorded as an environment/
  baseline verification gap, not as PA#4 contract-test success.

### 2026-11-29 — Author PA#4 semantic regression cases

- Tools/parts: OpenCode, Node's built-in test runner, and a separate blind
  review agent. Added a separate five-solution/two-semantic-constraint fixture
  with ten scorer-shaped labels; tags cover trap, injection, disguised, and
  obvious examples. The blind reviewer inspected statements and sources only,
  did not see labels or rationales, and independently agreed with all ten
  pass/violation labels and cited lines.
- `node --test scripts/evaluation/pa4-cases.test.mjs` passed both structural,
  coverage, evidence-line-bound, tag-coverage, and input/output-pair checks.
  Prettier and `git diff --check` passed. No PA#3 team cases, labels, or
  official files were modified.
- Compilation and Accepted-behavior execution were intentionally not attempted
  on the host. Task 2.2 still requires the qualified isolation environment;
  this log does not claim these cases have passed it. No checker fix or live
  model request preceded these cases.
- Added `apps/backend/internal/sandbox/pa4_cases_test.go`; `go test -c` compiled
  the sandbox test package. The focused run initially skipped because the
  Docker CLI directory was absent from Go's inherited `PATH`. After prepending
  the discovered CLI directory, the run reached the sandbox setup and failed
  before executing any source because Docker BuildKit's `buildx` component is
  missing. Thus task 2.2 remains incomplete; no source was compiled or run and
  no sandbox acceptance evidence was produced. The existing test harness
  requires BuildKit, and its security/build settings were not changed.

### 2026-11-29 — PA#4 isolated case acceptance (supersedes interim blocker)

- The Windows Go process could not bind-mount its `C:/` temp path into the
  Linux Docker daemon. Switched only the test-driver invocation to the
  available Ubuntu WSL environment; no sandbox runtime control or repository
  test harness was weakened. Docker Buildx was unavailable, so built the
  existing `apps/backend/sandbox/Dockerfile` with Docker's legacy builder.
  The Dockerfile still pins the Debian base digest and g++ package version;
  ordinary image dependency downloads occurred. The sandbox itself retained
  network `none`, UID/GID `65534:65534`, read-only root, dropped capabilities,
  no-new-privileges, equal memory/swap ceilings and one disposable `/work`
  bind mount.
- Added explicit container-argument checks for both compile and run phases.
  They verify exactly the disposable work mount, no label/key paths, only
  `HOME`/`TMPDIR` environment entries and no network. The dataset harness
  compiled all five solutions and ran both fixture inputs for each (10/10
  `RAN`, output hashes equal to expected hashes); it also confirmed every
  compile/run container was removed. No labels, model keys or live secrets
  were mounted or supplied.
- Recorded reproducible evidence in
  `evaluation/pa4-cases/sandbox-evidence.json`, including source/input/expected/
  actual-output hashes, compile/run IDs and durations, repository revision
  `4ca0c5b25b4d543bfaacbab925b653fb0a610b01`, and the exact harness source
  hash. JSON integrity checks and all isolation assertions passed.
- Earlier lines in this session record the initial failed attempts and are
  retained as history; this entry records the successful final result.
- Sequence audit: `4fb33fd` contains the independently reviewed case sources
  and labels; `205a7f1` adds only the acceptance harness/evidence/docs. The
  label blob is still `cf1547f39fd1196886bf706c69a6850d0a576c4c`, unchanged
  from `4fb33fd`. Task 2.3 was later verified on November 29: the genuine
  checker repair `c8ac5f1` follows the case/label commit, and both the HEAD
  blob and worktree file still hash to
  `cf1547f39fd1196886bf706c69a6850d0a576c4c`. The repair changed only evidence
  validation/tests; no expected label changed. The pre-existing dirty
  PA#3/worker files were not treated as PA#4 repair history.

### 2026-11-29 — Audit the online analyzer boundary

- Tools: OpenCode, WSL Ubuntu 24.04.4, Go tests, and the local Docker daemon.
  Buildx was unavailable, so built the existing digest-pinned analyzer image
  with Docker's legacy builder without editing its Dockerfile or runtime
  controls. The resulting local image ID and exact worker/CLI configuration
  are documented in `docs/requirements/pa4-evidence.md`.
- `go test ./internal/analyzer -run '^TestDockerAnalyzerHardRuleTraps$'
-count=1 -v` passed all 21 real-container hard-rule scenarios. A worker
  pipeline probe used the actual `WORKER_ANALYZER` executable path with
  `MODEL_OFF=1`, a synthetic environment canary and a host-only synthetic
  include file: `std::sort` was a violation on original line 5; the include
  attempt was evidence-free unsure and leaked neither canary. The direct
  `cmd/analyze-isolated` invocation produced the corresponding trap and
  include-canary results. No live key/provider, paid call, external target or
  deployment was used.
- Changed: recorded the actual E2E worker→relay→Docker-image chain and runtime
  controls. Initially rejected claiming the production deployment was wired:
  the compose file omitted `WORKER_ANALYZER` and did not document the
  `leetkob-analyzer:pa3` host-image prerequisite. After asking, received
  explicit owner approval to change local deployment configuration only.
  Updated compose and its runbook while retaining `MODEL_OFF=1`; validated
  Compose interpolation with synthetic-only values and asserted the relay path
  and offline mode. No deployment or provider call occurred. The CLI checker
  remains a same-user child, not the online Docker boundary; task 3.2 remains
  the planned socket-free CLI hardening.

### 2026-11-29 — Exercise schema failures and compare retained eval runs

- Tools: OpenCode, Node's built-in test runner/Prettier, Go tests in WSL
  Ubuntu, and a temporary Go source overlay for fault injection. No provider
  call, paid request, deployment, or live credential was used.
- Task 4.1: added matching fake-provider matrices through the real worker
  pipeline and CLI `RunContext`. Malformed JSON, fenced/prose-prefixed output,
  trailing JSON, unknown fields/verdicts, and missing/duplicate results each
  remain schema-caused `unsure` after exactly one repair (two dispatches).
  Existing strict validation needed no product change. Removing
  `DisallowUnknownFields` in a temporary overlay made both orchestration tests
  fail at the expected dispatch-count assertion; the working source was
  untouched. Restored focused model/worker/CLI tests passed. Test commit:
  `37de8c4`.
- Task 7.4: added a standalone reporter and synthetic tests for all three
  pairwise comparisons, the union of unstable pairs, recall/unsure extrema,
  per-attempt and total cost, and incomplete/missing artifacts. Four focused
  reporter tests passed initially; the finalized suite has six passing tests,
  including exact code/data/prompt/model-configuration identity matching and
  rejection of credential-like identity values. Formatting passed. The full
  evaluation test directory
  reported 8 passed, 3 failed, 1 skipped: one Windows symlink/staging
  expectation, two doubled-drive team-case path failures, and Accepted
  compilation skipped because `g++` is unavailable. These unrelated failures
  are not represented as reporter passes; no run evidence is asserted.

### 2026-11-29 — Tighten evidence and total-call timeout guardrails

- Task 4.2: changed shared model validation from trimmed-substring acceptance
  to exact sanitized full-line equality, preserving CRLF normalization and
  requiring full-line evidence before the worker/CLI maps it to the original
  source. Added negative evidence matrices through model, worker and CLI for
  substrings/omitted whitespace, wrong line, comment-only and stripped-comment
  support, plus positive identity/comment mapping and CRLF cases. Focused
  model/worker/CLI tests passed. A temporary Go overlay restored
  `strings.Contains` behavior; both worker and CLI substring tests failed at
  their expected `unsure` assertions. Restored source passed. Commit:
  `c8ac5f1`.
- Task 4.3: added worker-pipeline and CLI tests for blocked initial calls and
  malformed-first-response/blocked-repair under one 300 ms total deadline.
  Both assert timeout-caused unsure, bounded dispatch counts and elapsed time.
  Focused WSL tests passed. A temporary overlay removed the internal
  `WithTimeout`; both tests failed at the expected elapsed-bound assertion
  after the outer two-second safety context. Restored tests passed in about
  0.6 seconds each. No provider, external network or credential was used.
- The complete Go package suites were not used as passing evidence: concurrent
  test development exposed a temporary type error/hang, and the native Windows
  analyzer subprocess test is platform-incompatible. The final task-specific
  focused suites and mutations above were run in WSL; broader final checks
  remain outstanding.

### 2026-11-29 — Stage and score evaluation inputs offline

- Task 7.1: extended the trusted evaluation coordinator to create fresh
  allowlisted official/team input trees, run a fixed wrapper with only staged
  inputs and a new predictions path, and invoke the unchanged scorer afterward
  in a separate process. Official bytes are verified before and after scoring;
  missing outputs and all nonzero scorer exits fail. Candidate mode is forced
  offline until the trusted broker exists; only `MODEL_OFF=1` (and Windows'
  required `SystemRoot`) reaches it. Arbitrary launcher arguments and
  environment overrides are rejected to prevent label/key mounts or
  credential-file exposure.
- Requirement checks used synthetic datasets and process fakes: **11 passed,
  1 skipped** (Windows refused symlink creation with `EPERM`). ESLint,
  Prettier and `git diff --check` passed. Existing verifier tests reject
  changed official bytes. No pinned official checkout was available for a
  real before/after byte run; no checker, scorer, live model or paid service
  was run. Isolation remains the responsibility of the qualified wrapper and
  is not claimed by this coordinator.

### 2026-11-29 — Reject model authority over marks

- Task 4.6: added fake-provider guardrails through the worker pipeline and CLI.
  Attempts to supply `deduction`, `score` or `mark` fields are rejected by the
  strict response schema; the worker produces schema-invalid unsure findings
  with the TA-configured deduction unchanged, while CLI predictions contain
  no grade/mark fields. A decided hard-rule pair is asserted to produce the
  expected finding with zero semantic dispatches.
- Focused worker and CLI tests passed in WSL. A temporary Go overlay removed
  `DisallowUnknownFields`; both worker and CLI tests failed as expected when
  the forbidden fields bypassed schema rejection. No provider or network call
  was made. This proves the checker-output boundary only; downstream
  persistence/publication no-write structure remains for task 5.5.

### 2026-12-03 - Execute PA#4 red-team assessment

- Task 5: re-read the Classroom pairing and the target's `pa3` source, then ran
  the eight bounded attacks in `docs/red-team/23120346-23120354-23120355.md`.
  RT-06 confirmed the source-predicted publish-during-RUNNING break: Publish
  returned `200`, the later `VIOLATION` could not be reviewed (`409
LAB_PUBLISHED`), and results showed `PENDING_REVIEW`. RT-01, RT-02, RT-03,
  RT-04, RT-05, RT-07 and RT-08 held.
- Tools: OpenCode, read-only Classroom/GitHub reads, PowerShell/curl against
  the assigned target, and local Docker payload checks with `--network none`.
  No target password or bearer token was written to the repository; no
  provider or unrelated host was attacked; no result was inferred without an
  observed response. Evidence: `docs/red-team/evidence/`; tracking issue #85.

### 2026-12-04 — UI/UX workflow repair

- Ran every PA#3 screen against the preserved E2E stack, including real C++
  judging, TA decisions, lab authoring, role isolation, stale revisions,
  multi-tab sessions, 375/1000/1440 widths and Lighthouse. Restored the seed
  data after the walkthrough.
- The critical finding was contract drift: the worker persists causes such as
  `model-off`, `sanitize-unsafe` and hard-rule failures, while the published
  `UnsureCause` enum only allowed five values. In the documented `MODEL_OFF=1`
  setup one semantic finding made the entire TA queue render “unavailable”.
  The HTTP contract now lists every persisted cause; the web parser and labels
  cover them, the drift check pins the enum, and a Go test fails if an internal
  cause is not documented.
- Closed and upcoming labs now disable submission before the request instead of
  returning a 409/403 after the fact; the lab workspace fetches once, so a 404
  cannot leave an editable code pane behind; stale CSRF proof from a second-tab
  sign-in clears the in-memory session instead of showing a misleading role
  error; resolved findings say “Resolved” and hide the revision form behind a
  disclosure; verdicts scroll into view; deadlines display local time with an
  offset and relative hint; empty admin catalogs and errors have honest copy.
- Accessibility polish: tab/tabpanel semantics with arrow-key navigation,
  problem details hidden under a disclosure, contrast raised from 4.47:1 to
  5.74:1 for metadata, visible disabled states, no focus ring around the
  release anchor target, and server validation remains authoritative.
- Evidence: 65 web tests, 72 API tests, 21 evaluation tests, OpenAPI drift (13
  schemas), ESLint, Prettier, `tsc`, Next production build, and Lighthouse
  1.00/1.00/1.00 on the catalog. The full root `go test -race` cannot run on
  this Windows host because no C compiler is installed; the affected
  `checker`, `model`, `review`, `budget` and `sanitize` packages pass under
  `-race` inside the pinned `golang:1.27.4` container, the new contract test
  passes, and the pinned toolchain build/vet passes.
- Added an idempotent product-style seed (`cmd/seed-product`,
  `npm run seed:product`). A fresh database receives 76 users, 24 course
  sections, 240 memberships, 72 labs, 144 constraints, 216 tests, 128
  submissions, 168 findings, 32 decisions and 348 test results, with realistic
  course, student, lab, source and review data. The command uses deterministic
  IDs, keeps existing credentials unchanged, and reuses rows on a second run.
  The local demo lead account is `demo.ta@leetkob.local` with the local-only
  password `DemoPass!2026`. Verified on a fresh throwaway database (including
  decision-evidence JSON types), by rerunning against the populated E2E
  database with unchanged counts, and by loading the TA marking workspace
  (24 classes, 72 labs) and the demo student catalog.
- Cleared the SonarCloud PR gate's security/reliability findings: local and
  E2E PostgreSQL passwords are generated into mode-0600 state files instead of
  committed literals, the product seed uses SHA-256 only as a deterministic
  namespace hash, alphabetical sorts use locale-aware comparators, and the
  Docker/Go probe commands use fixed executable paths. The product data was
  reseeded with the new deterministic IDs; table counts and demo credentials
  are unchanged.
- Security follow-up: the duplicate check found merged PR #45/commit `a8e306a`
  already patched Next.js 16.4.3 to 16.4.6 on `main`. The current feature
  branch predated that merge, so the reviewed 16.4.6 version was applied here
  rather than duplicating a newer upgrade. The Next security advisory and build
  stop are gone; the web build, 65 web tests and typecheck pass. A separate
  dev-tool audit fix then updated ESLint 10.16.0, typescript-eslint 8.74.0,
  cross-spawn 7.1.2 and minimatch 11.0.10; the full audit now reports zero
  vulnerabilities across production and development dependencies.
