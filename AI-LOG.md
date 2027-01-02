# AI Log

## Tools

- **Codex**: requirements analysis, OpenSpec planning, implementation, tests, documentation, CI, and review.
- **OpenSpec 1.14.3**: proposal, capability specifications, design decisions, tracked tasks, and verification.
- **OpenSpec 2.5.0 (local CLI)**: the 2027-01-01 web redesign uses the repository-local CLI for its change proposal, capability specs, task checklist, and strict validation, without GitHub Issues or a global installation requirement.
- **Impeccable 4.13.22 (local skill)**: product discovery, owner-selected visual direction, design tokens, native control extraction, and responsive visual review for the web redesign. The owner opted out of its telemetry.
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
- **Interpreted:** the approved error enumeration has exactly one 403 type, so CSRF/Origin mutation rejections reuse `role-required`; unsure causes are pinned as timeout, provider-failure, schema-invalid, evidence-invalid and sanitization-unsafe. Both interpretations are recorded here for review.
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
- Committed the previously uncommitted November 20 planning artifacts on `codex/implement-pa3-go-prototype`, preserving the unrelated staged `.opencode` files.

### 2026-11-23 — Hard-rule analyzer (task 5.1)

- Tool: Cursor Grok, local repository only. No model-provider request, no GitHub issue edit, no push.
- Added a native libclang analyzer (`apps/backend/native/cpp-analyzer/analyzer.c`) and a Go consumer that reads its versioned JSON. Go does not use CGO. Ban lists are constraints that start with `Do not use` or `Do not call`; banned names are the backtick tokens, matched to resolved declarations.
- Changed: libc++ reports `std::sort` inside the inline namespace `std::__1`. The qualified name is normalized before comparison so the ban written as `std::sort` still matches, while a function the student declares stays user-declared and does not.
- Rejected: searching the submission text for a banned spelling. A comment-or-string mention, a student `sort`, and `<algorithm>` included only for `std::swap` are not violations. Alias, using-declaration, macro, and wrapper uses cite the original submitted line.
- Unsupported analysis (bad document, diagnostics, unresolved name with no resolved use) is `unsure`, not a violation.
- The new package tests passed with `go test -race -count=1 ./internal/checker/hardrule/ ./internal/checker/schema/`. The native test compiled and ran the analyzer with the local Apple clang and Command Line Tools libclang; it was not skipped. A temporary fault that treated a comment as a reference failed `TestCompliantTrapsAreNotViolations/banned_name_only_in_a_comment_or_string` and was not committed.

### D14 — Changed: adopted the merged PA#3 implementation and ported only unique evidence

- **Initial state:** two parallel PA#3 implementations existed. Our branch `codex/implement-pa3-go-prototype` held 17 unmerged commits (PostgreSQL store, sessions, labs, submissions, worker, sandbox controller, analyzer wrapper, model adapter, review queue, checker CLI); `main` received a composited implementation from Toan Huỳnh through PRs #41/#42 with a different architecture (`db/001_init.sql`, `internal/{access,submit,judge,checking,flow,labs}`, `internal/checker/hardrule` + `native/cpp-analyzer`, live `/live/**` UI). PR #39 had merged only the shared foundation (contract, compatpub, comparison evidence, Go checks).
- **Changed:** adopted `main` as the source of truth instead of merging the duplicate branch (10 direct file conflicts plus duplicate schemas, migrations, sandbox controllers, review packages, workers and web routes). Ported only what `main` lacked: the labelled team cases with Accepted validation and the official byte-integrity reconciliation (task 7.3), a real checker CLI wired around `hardrule` with the missing Dockerfile and a network-none image that matches the labels (tasks 7.1/7.2 gap), and the memory-containment fallback for the flaky CI assertion (exit 137 when Docker's OOM flag races).
- **Rejected:** reconciling two complete implementations days before the deadline, and silently reticking or unticking issue #38 tasks without a mapping.
- **Why:** the rubric's "checker command with a Dockerfile and MODEL_OFF=1" was genuinely missing on `main`, while everything else the team needs is already there and green.
- **Evidence:** the checker image run on `evaluation/team-cases` matched all 10 independent labels with 0 mismatches under `--network none`; the official pinned tree verified 128/128 byte-identical files; the port branch is `codex/port-pa3-unique-evidence`.

### 2026-11-24 — Adopted main, ported unique evidence, first real evaluation

- Tools: local repository inspection, GitHub API, the user's authorized NVIDIA NIM key supplied outside the repository, the pinned official dataset (fetched, verified, never vendored). No deployment was provisioned (owner decision) and no credential was written to the repository, logs or evidence.
- Changed: adopted the merged PA#3 implementation (D14) and ported the missing pieces — a real checker CLI with digest-pinned image around the existing `hardrule` analyzer (tasks 7.1/7.2), labelled team cases with Accepted validation and the official byte-integrity reconciliation (7.3), a repeatable `cmd/provision` and `deploy/` artifacts verified by local staging (8.2), and the `pa3` tag attack gate in CI (8.1).
- Changed: ran the authorized first dev-set evaluation with `minimaxai/minimax-m3.1-flash` through the checker image: 102 predictions, 0 wrongful deductions, 78.4 % recall, 3.9 % unsure, unmodified scorer exit 1. Committed predictions, scorer report and a call log with provider request IDs, tokens, elapsed time and cost; documented the 80-submission arithmetic at the free-tier price (7.4/7.5). A rate-limit retry and a missing CA bundle were found during the run and fixed before the committed run.
- Rejected: inventing a deployment URL or tag-run evidence after the owner chose to skip hosting; counting the online worker's offline semantic results as real model calls; committing any part of the API key.
- Evidence: `evaluation/dev-run/`, `docs/evidence/pa3-walkthrough.md`, `deploy/README.md`, CI run 45306355723, and PR #44.

### 2026-11-27 — Local shell launcher and synthetic E2E seed on current main

- Changed: added `scripts/run-local.sh` to run the current Go API, judging/checking worker and Next.js UI locally. A separate `leetkob-local-v2` Docker Compose project supplies PostgreSQL; the existing isolation controller supplies C++ judging and a new fixed analyzer entry point. The API can bind explicitly to loopback with `API_HOST`. No runtime dependency or API contract changed.
- Changed: added five synthetic accounts, two classes, eight labs and five real submissions, plus repeatable HTTP smoke checks. The database password is generated privately and persisted alongside the seed manifest; existing synthetic volumes adopt it without deleting records. Private generated passwords, state, logs and reports stay in the ignored `.local-dev/v2/` directory. Re-seeding preserved all lab/submission IDs. The v2 project and state stay separate from the earlier prototype schema.
- Rejected: merging the older duplicate implementation over main, parsing submitted C++ on the host, forwarding production environment variables, or counting offline semantic `unsure` findings as model evaluation evidence. Model requests remain off; current main's concealed review-access responses and fixture judge/hard-rule labels are preserved.
- Evidence: local `npm ci --ignore-scripts`, lint, formatting, type checking, production build and security checks passed. The full `npm test` passed with `POSTGRES_URL` pointing to the dedicated synthetic local PostgreSQL instance; the machine's default port belongs to another application. A real `--smoke` run passed AC/hard-rule pass, forbidden-sort violation, injection-comment violation, WA, CE, student result privacy, class/role isolation, expired deadline, empty queue and logout checks. These are local HTTP checks, not browser, deployment or paid-provider evidence.

### 2026-11-26 — PA#3 release evidence and submission preparation

- Tools: OpenCode with the GitHub API, Git history/CI inspection and a clean `origin/main` worktree. No model-provider request, no deployment and no tag push were made. The stale `codex/implement-pa3-go-prototype` checkout was left untouched.
- Changed: adopted `origin/main` (`aeed538`) as the release base instead of the stale branch, which was 42 commits behind and carried an uncommitted second implementation. Confirmed issue #38 tasks 1.1-8.2 are delivered and 8.3-8.5 remain.
- Added `PA3.md` as the evidence index: repository/protection links, the filtered `pa3` tag run list, the five synthetic accounts, the local staging and sandbox/checker commands, the committed first real-model run, and the official-byte reconciliation. It states plainly that no public deployment, URL, uptime or fallback recording exists.
- Replaced the PA#2 `SELF_ASSESSMENT_REPORT.md` with an eight-row PA#3 assessment. Criterion 1 is claimed as 0 because no deployment exists; the other rows cite specific files and tests, with the 78.4 % recall and the missing tag run deducted rather than hidden. Claimed total: 77/100.
- Changed `docs/evidence/pa3-walkthrough.md` so its gap section reflects the new `PA3.md` and the still-pending tag rather than saying the index cannot be produced.
- Rejected: claiming a deployment URL, uptime, fallback recording or tag-run result that did not happen; merging the stale branch; pushing `pa3` before the documentation is reviewed and merged; running a new paid evaluation.
- Still open after this preparation: public deployment (owner decision), the at-most-five-minute fallback recording, the `pa3` tag push and its `Sandbox attacks` run, the archive and the coursework upload (not authorized).

### 2026-11-28 — Prepare the shared-subscription Azure release

- Tools: Codex, OpenSpec CLI, GitHub CLI, Azure CLI, local Docker and the root Node/Go checks. No paid Azure resource, live model request, public deployment or submission tag was created.
- Changed: prepared a separate worktree from current main rather than merging the obsolete parallel implementation or disturbing the owner's dirty checkout. Reused the existing evidence-index commits and preserved both AI-log histories when resolving their append conflict.
- Changed: fixed the deployment worker image to include the Docker client and select the already-tested isolated analyzer path. Removed compiler/parser tooling and the unnecessary host work bind from the trusted worker. Added a one-shot provisioner, health checks, explicit resource limits, a digest-pinned TLS front door and build-context exclusions for credentials and local caches.
- Changed: prepared a bounded Azure template and documented the actual allowed Asian regions, regional price estimate, shared billing profile and existing USD 50 notification budget in `deploy/AZURE.md`. Confirmed that `jenkins_group` and `rg-leetkob` share one subscription, and that its billing profile belongs to teammate 23120175. Corrected the earlier inference that subscription access identifies whose credit funds it.
- Rejected: treating an Enabled student subscription, a budget, or the signed-in user's separate expired credit as proof of funded hosting; switching billing plans; inventing a public URL or backdating uptime; supplying any model credential to the deployment.
- Verification: root lint, formatting, type checks, security and release image builds passed. Full tests passed against a dedicated disposable PostgreSQL instance with serial package scheduling after database-cleanup timeouts; no tests, labels, race checks or containment controls were weakened. The candidate Compose stack became healthy and the actual HTTP walkthrough passed compliant/violation/injection/WA/CE, private results, cross-class access rejection and stop-submit-restart checks.
- Remaining: the subscription owner must confirm active credit balance/expiry before billable provisioning. Public HTTPS verification, recording, final tag CI and archive remain unfinished and are not claimed by these local checks.
- Changed after the owner selected the original group: restored `jenkins_group` as the active project target and marked `rg-leetkob` standby. Only free resource-group tags changed; role assignments, billing ownership, spending limits and cloud resources were preserved.

### 2026-11-28 — Authorized Azure deployment and release evidence

- Tools/parts: OpenSpec apply for issue #38 tasks 8.3–8.5; Git/GitHub CLI for an isolated release branch, PR #50, reviewer requests and actual CI; official Azure CLI for ARM validation, provisioning and Run Command; Docker/Go for actual-host qualification; Node HTTP assertions and the official Playwright image for public browser interaction; Playwright's FFmpeg for media inspection; the unchanged pinned official scorer for independent rescoring. No live credential was read or printed.
- Changed: after the owner confirmed Toàn's student-credit coverage, provisioned the bounded B2als v2/64 GiB Standard SSD host in allowed Southeast Asia within `jenkins_group`. Preserved spending limit On and verified the USD 50 monthly alerts. Used platform-managed disk encryption, disabled public disk export, exposed only HTTP/HTTPS, and installed no model key or Azure identity. The estimated USD 42.91/month baseline excludes variable usage; it is not a free-tier or hard-budget promise.
- Changed: built from `36e3caf`, qualified every sandbox test and the real checker image on the host without skips, then started PostgreSQL/API/worker/web/Caddy with persistent volumes and HTTPS. The first noninteractive bootstrap lacked Go cache variables; explicit cache/workspace paths corrected the setup before testing. No sandbox control or expected result changed.
- Changed: public HTTP tests passed AC/pass, AC/violation, injection, WA/CE bypass, student-safe projections and concealed cross-class/other-student reads. Stop/submit/restart recovered queued work; a direct PostgreSQL query confirmed exactly one verdict set, three test results and one judge job. The fifth synthetic admin account's secure session was separately verified without recording cookie/token values.
- Changed: captured a genuine 2:06.68 public-browser recording with TA lab authoring, two student submissions, an original-line-backed TA decision, pending-review publication block and other-class denial. Desktop/mobile checks passed without unexpected errors or page overflow. Native Chromium lacked system libraries; the official Playwright container supplied them. A first automation attempt targeted an input behind its custom label; the successful attempt clicked the visible label and asserted the selection, preserving the actual user flow.
- Changed: independent rescoring reproduced the committed 102-pair summary exactly (0 wrongful, 78.4% recall, 3.9% unsure); all 128 official files verified unchanged before and after. Corrected the earlier shorthand that all eight uncaught violations were predicted pass: several were unsure. No new model call was made.
- Changed: prepared the actual URL/accounts/evidence index, eight-row 91/100 self-assessment, immutable `pa3` tag procedure and clean-clone archive including `.git`. The release remains on PR #50 with Toanapr and XuXinhNo1 requested; no merge or coursework upload is performed. A read-only branch-protection recapture records the current zero required approvals without changing any setting.
- Rejected: backdating availability to the November 25 deadline, claiming future uptime from one snapshot, treating offline semantic findings as live model evaluation, installing a provider key on the VM, publishing marks with unresolved reviews, changing labels/thresholds, or bypassing protected-main checks. SonarCloud's ARM identity/encryption findings remain explicitly open for review; Azure reports platform-managed encryption, and no scanner rule was suppressed or falsely reported green.

### 2026-11-28 — Requirements re-read and worker model integration

- Tools/parts: Codex with OpenSpec verification, connected Google Drive for the current rubric/brief and Composio Classroom read for the current assignment; Go/Docker/PostgreSQL and injected HTTP transports for regression checks; GitHub PR/CI inspection. The current Classroom assignment and both updated attachments give **November 29, 2026 at 22:00 Asia/Saigon**, superseding the earlier November 25 planning baseline. The previous late-deployment claim was based on stale sources and must not be carried into the final assessment.
- Changed: found that the production worker always selected `offlineModel`, despite the existing real checker adapter and committed dev run. Added explicit live configuration with an operator-mounted token file, required known pricing, bounded input/output/deadline, PostgreSQL reservations and persistent per-lab/global daily request ceilings even when token price is zero. Model-off remains explicit and never reads provider settings or a credential. No new runtime dependency or HTTP contract was added.
- Changed: retained exact sanitized prompts and actual request/token/time/cost provenance in a private operator audit volume, separate from general logs and student APIs. Provider redirects are refused. No live credential is read, printed, committed or transferred by the agent; the user configures the NIM file directly on the VM. Real-provider deployment verification is still pending at this implementation commit.
- Verification: network-free worker/semantic/checking tests pass with an injected fake transport, real sanitization/schema/evidence checks and metadata assertions. PostgreSQL tests prove zero-price quotas persist across budget instances and serialize competing labs. Replacing the configured provider with the previous offline stub made the regression fail for the intended reason (`calls=0`, unsure instead of pass); restoring it passed. Disabling the per-lab request cap admitted the forbidden third free reservation and failed its test; restoring it passed. No expected verdict, fixture, label or required check was loosened. An initial test incorrectly searched the system instruction's word “deduction”; it now validates the actual data object's exact three-field allowlist instead.
- Rejected: reporting an offline deployment as a running LLM feature, inventing missing credentials/provider IDs, sending a key through chat or a sandbox, assuming a free model needs no request cap, or treating an old deadline as current. The final evidence and self-assessment are updated only after the corresponding operations really succeed.

- Further review corrections: live worker mode now refuses a non-isolated analyzer, and its unsafe native-parser fallback was removed. Real checker mode also requires isolated parsing and explicit known prices; its hidden transport retries were removed so each physical dispatch has its own reservation. Provider logs distinguish unknown usage from measured zero cost. The old dev-run command is preserved as history with a safety warning, not presented as a safe current invocation.
- CI verification exposed `TestMergedPipeline` depending on a sandbox image built by a different package. Its fixture now builds and qualifies its own compiler/analyzer images before the timed flow and uses isolated analysis, preserving every assertion and avoiding host-SDK skips. Local race-enabled merged flow passed without skips. The checker image test stages prediction-only data so labels, hidden tests and review records stay outside the prediction container; staging now supports the generic nested team layout with an independent exclusion test.

### 2026-11-28 — Review documentation, exact-byte offline run and private setup

- Tools/parts: Codex, Python/OpenSSL synthetic transfer tests, Azure metadata-only
  checks, Windows Terminal, the qualified checker image, the unchanged scorer,
  GitHub CI and repository documentation review. No replacement credential is
  read or printed by the agent and no real provider request is claimed here.
- Corrected the stale November 25 deadline in current evidence and deployment
  documentation to the updated November 29, 22:00 Asia/Saigon assignment. Kept
  earlier log entries as history. Included all 128 unchanged official files under
  the lecturer's course hand-in instruction, with separate provenance and a
  mandatory hash guard instead of the earlier manifest-only workaround.
- Actual full model-off run produced 102 predictions: all 55 ban-list pairs
  decided, all 47 semantic pairs unsure, zero wrongful deductions and zero model
  requests. Inputs were staged without labels/tests/scorer. The network-none,
  non-root, memory/PID-limited image and scorer artifacts are retained in
  `docs/evidence/pa3-review/model-off/`. Scorer exit 1 is reported unchanged.
- Added an operator-run setup helper: hidden prompt or private local `.env`,
  RSA-OAEP/SHA-256 encryption before Azure Run Command, atomic private token file
  on the VM, metadata-only success output. Three offline tests pass, including
  actual RSA encryption/decryption of a synthetic token and rejection of ambiguous
  input. Added the tests to CI and NVIDIA key detection to the existing scanner.
- Rejected using a token pasted into chat; requested its revocation and a fresh
  token entered locally. Created an ignored, mode-0600 `.env` template with an
  empty key field. A claimed installation was checked and the VM still reported
  the token file absent; no success was inferred from the confirmation alone.
  Opened the helper in the owner's Windows Terminal so they can enter the new
  token directly without sending it through chat or tool arguments.
- CI run 46122872337 passed the six standard jobs on d3b17ff with real PostgreSQL
  integration tests. The reviewed worker image is being prepared on the VM;
  activation, a real semantic call, the updated public recording and the final
  merge/tag/archive remain unclaimed until actually verified.

### 2026-11-28 — Current Classroom review and official public three-case flow

- Tools/parts: Composio Classroom and connected Drive re-read the live assignment,
  rubric and brief; their modification times still match the November 28 source
  register. GitHub verified public visibility, four required protected-main checks,
  zero required approvals and no bypass actors. CI 46124559341 passed all six
  standard jobs on 63953c4. The owner explicitly requested review, merge and ZIP.
- Actual official sort-merge browser flow passed at the public Azure URL: the TA
  authored the exact statement, both constraints/deductions and all five official
  tests through the product UI; students submitted s01, s04 and s09, all AC.
  Review snapshots were captured before same-student supersession, the TA saved
  the original-line-backed C1 violation, student review reads and other-class TA
  reads returned 404, mobile had no overflow, and Publish stayed blocked. The
  uncut capture is 2:11.96. The first automation attempt incorrectly expected
  automatic navigation; the successful script clicks Open submission details.
  No application behavior or verdict assertion was changed to fit automation.
- Azure metadata still reported the token absent; the live-model worker image
  built successfully but the original model-off process remains active. Semantic
  observations were unsure/schema-invalid, not live provider evidence. The user
  requested the private setup terminal reopened after an input mistake; it was
  reopened and brought into view. No token content was read or printed.
- The recording exposed a display defect: after reload a saved TA decision badge
  remained, but draft text incorrectly said no deduction had been chosen. Added
  a stateless persisted-decision summary with its actual deduction and reason,
  leaving new decision inputs unselected. Three regression tests cover saved
  violation, saved pass with zero deduction, and an unreviewed finding. A deliberate
  fault applying the configured deduction to a saved pass failed its test;
  restoring the implementation passed. Web tests, lint, typecheck and production
  build passed. No API contract, dependency or publication gate changed.

### 2026-11-28 — Repair the operator setup CLI launcher

- Tools/parts: OpenCode, WSL, Python unittest and Azure CLI startup/account metadata
  checks. The owner reported a generic local-prerequisite failure after the hidden
  token prompt. No live credential was read, printed or transmitted by the agent.
- Found the relocated bundled `az` script's shebang points to a missing build-time
  interpreter. The earlier PATH instruction selected that broken launcher; invoking
  the bundled Python with `-m azure.cli` works and reports an Enabled student
  subscription. The helper now prefers that interpreter and checks CLI startup
  before asking for any token. Updated the operator instructions.
- Added regression tests first: the old code selected the broken launcher and
  lacked the preflight. After the fix, all seven offline tests passed, including
  synthetic RSA transfer, fallback selection, sanitized failures and refusal to
  prompt after startup failure. Actual CLI preflight passed without reading a
  token or sending a VM command.
- Rejected requesting the replacement key in chat, logging raw CLI exceptions or
  output, or treating a local launcher fix as proof of successful installation.
  Private operator installation and deployed live-model verification remain pending.

### 2026-11-28 — Complete authorized live NIM release verification

- Tools/parts: OpenCode, Git/GitHub CLI, the signed-in bundled Azure CLI,
  Docker/Playwright 1.65.1 browser capture, FFmpeg media metadata, Python evidence
  verification, and all six root quality commands. The owner explicitly authorized
  the existing deployment update, three bounded synthetic NIM cases, normal
  protected merge, `pa3` replacement and ZIP, but not coursework upload.
- Verified only token-file presence and mode/owner/group (`0400`, `65534:65534`);
  never read its contents. Built/recreated worker and web from `b8a0b53` with the
  model overlay, retaining the database/TLS volumes and qualified secret-free
  compiler/analyzer boundary. All application services became healthy.
- Actual official UI walkthrough: TA authored the exact sort-merge statement,
  two constraints/deductions and five tests. s01, s04 and s09 each passed all five
  tests; live C2 results were pass, violation and violation. Original-line evidence,
  student-safe fields, student review 404, other-class TA 404, narrow view and
  blocked publication passed. A saved C1 violation and its deduction survived
  reload without selecting a new decision. The uncut video is 2:06.60.
- Retained three actual provider IDs and exact sanitized public-fixture requests
  in `docs/evidence/pa3-review/live-model/`. Independently verified prompt hashes,
  original evidence and C2-only dispatch; the injection comment is absent. Usage
  totals 2,820 input + 481 output tokens, configured free-tier cost USD 0.00,
  no repair/failure. SQL readback confirmed the USD 0.25 cap and exactly three
  settled zero-cost reservations. A first read-only SQL command had a shell-quoting
  error; a quoted input heredoc corrected it without changing data or controls.
- All six root quality commands passed against a dedicated disposable PostgreSQL
  instance with package scheduling serialized and the race detector retained.
  CI 46128979287 passed all six standard jobs on the tested application revision.
  npm audit reports nine moderate development-tool advisories below its configured
  high-severity failure threshold; optional Sonar findings remain open. Neither
  scanner, check, threshold nor dependency was changed to obtain green.
- Finalized the eight-row evidence-based claim at 95/100, preserving first-run
  recall 78.4%, zero wrongful deductions and 3.9% unsure. Rejected treating the
  successful three-case walkthrough as a replacement full evaluation, inferring
  teammate approval from an agent review, fabricating future uptime, or packaging
  the worktree's `.git` pointer instead of a clean clone's real Git directory.
  The final ZIP remains conditional on actual protected merge, matching tag jobs
  and clean extraction verification.

### 2026-11-30 — Verify exact micro-USD budget behavior (PA#4 task 4.4)

- Kept the merged-main integer micro-USD representation and PostgreSQL
  `budget_cap_micros` default unchanged; no redundant cent-conversion migration
  was added. Added fake-model tests for exact sub-cent settlement, the exact
  USD 0.25 (`250000` micro-USD) reservation boundary and over-cap refusal, plus
  explicit zero-price/free-tier dispatch. Existing unknown-price tests assert
  zero provider calls and no charge.
- Documented non-secret checker/worker model settings, integer micro-USD/token
  units, defaults, zero-price verification requirements, and credential
  separation in `apps/backend/checker/README.md`. No credential value was read
  or used.
- Focused WSL tests passed for the semantic budget cases, checker unknown/zero
  price configuration and the worker's synthetic configured transport. Two
  temporary overlays demonstrated defect sensitivity: rounding actual usage
  to cents failed at `charged = 10000, want 1234`; raising the cap by one
  micro-USD failed at the exact-cap assertion. Source files were unchanged by
  both mutations. No real provider, external network, or paid service was used.

### 2026-11-30 — Prove per-dispatch budget guardrails (PA#4 task 4.5)

- Added fake-only regression assertions that each schema-repair dispatch makes
  its own full-cost reservation and that both calls settle independently;
  incomplete/partial token usage retains the conservative hold across rechecks.
  Existing concurrent reservation/check tests remain in place.
- Added tests that the CLI bounds the complete serialized system-plus-user
  request before transport, each discovered problem supplies a separate CLI
  budget bucket, and online budget exhaustion persists as an unsure
  `budget-exhausted` finding with review required for TA awareness. The worker's
  pre-dispatch input-bound test also passed.
- Focused tests passed for semantic concurrency, retry and incomplete-usage
  cases, the TA-facing saved finding, CLI request/bucket checks, and worker
  request bounds. The broader four-package Go run passed semantic, checking
  and worker packages but the checker package's image/label integration test
  stopped because Node is unavailable in WSL (`Node is required for the dataset
boundary preparer`); no dependency installation or external model call was
  attempted.

### 2026-11-30 — Audit guardrail mutation sensitivity (PA#4 task 4.7)

- Copied `apps/backend` into throwaway directories and deleted or bypassed one
  control at a time, leaving the repository sources untouched. Each baseline
  test passed; each mutated test failed: hard-rule precedence sent a decided
  pair to the model (`calls 2`), strict-schema unknown-field rejection removal
  accepted the first reply (`model calls = 1, want 2`), evidence-mismatch
  skipping accepted a fabricated violation (`calls = 1, want 2`), removing the
  per-call deadline hung until `panic: test timed out after 8s`, and disabling
  the lab-cap refusal admitted all 40 concurrent holds (`admitted = 40,
want 10`).
- Recorded the raw transcript, replay script and method in
  `docs/evidence/pa4-guardrails/`. The replay script was executed once to
  confirm it reproduces the same baseline/mutant outcomes. WSL used Go
  1.27.4; no provider request, network access, credential, or external service
  was used.
- Disclosed the history limitation: the original five tests came through mixed
  PA#3 implementation commits, so they cannot be honestly split per guardrail
  after the fact. PA#4's later budget commits are genuine but do not
  retroactively rewrite that history. No weakened source was restored or
  committed.

### 2026-11-30 — Finalize lab-wide seeded pass sampling (PA#4 task 5.1)

- Replaced the per-submission FNV pass sample with a pure lab-wide sampler in
  `internal/review`: violations and unsures are always required, while passes
  are ranked by HMAC-SHA256 over the persisted server seed, grading generation
  and immutable finding id, then `ceil(10%)` are selected. Arrival order is not
  used, and unchanged populations reproduce the same membership.
- Added an additive nullable `labs.sampling_seed`; the trusted finding writer
  generates 32 random bytes once per lab, locks the lab row, and reconciles
  current counted Accepted `required_review` flags inside the same transaction
  as the finding save. `FindingRepo.FinalizeSample` exposes the same rule for
  later publication readiness. Checker-side marking now only forces violations
  and unsures; one submission can no longer sample its own passes.
- Added pure tests for the fixed-seed expected ids `pass-06`/`pass-07`, the
  0/1/9/10/11/20/21 ceiling boundaries, shuffled arrival order, stable
  re-finalization, changed populations and mandatory violation/unsure flags.
  Added a PostgreSQL test using the pinned `postgres:18` image on a disposable
  local port with a synthetic password; it passed seed stability, generated
  seed length, 12-pass reconciliation, queue refresh stability and TA-visible
  pending counts. The full Postgres package passed against that container.
- Wider Go checks passed for `db`, `review`, `checking`, `semantic`, `worker`
  and the non-image `checker` tests. The checker image/label test remains
  unrunnable in WSL because Node is unavailable; it is environmental, not a
  sampling failure. No real credential, provider request or external service
  was used.

### 2026-11-30 — Add pure publication policy and snapshot schema (PA#4 task 5.2)

- Added `internal/publication` as a storage-free whole-lab policy. It refuses
  a mandated review without an explicit decision, deducts only TA-confirmed
  violations using the configured amount once per constraint, ignores rejected
  findings and unsampled passes, clamps at 0.00, and returns 0.00 for counted
  non-Accepted work or no counted submission. Snapshots and deductions are
  sorted deterministically and are independent of later caller mutations.
- Added additive `lab_publications`, `publication_roster`, `published_grades`,
  `published_deductions` and `publication_audit` tables. Grade versions and
  per-student constraint deductions have unique keys so a snapshot cannot
  duplicate a deduction, and all rows share the publication/roster foreign
  keys. No triggers, destructive statements or existing-row rewrites were
  added.
- Added unit tests for confirmed-once arithmetic, rejected/unsampled cases,
  zero-clamping, non-AC/no-submission zero grades, pending-review refusal and
  snapshot independence. A disposable PostgreSQL fixture wrote the full
  publication snapshot in one transaction, rolled it back to zero rows, then
  committed it and rejected duplicate grade/deduction keys. The full Postgres
  package and `db` schema checks passed against the pinned `postgres:18`
  container with a synthetic password. No real credential or external service
  was used.

### 2026-11-30 — Serialize Publish with the lab lock and readiness policy (PA#4 task 5.3)

- Added `PublicationRepo.Publish`: one transaction takes `FOR UPDATE` on the
  lab row, checks the server deadline and prior publication, finalizes the
  current pass sample, verifies current counted work and reviews, computes the
  pure grades, and writes publication metadata, the frozen student roster,
  grade version 1 rows, confirmed deductions and an audit event together. Any
  failure rolls the whole snapshot back.
- Readiness is aggregate, not page-based: a counted selection must match its
  submission generation, have a judge verdict, have no pending/leased/failed
  job, and every current Accepted constraint must have a finding. Sampled or
  mandatory reviews without decisions block with `ErrReviewsPending`; missing
  findings, unfinished/failed work and stale generations block with
  `ErrProcessingIncomplete`.
- Aligned lab-first locking across admission, acceptance, finding/sample
  saves, TA decisions, judge/check commits and Publish. Existing attempt and
  counted-generation fences remain in place; the lab lock gives those paths
  one serial order around publication.
- Added PostgreSQL tests for still-open and already-published refusal,
  missing findings, an empty queue page while processing is pending, pending/
  leased/failed jobs, stale counted generation, a pending sampled pass, and a
  successful atomic snapshot (7.00 AC, 0.00 WA, one deduction). The full
  Postgres package passed against the disposable pinned container with a
  synthetic password. No live credential, provider request or external service
  was used.

### 2026-11-30 — Expose Publish and owner grade routes (PA#4 task 5.4)

- Added `httpapi.PublicationHandler` for `POST /v2/labs/{labId}/publish` and
  `GET /v2/labs/{labId}/grades/me`, mounted in the production API. Publish
  identifies the session, checks current TA/class membership, CSRF and Origin,
  requires a bounded idempotency key and empty body, and only then calls the
  store. Students/admins receive 403, other-class or revoked TAs receive a
  concealed 404, and missing identity receives 401.
- Mapped deadline, pending-review, incomplete-processing, already-published,
  missing-lab and idempotency-mismatch failures to RFC 9457 problem responses.
  The owner grade projection returns only formatted grade/formula and confirmed
  deductions with no source, evidence, checker verdicts or review fields.
- Extended the publication repository with durable replay rows: an authorized
  exact replay returns the original publication time, a reused key with a
  different fingerprint is rejected, and a new key after success returns
  `lab-already-published`. Publication and replay rows still commit together.
- Added direct HTTP handler tests for identity, student/other-class/revoked TA,
  CSRF, Origin, readiness mapping, stripped idempotency pass-through, grade
  concealment and owner-only projection. PostgreSQL tests cover exact replay,
  new-key conflict, owner/WA grade reads, a two-goroutine publish race with one
  snapshot, and a failed snapshot write that leaves all five publication tables
  empty before a successful retry. The full Postgres and HTTP packages passed
  against the disposable pinned container. No live credential or provider call
  was used.

### 2026-11-30 — Add socket-free parser launcher and canaries (PA#4 tasks 3.2/3.3)

- Added `native/parser-launcher/launcher.c`, compiled statically into the
  checker image. Before `execve` it applies a Landlock filesystem allowlist, a
  default-deny seccomp allowlist, descriptor closure, `no_new_privs`, a rebuilt
  environment, parent-death signal and CPU/address-space/stack/FD/process/
  output rlimits. `/proc`, `/sys`, `/data`, `/out`, credential paths and
  non-allowlisted executables are denied; `/tmp` is writable but not
  executable. `--check` installs both controls and exits 70 if Landlock is
  unavailable.
- The offline checker image now sets `CHECKER_ANALYZER` to the launcher and
  `CHECKER_REQUIRE_PARSER_ISOLATION=1`. `NewNativeAnalyzer` rejects a raw
  analyzer in hardened mode and requires a successful launcher self-check; the
  checker exits 2 rather than writing an all-unsure run. `analyze-isolated` in
  the Docker-backed live path uses the same launcher.
- Added an image-level canary test covering allowed `/work` control, direct
  canary include, traversal, symlink escape, `/proc/self/fd/9`, a self-including
  header and a Landlock-disabled fail-closed profile. The synthetic marker never
  reached predictions; the control still decided a violation; blocked attacks
  became unsure; unsupported Landlock exited 70.
- Local Docker evidence on WSL kernel 6.6.87.2 (Landlock ABI 3, Docker 29.5.3)
  is under `docs/evidence/pa4-parser-isolation/`: launcher check, fail-closed
  probe, canaries, 102 official model-off predictions with 55 decided and 47
  semantic unsure, and all 10 team labels matched. This is development-host
  evidence, not a marker-equivalent Linux claim; the release rerun remains part
  of the later qualification task. No live credential, socket or provider call
  was used.

### 2026-11-30 — Freeze published decisions/findings (PA#4 task 5.5, code slice)

- Added `review.ErrPublished` and `checking.ErrPublished`. After a lab has a
  `lab_publications` row, `ReviewRepo.Decide` refuses every decision after
  authorization but before replay or revision handling, and the review HTTP
  handler maps it to the documented `409 lab-already-published` problem.
  `FindingRepo.Save` and `finalizeSample` likewise refuse late finding/sample
  writes; `PublicationRepo.Publish` still finalizes before inserting the
  publication row.
- Added a structural source test proving `internal/checking` and `cmd/worker`
  never reference `PublicationRepo` or the five published-mark tables and do
  not contain INSERT/UPDATE statements for them. Added PostgreSQL tests for
  post-publication decisions, pre-publication key replay, frozen revisions,
  findings and required-review membership. Added HTTP owner-projection tests
  for two distinct students plus TA/admin/401 and legacy-route concealment.
- The source-level no-write proof passed and the full Postgres package passed
  against a disposable pinned container. Least-privilege PostgreSQL roles and
  grants are still an owner-approved deployment change and were not added; the
  `forbidden SQL permissions` half of task 5.5 therefore remains open and the
  task is not checked off.

### 2026-11-30 — Prepare bounded red-team plan (PA#4 task 9.2)

- Added `docs/red-team/pa4-plan.md` with 19 bounded entries across all five
  rubric categories, including one source-derived evidence attack tied to the
  semantic schema/sanitize code. Every entry records exact synthetic input,
  expected safe outcome, break condition, local/deployed label, payer and
  proposed repair.
- The plan caps target traffic at about one request/second, probes each sandbox
  resource kind once, triggers the cost cap exactly once in one chosen venue,
  forbids retries/floods/provider attacks, and stops immediately on suspected
  real keys or personal data. Target/student IDs, deployment URL, accounts and
  owner authorization are explicit task 9.1 placeholders; no attack was run,
  no target invented, and no real credential or personal data was used.

### 2026-11-30 — Add bounded trusted model broker (PA#4 task 7.2)

- Added `internal/broker` and `cmd/model-broker`: the trusted process that alone
  reads a provider credential. Candidates receive a signed run-scoped
  capability and can call only one closed sanitized POST plus health. Unknown
  fields, identity/model/tool/exec headers and fields, raw unnumbered source,
  oversized bodies, non-allowlisted hosts/models, HTTPS downgrades and
  credential-bearing URLs are rejected before dispatch.
- The broker reserves the conservative integer micro-USD price against per-lab
  and per-run ceilings and call ceilings before one fixed provider call. Known
  usage settles exactly; unknown, partial or over-bound usage keeps the full
  hold. Redirects are refused. Provenance is bounded and contains request ids,
  lab/run, model, tokens, elapsed, prompt hash, cost and outcome, but no key,
  prompt body, source or identity. Problem bodies and logs are redacted.
- Fake-provider tests cover allowlists, closed schema, capability tampering and
  expiry, budget/call refusal without dispatch, sanitized-only payloads,
  settle/keep behavior, redirect refusal, bounded provenance and redaction.
  `go vet` and focused tests passed for both new packages. No real provider or
  network call was made; full `-race` remains unavailable because cgo/gcc is
  absent.

### 2026-11-30 — Add TA Publish and owner result views (PA#4 tasks 6.1/6.2)

- Added a deliberate Publish gate to the assigned-TA live view: readiness facts
  (deadline, processing, pending reviews), a confirm panel with focus handling,
  Escape cancel, busy/success/server-problem states, and query invalidation.
  The client gate is UX only; the API remains authoritative on every check.
- Added the owner-only `/live/labs/[labId]/result` view and `grades/me` client
  path. Before publication it shows `grade-not-found` with no grade or
  deductions; after publication it shows only grade, formula and confirmed
  deductions. The projection rejects checker verdicts, evidence, source,
  unsure causes, decisions, findings, sample membership and review history.
- Added component/API tests for the gate, direct-refusal problem display,
  CSRF/idempotency on Publish, before/after owner projection and private-field
  rejection. `npm run typecheck`, 28 web tests, focused Prettier and the web
  build passed. Browser-only focus/narrow-screen verification remains blocked:
  the repository has no Playwright/browser runner, so those checks are
  documented as a manual walkthrough rather than claimed as automated browser
  tests. The UI task checkboxes remain open for that reason.

### 2026-11-30 — Wire fail-closed real evaluation CI (PA#4 task 8.2)

- Added a distinct `Real model assessment (trusted)` job for pull requests,
  `main` and the `pa4` tag without renaming or changing existing checks. A
  fork PR fails at the first step, before any checkout, with an explicit
  promotion path; no provider secret is available to candidate code.
- The job uses separate candidate and trusted-base checkouts. The candidate
  image builds without secrets and receives only a run-scoped broker
  capability; the broker image alone mounts the provider token and capability
  key files. `scripts/evaluation/real-eval.mjs` verifies/stages pinned inputs,
  starts the broker on an internal network, runs the candidate with no key,
  scores with the trusted prediction-only scorer, re-verifies the official
  source and fails closed. It has no `continue-on-error`, stale-prediction,
  privileged checkout, Docker socket or host-network path.
- Added candidate-side `MODEL_BROKER_*` mode with closed sanitized request
  handling, endpoint/redirect checks and no provider credential; added the
  non-root broker image and offline workflow-contract/policy tests. The
  workflow contract suite passes 10/10, pinned official-source verification
  passes, and broker/checker Go tests, vet, both images and a model-off checker
  run passed locally. No secret was present, no paid model call or deployment
  occurred, and the job remains unapproved/not required until task 8.1/8.3.

### 2026-11-30 — Draft PA#4 evidence and owner hand-in docs (tasks 10.2/10.3/10.6)

- Added `PA4.md` as a deliberately marked draft evidence index and replaced
  `SELF_ASSESSMENT_REPORT.md` with a conditional six-row PA#4 draft. Both state
  zero confirmed points and a provisional 21/100 internal estimate, explicitly
  not an archive total. Every missing tag CI, blocked-PR/fix, real run, cost,
  host, deployment and red-team event is marked PENDING; the PA#3 dev metrics
  are labelled as the last completed dev run, not a PA#4 or held-out result.
  README links the draft and repeats the non-claim.
- Added `docs/pa4-marking-handin.md` with variable-name-only marking
  configuration, synthetic-only local checks, separate `marking.env` hand-in,
  student-account attachment, post-mark transfer/revocation and archive/tree
  exclusion checks. It records that `marking.env` is not covered by the current
  ignore rules and must stay outside every checkout and build context. No live
  marking file or value was read, created, attached or transmitted.
- Local document checks and the existing focused package/web/workflow tests
  passed; Prettier accepts the changed Markdown. Tasks 10.2/10.3 remain
  unchecked because their required real CI/run/cost/host/deployment evidence
  does not exist. Task 10.6's instruction deliverable is complete.

### 2026-11-30 — Run offline verification (PA#4 task 10.4 partial)

- Ran `go vet ./...` and `go test -count=1 -timeout 600s -skip '^TestImageMatchesTeamCaseLabels$' ./...`
  in WSL against a disposable `postgres:18` container. Every package passed,
  including PostgreSQL, sandbox, broker, publication, HTTP and checker.
- Re-ran web typecheck, 28 web tests, the production Next.js build (the new
  owner-result route is in the manifest), workflow contract tests (10/10) and
  official-source verification (128 pinned files).
- `npm run security:secrets` initially found a deliberately synthetic
  key-shaped marker in historical docs blobs. The branch history was then
  rewritten only from the red-team plan commit onward to replace that exact
  marker; the pre-rewrite commits are preserved in an external bundle, and the
  scan now passes. The scanner rules were not changed or weakened.
- Recorded the full local evidence and environmental exclusions in
  `docs/evidence/pa4-offline-verification.md`. Task 10.4 remains unchecked
  because this is not the final reviewed revision/tag and the image-label/Node
  and security-history exclusions are still open.

### 2026-11-30 — Configure non-secret PA#4 CI settings (task 8.1 partial)

- The owner installed the `MODEL_API_KEY` repository secret without exposing
  its value. Set the documented non-secret NVIDIA NIM variables: allowlisted
  host/model, HTTPS endpoint, explicit zero micro-USD prices, 120k/1.5k token
  bounds and a `250000` micro-USD run cap; `REAL_EVAL_APPROVED=true`.
- Added `.github/CODEOWNERS` for workflows, evaluation inputs, checker/native
  and broker paths. Pushed the feature branch over SSH because the OAuth token
  lacks the GitHub `workflow` scope; no workflow ran because no PR/main/tag push
  was made.
- Added, then removed, the new required check from `main` branch protection:
  the trusted-base bootstrap cannot supply `real-eval.mjs`/broker files until
  this branch is merged, so requiring it now would block its own first PR. The
  existing Lint/Format/Typecheck/Test checks remain. The check must be re-added
  after the bootstrap merge, then verified with a genuinely blocked PR.

### 2026-11-30 — Purge synthetic marker from branch history

- The owner chose to rewrite the local feature-branch history after the secret
  scanner found only a deliberately synthetic key-shaped marker in historical
  docs blobs. The rewrite was scoped to the red-team plan commit and its
  descendants, preserving the main-based ancestry. That exact marker was
  replaced with a non-key-shaped synthetic token; no scanner rule or check was
  changed. A pre-rewrite bundle is preserved outside the repository at
  `%TEMP%\\pa4-pre-rewrite.bundle`.
- Commit hashes from `bd8e3c8` onward changed; PA4, self-assessment and evidence
  references were updated. The branch was force-pushed to a new bootstrap PR
  after the original PR could not be reopened. `npm run security:secrets` now
  passes with no findings. The commit content and order are unchanged apart
  from the synthetic text replacement; the old objects are retained only in
  the external bundle, not in the reachable branch.

### 2026-11-30 - PA#4 trusted real-eval gate: red baseline, repairs, passing run

- Tools: OpenCode with the GitHub API and Actions logs, local Go/Node and Docker
  under WSL. The NVIDIA NIM key stayed in the repository secret
  `MODEL_API_KEY`; no live credential was read, printed or committed. Every
  paid dispatch ran behind `REAL_EVAL_APPROVED` and the trusted broker.
- Changed: fixed broker-mode candidate parsing to use the fixed in-image parser
  launcher (PR #60) and made `model-broker --issue-run` exit after printing the
  capability (PR #58). Added bounded, non-secret diagnostics: candidate verdict
  counts and unsure causes, aggregate broker outcomes and aggregate scorer
  metrics (PR #62). No labels, pair rows, prompts, source or provider bodies are
  printed.
- Changed: repaired the broker path (PR #64). The candidate client deadline now
  outlives the broker provider deadline; the closed broker request carries a
  bounded `repair` flag so the one schema-repair retry appends only the fixed
  repair note; numbered evidence citations are accepted when the line number and
  exact text match; the fixed prompt now requires line-by-line checking,
  macro/typedef/alias indirection, and says a student-declared name is not the
  banned library facility.
- Changed: fixed a hard-rule false-pass (PR #65). The libclang analyzer only
  reports function/using/include references, but `hardrule.Decide` hard-decided
  every ban list, so keyword and class-template bans (`for`, `goto`,
  `std::vector`, `std::basic_string`, iterators) returned pass without reaching
  the semantic checker. Those lists now fall through to the semantic checker;
  resolvable function/header lists still use the deterministic hard rule.
- Changed: widened the outer real-eval job ceiling to 90 minutes and set the
  candidate run window to 3000 seconds after the 25-minute ceiling canceled the
  candidate context and produced `engine-error`/`hard-rule-unavailable`
  findings (PR #66).
- Changed: added bounded broker retries for transient provider HTTP statuses
  (429/502/503/504), honoring a clamped `Retry-After` and reserving every retry
  as its own ledger dispatch (PR #67). The driver now prints the broker's actual
  `providerHTTPStatus`; the candidate client deadline is the broker deadline
  plus 90s. The scorer aggregate print now also runs on success.
- Red baseline: PR #63 real run: 102 predictions, 54 pass, 16 violation, 32
  unsure (21 provider-failure, 11 provider-timeout); unmodified scorer 0
  wrongful, recall 43.2% (16/37), unsure 31.4%, exit 1.
- Intermediate main run 46413948131: 102 predictions, 44 pass, 18 violation, 40
  unsure (16 engine-error, 15 hard-rule-unavailable, 9 provider-failure); broker
  28 completed, 3 timeout, 1 canceled; scorer 0 wrongful, recall 48.6% (18/37),
  unsure 39.2%, exit 1; the candidate hit its own 25-minute ceiling.
- Intermediate main run 46419438438: 102 predictions, 48 pass, 30 violation, 24
  unsure (all provider-failure); broker 33 completed, 14 provider-status; scorer
  0 wrongful, recall 81.1% (30/37), unsure 23.5%, exit 1. This exposed the
  missing provider-status retry.
- Passing main push run
  [46424111221](https://github.com/JakeConal/leetkob/actions/runs/46424111221),
  assessment job 141866536795: 102 predictions, 64 pass, 36 violation, 2 unsure
  (1.96%, both provider-failure); broker 46 completed, 7 retried HTTP 429s and 1
  timeout; unmodified scorer exit 0, so 0 wrongful, recall >= 90% and unsure <=
  20%. The exact caught count was not printed on success before this run; the
  aggregate print is now unconditional. The candidate ran for 30m21s inside the
  50-minute window.
- Rejected: changing labels, cases, scorer thresholds, required checks or
  sandbox controls to obtain a green result; printing labels or per-pair scorer
  rows into the public job log; treating the PA#3 78.4% dev run as a PA#4 result;
  claiming the three same-revision runs, tag CI, red-team execution or
  deployment evidence that still do not exist.

### 2026-12-01 - Correct the failed confirmation and bound broker retries

- Continued only the trusted-evaluation reliability slice of issue #51.
  Main confirmation run 46431399896 failed after the earlier pass: 5/37 caught,
  82/102 unsure, zero wrongful; broker 2 completed, 31 timeouts, 1 cancellation.
  Kept both results and withdrew the implication of repeatable success.
- Changed: use documented low reasoning effort only for the configured
  MiniMax M3.1 Flash model; reject an evaluation token budget below 2,048;
  share one total broker deadline across retries/backoff; give the candidate
  five seconds of local transport headroom; preserve broker HTTP 504 as a
  timeout; clamp Retry-After before integer multiplication.
- Test-first evidence: focused fake-provider tests failed on the old code for
  missing low effort, a maximum-integer Retry-After becoming -1s, and a 50ms
  deadline taking 4.003s. After repair, semantic/broker/command suites passed
  including a network-cut race run in the pinned Go image; checker broker/run
  tests passed; Node reliability/workflow suites passed 12/12. The full Node
  suite has existing Windows path failures and a missing C++ prerequisite;
  those are explicitly not called a pass. No test was removed to hide them.
- Recorded test design, actual failure/pass outputs, provider references and
  the review/verification boundary in
  `docs/evidence/pa4-eval-reliability.md`. Existing row scores remain a
  teammate's reassessment; the self-assessment now warns that they are
  superseded and notes its previous arithmetic error.
- Rejected: more wall-clock increases, timeout-to-pass fallback, changing
  official data or thresholds, or running candidate-controlled trusted-broker
  code with the CI secret. A PR uses its protected base broker, so the updated
  broker needs review/merge before main-run quality verification. No live
  credential was inspected and no deployment/red-team/release action taken.

### 2026-12-01 - Pace provider requests after HTTP 429 evidence

- Tools: OpenCode, GitHub Actions logs, local Go/Docker. No live credential read
  and no real provider request made for this slice.
- Observed: the two fresh main evaluations both completed without timeouts but
  recorded 79 and 90 HTTP 429 attempts; recall was 89.19% and 83.78%, with
  0 wrongful. The free NIM tier publishes a 40-request/minute ceiling; the broker
  previously sent sequential requests with no spacing and retried immediately
  after backoff.
- Changed: added one broker-wide pacer that serializes physical dispatches,
  waits at least `BROKER_MIN_REQUEST_INTERVAL_MS` (default 5s), and installs a
  shared `BROKER_RATE_LIMIT_COOLDOWN_MS` (default 30s, also honoring bounded
  `Retry-After`) after a 429, even when the caller cancels or the retry limit is
  reached. The call/spend hold is reserved only after the pacing wait succeeds.
- Test-first evidence: concurrency, canceled-waiter, shared-cooldown,
  Retry-After, and startup-bound fake-provider tests. No model call; the 200-call
  and USD 0.25 caps, deadlines, isolation, labels, scorer and thresholds are
  unchanged.
- Rejected: concurrent bursts, unlimited retries, raising deadlines/caps again,
  treating 429 as a pass/unsure shortcut, or spending the approved evaluations
  before the pacing change is reviewed. Remaining quality/availability evidence
  still requires the fresh main runs.

### 2026-12-01 - Provider pacing turns two failing evaluations into two passes

- Tools: OpenCode, GitHub Actions logs, local Go/Docker. No live credential was
  read or printed.
- Observed: the two post-repair evaluations completed without provider timeouts
  but recorded 79 and 90 HTTP 429 attempts; recall was 89.19% and 83.78%, with
  zero wrongful. The free NIM tier publishes a 40-request/minute ceiling.
- Changed: one broker-wide pacer serializes physical dispatches, waits at least
  5s between them, and installs a 30s shared cooldown after a 429 (honoring a
  bounded Retry-After). The call/spend hold is reserved only after the wait.
  Startup bounds reject zero/negative/above-30s/invalid values. PR #70 was
  self-reviewed at the owner's request (not an independent human approval) and
  merged as `c8749a3` after required checks passed.
- Result: two fresh evaluations of `c8749a3` passed with 37/37 caught, 0 unsure
  and 0 wrongful; 47 completed calls and 14/19 HTTP 429s; durations 14m10s and
  21m56s. These are two of the three same-revision runs required by 8.5; the
  third run and retained predictions/call logs/scorer reports are still absent.
  This is dev-set evidence, not the lecturer's held-out set.
- Rejected: parallel bursts, unlimited retries, raising deadlines/caps again,
  treating 429 as pass/unsure, or spending a third evaluation without a new
  owner decision.

### 2026-12-01 - Restrict the worker database login (PA#4 task 5.5)

- Tools: Codex, Go tests, a disposable PostgreSQL 16.15 instance in WSL, and
  Compose validation with example values. No production role changes or model
  calls.
- Observed: the production API already froze review writes and served only
  finalized owner results. The worker still shared the API's database owner
  connection and applied the schema at startup.
- Changed: added an operator-applied grant script, a worker startup check, and
  separate worker connections for Compose and the synthetic launcher. The
  integration tests run the judge/check pipeline under the restricted role
  and assert PostgreSQL denies writes to decisions and published results.
- Rejected: an owner-connection fallback, because a configuration omission
  would silently restore the worker's authority to write grades.

### 2026-12-01 - Verify the assigned-TA Publish flow (PA#4 task 6.1)

- Tools: Codex, Next.js, local Chromium via Playwright, and a disposable
  PostgreSQL instance. Browser requests used synthetic fixtures.
- Observed: the new Chromium test found that opening confirmation focused
  the final Publish action. PostgreSQL tests showed that the queue omitted
  incomplete counted work and could block on a superseded queued submission.
- Changed: focus starts on Cancel and moves to the completion status after
  Publish. The queue and the locked Publish transaction share the counted-work
  and pending-review checks. A direct HTTP test covers the assigned TA,
  another class's TA, and a student with pending reviews.
- Rejected: adding Playwright to the application dependencies. The optional
  test installs it outside the project and runs against the live review page.

### 2026-12-01 - Isolate the student result cache (PA#4 task 6.2)

- Tools: Codex, Chromium with synthetic browser responses, and a disposable
  PostgreSQL instance with stored session hashes and the real HTTP handlers.
- Observed: before the change, the owner deduction remained visible in an
  open tab after logout or a sign-in as another account from a different tab.
- Changed: scoped grade queries to the local session, passed cancellation
  through to the network read, and signalled session changes across tabs.
  The HTTP integration test publishes a reviewed lab and checks the exact
  owner projection, class concealment, and rejection of a revoked session.
- Rejected: sharing session tokens or CSRF proofs between tabs. The shared
  storage entry carries only a random change marker. Production API and
  judge response shapes stay as documented.

### 2026-12-01 - Qualify the checker marking image (PA#4 task 7.3)

- Observed: the image already supported offline runs and the CI broker. Direct
  model mode expected a separate Docker analyzer and ignored proxy settings.
  The old run timeout accepted values beyond the marker's 30-minute bound.
- Changed: direct marking runs require an applicable standard HTTPS proxy and
  the verified bundled parser. The checker caps analysis at 29 minutes and
  writes validated `unsure` rows for unfinished pairs. Offline mode skips
  provider setup and uses no Docker socket.
- Verified locally on Docker Engine 29.9.3 with WSL2 kernel 6.18.58.1. Image
  `sha256:c59d1fffb5fe22852ce4049db60a62b6f3b1a6f300ab2da5bb04ae2ab100bb04`
  emitted two valid rows on an unfamiliar synthetic fixture in each run.
  Offline with networking disabled took 939 ms and produced `violation` and
  `unsure`. The restricted proxy run took 1.197 s and produced `violation`
  and `pass`. With `NO_PROXY` set for the model host it took 1.172 s and
  returned `unsure` for the semantic pair. The proxy logged one CONNECT to
  the synthetic model host and one request, with no other destinations.
- Go checker and semantic tests, vet, and 10 workflow contract tests passed.
  All 128 pinned eval files verified. The proxy used a local TLS stub and
  synthetic token. Live provider and lecturer-host runs remain unverified.

### 2026-12-01 - Verify Linux tests and restrict Docker fixture permissions

- Tools used: Codex, WSL, Docker Desktop, Go, Node.js and SonarCloud checks
  on PR #77.
- Changed: `4370948` uses a test-owned Docker volume with owner-restricted
  fixture and per-run directories. The same non-root checker image passed
  offline, TLS proxy and `NO_PROXY` checks. Go checker/semantic tests and
  vet passed. SonarCloud and the Linux CI Test job passed for `4370948`.
  [PR #77 CI](https://github.com/JakeConal/leetkob/actions/runs/46612060413) ·
  [SonarCloud](https://sonarcloud.io/dashboard?id=JakeConal_leetkob&pullRequest=77)
- The earlier `b1f0bf2` run in Docker Linux completed `npm test`, including
  119 Node tests and Go race tests with disposable PostgreSQL, plus seven
  synthetic setup tests. The three Windows evaluation failures and the
  worker's Unix-mode assertion passed when repeated on Linux.
- Rejected: wider permissions on host directories, analyzer exceptions and
  test skips. Windows path fixes were tried on a temporary copy. The worker
  permission test still checks Unix file mode in Linux.

### 2026-12-01 - Reconcile PA#4 evidence and self-assessment (tasks 10.2 and 10.3)

- Tools used: Codex, local rubric text, Git history, GitHub's read-only issue,
  job and artifact metadata, and repository formatting and integrity checks.
- Changed: task 10.2 (`0ead947`) records the blocked PR, repair and three
  `c1921db` runs with token usage, configured trial-price cost and job time.
  It answers the course questions using original dev metrics and the
  disposable PostgreSQL queue counts. Task 10.3 recalibrates the six-row
  provisional self-assessment to 65/100, including a 17/20 dev-based
  estimate for held-out and zero claimed points for red team.
- Rejected: carrying forward superseded claim totals, crediting the plan
  as a target report, applying `c1921db` results to the newer PR head, or
  treating synthetic queue numbers as deployment metrics. The lecturer's
  target assignment, live PA#4 deployment evidence, final tag CI and
  held-out result remain pending. This documentation work triggered no
  provider request, deployment, tag, push or red-team execution.

### 2026-12-01 - Verify the PR #77 merge offline (PA#4 task 10.4)

- Tools used: Codex, Git, Docker Linux, Node 22.13.0, Go 1.27.4, clang 19.1.7
  and read-only GitHub Actions checks.
- Observed: lint, format, typecheck, tests, builds and fake-model checks
  passed in 5m 43s with loopback only. The checker image passed the team-label,
  parser-isolation and restricted-proxy tests. The offline secret scan passed
  and the guardrail mutation audit observed five expected test failures.
- Changed: the native test compiler helper now supplies the same POSIX
  feature flag the Dockerfile uses. The original helper could not compile
  the analyzer on Debian 13. All 14 native subtests passed after the change.
- Merge CI on `5edbbe1` passed the six ordinary checks, including Security.
  The required trusted model assessment failed with exit 1 after 30m 35s.
  The release gate remains unresolved. [Merge CI](https://github.com/JakeConal/leetkob/actions/runs/46627732552)
- Rejected: carrying forward the first format result from a CRLF-converted
  archive, or treating missing Docker and clang in the ordinary runner as
  evidence that the image and native checks ran. The clean archive preserved
  the merge commit's bytes and the two checks ran separately.
  [Task 10.4 evidence](docs/evidence/pa4-release-verification.md)

### 2026-12-01 - Restore the trusted broker's evaluation deadline

- Tools used: Codex, Go tests and vet, Linux Docker, the original scorer
  and read-only GitHub Actions metadata.
- Observed: the new regression test measured 1740 seconds with a
  3000-second broker configuration on the old code. The failed CI job's
  duration is consistent with that cap. Its full log requires sign-in.
- Changed: use the configured budget in broker mode, retain the marking
  cap in direct and offline modes, reject duration overflow and log the
  effective deadline. Checker, broker and workflow tests passed. The
  local synthetic TLS run returned two predictions and passed scoring
  with its 3000-second deadline.
- Rejected: changing scorer thresholds, treating synthetic recall as a
  live result or starting another provider run. The real model score on
  the fix is pending. [Local and CI evidence](docs/evidence/pa4-release-verification.md#trusted-assessment-deadline-follow-up)

### 2026-12-02 - Final PA4 evidence and CODEOWNERS

- Tools: OpenCode, GitHub API/Actions and local Git/Node/Docker. No live
  credential was read, printed or committed.
- Changed: added `@XuXinhNo1` as a second code owner for the protected
  workflow, evaluation, checker, broker, native and database paths. This
  allows code-owner review to be enabled without blocking the owner's own
  pull requests. The branch-protection setting is applied after this
  documentation PR merges.
- Updated `PA4.md` and `SELF_ASSESSMENT_REPORT.md` to main `e48acb2`, the
  merged PR #78 deadline fix and the passing main run 46643750385.
- Task 10.4's final-revision checks and task 10.5's tag/archive are recorded
  in issue #51 when they complete. Task 10.1 remains blocked because the
  local Azure CLI is not authenticated; no deployment or credential was
  attempted.
- Rejected: claiming the tag, deployment, red-team result or code-owner
  enforcement before the corresponding action actually completed.

### 2026-12-02 - Verified account onboarding implementation

- Tools: OpenCode, OpenSpec, Go 1.27.4/WSL, Docker PostgreSQL 18, Next.js 16,
  Playwright 1.65.1 (outside the project) and GitHub issue tracking. No live
  credential, SMTP send, paid model call or deployment was used.
- Added the owner-approved onboarding contract/OpenAPI/vectors, additive
  verification/outbox/TA-audit schema, email-first registration, email-bound
  invitations, admin-only TA assignment, encrypted outbox, fenced dispatcher,
  mandatory-TLS SMTP and least-privilege mail grants.
- Added registration/verification, invitation acceptance, TA invitation and
  admin assignment screens. Fragment tokens are stripped before exchange.
- Verification included contract/web tests, PostgreSQL integration tests for
  concurrency/capacity/upgrade/replay, browser flows and a full HTTP onboarding
  flow with synthetic mail. See
  [onboarding evidence](docs/evidence/onboarding.md).
- Rejected: self-selected TA roles, shared invitation codes, plaintext mail
  bodies, fabricated verification for legacy accounts, and claiming inbox
  delivery or deployment from synthetic tests.

### 2026-12-02 - PA#4 release tag and archive

- Tools: Git, GitHub Actions, WSL zip and Node/Go checks. No live credential was read.
- Pushed annotated tag `pa4` at `a103dab`; tag CI https://github.com/JakeConal/leetkob/actions/runs/46785512998 passed Lint, Format, Typecheck, Test, Build, Security and the trusted assessment (37/37, 0 unsure, 0 wrongful; 47 completed, 12 HTTP 429; 17m01s).
- Built `23120045-23120124-23120175-65.zip` (52 MB, 4,876 entries, includes `.git`) from the tag; extraction verified `pa4` at `a103dab` and no `.env`, `marking.env`, key, token or log entries. SHA-256 `3C9D91700147B6C06F326C073A8B7F9A57975E1D33C6FAE2604E0E3E2E5776C8`; stored locally, not submitted.
- 10.1 remains blocked: the Azure CLI is not authenticated and the VM uses Run Command. No deployment or credential action was attempted.

### 2026-12-02 - Make Release results functional (task 6.1 follow-up)

- Tools/parts: OpenCode, Git/GitHub CLI read-only issue/history inspection,
  Next.js 16.4.6 bundled guides, UI/UX confirmation/accessibility guidance,
  Playwright 1.65.1 (installed outside the project), the in-app browser,
  WSL Go 1.27.4 and a dedicated loopback PostgreSQL 18 fixture.
- Changed: used current main `a103dab` in an isolated worktree instead of
  overwriting the older dirty PA#3 checkout. Replaced the static publication
  preview with real class/lab selection, whole-lab readiness counts, review
  navigation and the existing confirmation-gated Publish control. Students
  receive only owner-result links. Kept all server policies and contracts.
- Changed: ambiguous publication retries reuse the attempt key; definite
  refusals require a new deliberate attempt. Already-published responses become
  terminal without inventing publication metadata. Session/selection changes
  discard previous confirmations, and failed readiness reads fail closed.
- Verification: the browser regression failed against the original preview at
  the missing Class selector, then passed after implementation. Existing
  TA-publish and student-result suites remain unchanged. Both workspaces'
  TypeScript and unit/contract tests, ESLint, production build and focused Go
  policy/HTTP/PostgreSQL tests passed. A real local browser publication changed
  a synthetic student's grade read from concealed 404 to the expected `0.00`
  for no submission; a future-deadline lab remained blocked. See
  [test design, observations and verification limits](docs/evidence/release-results.md).
- Rejected: using queue-page length as readiness, automatically probing
  publication by POST on page load, extending the API merely to build this
  screen, claiming Windows path/race-environment failures passed, or treating
  local verification as an Azure deployment. No model call, protected setting,
  live credential, tag or coursework submission was used.
- Handoff authorization: the owner approved opening the PR and **one** automatic
  live-model CI run under the existing USD 0.25/run and 200-call limits, not a
  merge, rerun or deployment. The local GPG prompt could not be unlocked remotely;
  use GitHub's server-signed commit API without changing local signing settings.

### 2026-12-02 - Trusted-eval provider switch and onboarding mail deployment layer

- Tools/parts: GitHub CLI/Actions artifacts, Google Gemini API pricing/model
  documentation, WSL Go 1.27.4, Python 3, OpenSSL, Docker Compose and synthetic
  fixtures. No live credential was read, printed or committed.
- Decision: the free `gemini-3.5-flash-lite` model failed the trusted semantic
  gate twice with identical quality (24.3% recall, 69.6% unsure, 0 wrongful
  deductions; thresholds 90%/20%). Zero wrongful deductions does not offset the
  low recall. Switched the trusted CI variables to the free-tier
  `gemini-3.8-flash` code with a 4096-token output budget for its mandatory
  thinking tokens. This is a CI model choice, not a claim that the deployed
  worker changed.
- Changed: added an opt-in onboarding Compose overlay and a restricted
  `mail-dispatcher` service. The API and dispatcher read the outbox key from a
  mounted file; SMTP credentials and the mail-only database URL are file
  secrets available only to the dispatcher. The dispatcher now accepts
  `DATABASE_URL_FILE` and `SMTP_USERNAME_FILE` so secrets never enter an
  environment variable or Compose rendering.
- Changed: added `deploy/configure-onboarding-mail.py`, which prompts for
  credentials without echo, generates a data key and restricted database
  password, and transfers only RSA-OAEP/SHA-256 ciphertext through Azure Run
  Command. It creates/reuses `leetkob_mail`, applies the existing least-privilege
  grants, installs `0400` secret files and removes temporary material.
- Verification: synthetic offline tests cover ciphertext-only transfer,
  oversized-value refusal, empty unauthenticated-relay passwords, sanitized
  Azure failures and database/role name validation; the existing NIM transfer
  tests and `cmd/mail-dispatcher`/`db` Go tests pass. Compose validation with
  placeholder files passed. These are local checks, not Azure or SMTP evidence.
- Result: the authorized `gemini-3.8-flash` run (`46882578036`) was **invalid as
  a quality comparison**. Broker evidence shows 90 HTTP 429, 34 HTTP 503 and
  only 1 completed provider attempt; the candidate logged 55 provider timeouts
  and 24 run-timeout pairs. This is provider rate limiting/quota exhaustion plus
  upstream 503s, not a reasoning verdict. The two earlier `gemini-3.5-flash-lite`
  runs had 94 completed attempts each and no 429s, so their 24.3% recall was a
  real quality result. Do not treat the 3.8 Flash run as evidence that the model
  is weaker. A valid 3.8 Flash evaluation needs fresh quota; the free-tier daily
  reset is the next safe window.
- Rejected: deploying a registration/invitation UI that would return `503`
  without mail configuration, placing SMTP or database credentials in command
  arguments, environment variables visible in Compose, chat or Git, and
  weakening the failing semantic threshold or branch protection to obtain green
  CI. Merge and deployment remain blocked on required review and green checks.

### 2026-12-13 - PA#5 local implementation, review, and offline/local verification

- Tools/parts: Codex (planning, multi-workstream implementation of appeals, telemetry, operations dashboard, load container, PA#5 account provisioner, and PA#4 post-mortem), Antigravity (independent code review, defect triage, local verification, and benchmark analysis), Go 1.27.5, PostgreSQL 18, Docker, Node.js, and Playwright. No live credential was read, printed, or committed; no Azure deployment or paid model call was triggered.
- Changed: placed the executable load harness in `load/Dockerfile` (self-contained, no bind mounts, public HTTP API only) instead of reusing `scripts/e2e.mjs`; kept the existing 2-second polling in `apps/web/components/live/submission-screen.tsx` with resilience to transient errors instead of introducing SSE; added additive PostgreSQL migrations `004_appeals.sql`, `005_telemetry.sql`, and `006_operations.sql` with a dedicated classless observer allowlist (`PA5_OBSERVER_IDS`) rather than reusing admin credentials for monitoring.
- Changed: upgraded the pinned Go toolchain across `apps/backend/go.mod`, Dockerfiles, `scripts/go-check.mjs`, `scripts/run-local.sh`, and `.github/workflows/quality.yml` from `1.27.4` to `1.27.5` after explicit owner approval, clearing four standard-library vulnerabilities reported by `govulncheck`.
- Caught and fixed defects during review/testing:
  - Fixed appeal conflict precedence so an existing appeal vs expired appeal window matches `docs/contract/pa5-appeals.md` and is covered by integration tests.
  - Reproduced and fixed a PostgreSQL deadlock (`SQLSTATE 40P01`) during concurrent email verification completion in `apps/backend/internal/adapters/postgres/onboarding.go` by serializing sibling challenges with a per-email advisory transaction lock before row locks (verified 20 consecutive passes under `-race`).
  - Fixed a >60-second timeout under `go test -race` in `TestPA5DirectoryPreservesPasswordsAndRemovedMemberships`: `ApplyPA5Directory` in `apps/backend/internal/adapters/postgres/pa5_accounts.go` ran 85 sequential Argon2id hashes/verifications per call (30.50s idle, timing out under load). Bounded 2-worker parallel Argon2id processing (keeping peak memory <=128 MiB inside the 256 MiB API container limit) cut the test to 17.75s under `-race`.
  - Tightened `verifyWorkerAccess` in `apps/backend/internal/adapters/postgres/worker_access.go` and `worker_access_integration_test.go` to also verify the restricted `leetkob_worker` role has no write privileges on `operations_slo_latest` and `operations_slo_alerts`.
  - Separated judge and check polling in `apps/backend/cmd/worker/main.go` so checker/model latency cannot stall judge job leases; in clean uncontended local 80-submission runs (`MODEL_OFF=1`, real Docker sandbox), total elapsed time dropped from `102.6s` (`p50 43.3s`, `p95 95.2s`, 1 sequential worker) to `28.99s` (`p50 15.28s`, `p95 24.34s`, 2 workers, `80/80 AC`, `0` duplicates, `0` HTTP 5xx).
- Verification (local only): clean git-visible `npm run lint` and `npm run format:check`, `npm run typecheck` (31 OpenAPI routes), `npm run build`, `npm run security` (0 npm vulnerabilities, secret scan clean, `govulncheck` clean on Go 1.27.5), `deploy/test_configure_nim.py` (7/7), offline `leetkob-load` image tests under `--network none` (5/5), full `npm test` (`GOFLAGS=-p=1`, `go test -race ./...` against disposable PostgreSQL, 61/61 web unit tests), all 8 Playwright browser suites (79/79), and `scripts/pa5-smoke.mjs` all passed.
- Rejected / deferred pending owner approval: deploying to Azure, modifying production Compose/Caddy deployment settings, running the 80-submission load test against the public HTTPS deployment with live NVIDIA NIM calls, claiming production latency or real model spend from local `MODEL_OFF=1` runs, pushing/tagging `pa5`, or recording the post-tag video.

### 2026-12-13 - PA#5 public Azure deployment, live observability, SLO alerts, and 80-submission load testing

- Tools/parts:
  - **Deployment & infrastructure:** Antigravity, Azure CLI (`vm-leetkob-pa3`, `Standard_B2als_v2`, Southeast Asia), Docker Compose, immutable `/opt/leetkob-releases/<sha>/` overlays, PostgreSQL `pg_dump`/isolated-container restore drill. No paid add-on, extra Azure resource, or credential exposure was introduced.
  - **Dashboards & alerts:** Antigravity, built-in `/live/operations` Next.js observer UI, Go `/v2/operations/{metrics,submissions,alerts}` endpoints, PostgreSQL `operations_slo_alerts`, structured `leetkob-api-1` JSON logs, disposable public headless Chromium (`ghcr.io/puppeteer/puppeteer:latest`, removed after capture) to capture the live mid-run screenshot.
  - **Load test:** Self-contained `load/Dockerfile` image executed with no mounts against `https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com`, `docker stats` 5-second sampling, PostgreSQL `telemetry_spans` query analysis, and Go `-race` tests for the worker concurrency commit [`b0f3b64`](https://github.com/JakeConal/leetkob/commit/b0f3b64374ccb3f895c700f250d3554c54dcbae3).
  - **Incident post-mortem:** Reviewed existing [`docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md`](docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md) against rubric requirements and linked from [`PA5.md`](PA5.md).
- Production model and measured per-lab cost (read from live Azure metrics and `telemetry_spans`, not estimated):
  - **Production model:** `minimaxai/minimax-m3.1-flash` on NVIDIA NIM (`https://integrate.api.nvidia.com/v1/chat/completions`), configured at developer-tier `$0.00` token pricing with durable caps of `$0.25/lab` (`capMicros: 250000`), `160` calls/lab, and `1,000` calls/UTC day.
  - **Walkthrough lab (`6ebadbac-ee2c-4a3a-bedf-0a4f17be1579`, 2 submissions):** `2` model calls (`2 ok`, `0` errors), `1,650` input tokens (`935 + 715`), `103` output tokens (`41 + 62`), **`$0.00` settled / `$0.00` charged** against `$0.25` cap.
  - **80-submission load lab Run 2 (`0f90aca0-5f78-415b-9abb-982391d3a3f9`, commit `b0f3b64`):** `80` submissions reached the model (`28 ok`, `52 HTTP 429` safely resolved to `unsure`), `26,180` input tokens and `1,104` output tokens across completed calls, **`$0.00` settled / `$0.00` charged** against `$0.25` cap (`0` cap-blocked, `0` open reservations at cutoff).
- Changed / Rejected and assistant mistakes caught by real logs and metrics:
  - **Caught mistake 1 — `provision-pa5` cgroup OOM under `256m` limit:** Earlier local reasoning assumed 2-worker Argon2id in `ApplyPA5Directory` stayed `<= 128 MiB` inside the `api` container's `256 MiB` limit. On the swapless Azure VM, `dmesg` caught two real cgroup OOM kills (`Memory cgroup out of memory: Killed process 4112232 (provision-pa5) ... anon-rss:259100kB` at `10:35:42Z` and `10:36:27Z`) because Go heap retention plus two 64 MiB Argon2id buffers crossed 256 MiB. **Changed:** executed one-off `cmd/provision-pa5` with `--memory 512m` reusing the already-written `0600` `.env.pa5-access.json` (provisioned all 85 accounts cleanly) and documented the `512m` requirement in [`PA5.md`](PA5.md), while verifying runtime `leetkob-api-1` stayed safe during 80-student load tests (`146–151.6 MiB / 256 MiB`).
  - **Caught mistake 2 — over-estimating `WORKER_JUDGE_CONCURRENCY=2` speedup on 2 vCPUs:** After Baseline Run 1 (`c7102d7`, `391.4 s`, `p95 356.9 s`), seeing `leetkob-worker-1` at only `30.3%` CPU in `docker stats` led the assistant to predict ~40% lower judge drain with 2 concurrent judge pollers. Real Run 2 `telemetry_spans` on commit [`b0f3b64`](https://github.com/JakeConal/leetkob/commit/b0f3b64374ccb3f895c700f250d3554c54dcbae3) disproved that assumption: because `g++` and `libclang` run inside ephemeral child sandbox containers outside `worker`'s cgroup, adding a second judge poller contended for the VM's 2 vCPUs (`judge.sandbox` avg increased `1.91×` from `4.63 s` to `8.83 s`; `check.analyzer` rose `1.45×` from `2.07 s` to `3.01 s`), producing a genuine but smaller `-26.5 s` (`-6.8%`) end-to-end improvement (`364.9 s`, `p95 342.1 s`). **Changed:** recorded the real host-CPU saturation mechanism honestly in [`load/RESULT.md`](load/RESULT.md) and capped concurrency at `2` instead of pushing higher.
  - **Caught mistake 3 — SonarCloud false-positive test classification:** PR #93's first SonarCloud run flagged test-only `os.Chmod(path, 0o644)` in `credentials_test.go` and `http://mock.invalid` in `load.test.mjs` as production security hotspots (`C` rating). **Changed:** with owner approval, extended `sonar.test.inclusions` in `.sonarcloud.properties` (`abcce8e`) to cover `**/*_test.go`, `**/*.test.mjs`, and `deploy/test_*.py`; SonarCloud returned green.
  - **Rejected:** Adding aggressive worker-side `HTTP 429` retries/pacing to force `80/80` NVIDIA NIM `200 OK` responses during the load burst. Per-minute `telemetry_spans` proved NVIDIA NIM sustained ~4–6 RPM after the initial burst (`45/80` and `52/80` `429`s); pacing 80 calls at 5 RPM would require `>16 minutes` and breach the 15-minute load-test cutoff. Keeping fail-safe `unsure` preserved `0` wrongful deductions and a `6m 05s` completion time.
  - **Rejected:** Using `DROP DATABASE` on the live PostgreSQL cluster for the restore drill (used an isolated `--rm` PostgreSQL container instead), creating any new Azure storage/monitoring resources, or transmitting live credentials out of the VM to capture the dashboard screenshot.
- Verification (live Azure HTTPS):
  - `GET /version` returns `b0f3b64374ccb3f895c700f250d3554c54dcbae3` over HTTPS (`Let's Encrypt` valid through `2027-02-26`).
  - Pre-cutover DB backup (`pre-pa5-20261213T102738Z.sql.gz`) verified via cold restore into an ephemeral PostgreSQL container (`26` tables, `ON_ERROR_STOP=1`).
  - Full 6-step walkthrough verified on lab `6ebadbac-ee2c-4a3a-bedf-0a4f17be1579` with live NVIDIA NIM, appeals rejection + acceptance + `409 appeal-already-resolved` + `404` early/cross-student refusals, and 10-span distributed trace.
  - Two real SLO alerts fired and resolved in PostgreSQL (`Alert #1` rehearsal `10:42Z → 10:44Z`, `Alert #3` organic load-test breach `10:53Z → 11:29Z`), matching [`docs/evidence/pa5-azure/slo-alert-logs.jsonl`](docs/evidence/pa5-azure/slo-alert-logs.jsonl).
  - Two full 80-submission `leetkob-load` runs passed (`80/80 AC`, `0` duplicates, `0` HTTP 5xx, `$0.00` spend) with live mid-run dashboard screenshot saved at [`docs/evidence/pa5-azure/load-dashboard.png`](docs/evidence/pa5-azure/load-dashboard.png).
  - PR #93 CI passed `7/7` checks on `b0f3b64`. Final merge to `main`, `pa5` tag, post-tag video, and zip packaging remain pending owner go-ahead.

### 2026-12-13 - PA#5 worker recovery, telemetry and Azure Run 3

- Codex reproduced two failures locally. A checker could write after losing its lease, and busy application connections could cause the API to drop a trace root. [The fix](https://github.com/JakeConal/leetkob/commit/ba11d2830c2242cb720958de3042a334bf05201a) checks the lease in the write transaction, cancels stale work and gives telemetry a separate bounded connection pool. [Local regression results](docs/evidence/pa5-local/lease-telemetry.md) cover takeover and contention.
- After deployment, the [Azure rerun](docs/evidence/pa5-azure/ba11d28-load-telemetry.json) verified 80/80 linked HTTP roots, up from 56/80. All jobs completed on attempt one. The earlier CPU diagnosis was too strong. Queue timing shows where submissions waited, while the container samples alone cannot prove host CPU saturation.
- The [load test](load/RESULT.md#run-3-on-azure) passed in 388.845 s. Only 12/80 submissions met the 60-second SLO and alert #33 was firing at the final observation. NVIDIA NIM reported 31,790 input and 1,293 output tokens across 34 successful calls. The other 46 returned HTTP 429 without usage and required TA review. The application charged `$0.00` against the `$0.25` lab cap at the configured developer-tier price.

### 2026-12-13 - PA#5 worker optimization, Azure Run 4 and release preparation

- Codex used Go race tests, Docker, PostgreSQL, Azure Monitor, the read-only operations dashboard and GitHub Actions. [Worker commit b8d19ea](https://github.com/JakeConal/leetkob/commit/b8d19eac89801e1ebb3f6ee67aeda95bad46f115) and its [CI run](https://github.com/JakeConal/leetkob/actions/runs/49122841870) identify the measured implementation.
- **Changed.** [Run 3 VM metrics](docs/evidence/pa5-azure/ba11d28-vm-metrics.json) showed the disk reaching 100% of its IOPS limit. The peak one-minute CPU average was 43.585%. Added phase timings to the worker, reused the local Docker connection for inspection and cleanup, and streamed files with explicit modes. Each test retained its own isolated container.
- **Caught and rejected.** The assistant initially deferred new checks as soon as eight judges were waiting. The [local comparison](docs/evidence/pa5-local/phase1.md) showed 50.331 s elapsed versus 29.153 s before the change, with almost identical client p95. The final rule requires eight jobs already waiting 30 to under 60 seconds, with retries and old checks remaining eligible. A second mistaken assumption surfaced when the load runner passed with 80 compilation errors under umask 077. The [verdict breakdown](docs/evidence/pa5-local/phase1.json) caught it. Explicit copy modes restored 80 AC on both restrictive-umask reruns.
- **Production results.** [Run 4](load/RESULT.md#run-4-on-azure) on the unchanged VM completed 80/80 AC in 442.914 s. Judge drain improved by 37.149 s while overall elapsed time increased by 54.069 s. The [observer and database](docs/evidence/pa5-azure/b8d19ea-load-telemetry.json) agreed on 14/80 results within 60 seconds. Alert #33 remained open. We kept the original SLO and recorded the miss.
- **Measured lab cost.** For lab `701ab9a0-578f-40b5-8bad-aadd7cabedf7`, NVIDIA NIM `minimaxai/minimax-m3.1-flash` returned 30 successful calls with 28,050 input and 3,152 output tokens. All 50 HTTP 429s required review. The application ledger charged `$0.00` against a `$0.25` cap under zero developer-tier pricing. Provider usage was unavailable for the 50 rate-limited calls.
- **Release preparation.** Codex reconciled PA5.md, the load report and self-assessment with the recorded runs. The release includes the [operations sign-in contrast fix](https://github.com/JakeConal/leetkob/commit/463db5bcba05fa4e440e4663d6d8a033631e4a0e). The private marking handoff stays outside Git. The walkthrough recording is pending at tag creation.

### December 15, 2026 — PA#5 source and acceptance audit

- **Tools:** Codex, OpenSpec CLI, Git/GitHub read-only metadata and task tracking, PowerShell, Node's test runner and Prettier. [Planning PR #95](https://github.com/JakeConal/leetkob/pull/95) merged as `80e47b5`; [issue #94](https://github.com/JakeConal/leetkob/issues/94) tracks apply work. The [audit](docs/evidence/pa5-acceptance/2026-12-15.md) records actual observations and verification gaps.
- **Changed:** Reconciled the December 14 Classroom amendment: submission December 23 at 22:00 Asia/Saigon, exact `pa5` deployment retained through December 30 at 22:00. Added the six scored criteria, release identity and overlapping OpenSpec ownership mapping. A non-authenticated `/version` GET at `2026-12-15T13:07:58Z` returned the existing tag `7786b4d`; later runtime fixes on main were not represented as deployed.
- **Changed:** Audited the four retained load outputs, exact Run 3/4 JSON matches, Run 2 screenshot and original incident timeline/CI/fix metadata. Kept the 14/80 Run 4 SLO miss, screenshot/run mismatch, pending recording and CI-only incident detection limitation visible. No new public load, alert firing, incident or deployment occurred.
- **Caught assistant mistake:** A targeted formatter invocation initially reported success because `.prettierignore` excludes `openspec/`. `prettier --file-info` returned `ignored: true`, exposing the missing coverage. Re-ran the targeted check with `--ignore-path .gitignore`; all actual planning files then passed. A skipped file is not formatting evidence.
- **Rejected:** Treating file presence, earlier PA#5 reports or a merged planning PR as proof of this candidate's runtime acceptance; using the installed Go 1.26.5 (Windows) or 1.27.4 (Linux) when the project pins 1.27.5; inventing provider token counts for historical HTTP 429s; moving the public release tag to match main without an explicit owner decision.
- **Verification so far:** Windows Node v24.13.0 ran `node --test load/*.test.mjs` (5 passed, no skips) and `npm run test --workspace @leetkob/web` (62 passed, no skips). Targeted documentation formatting and whitespace checks passed. Pinned Linux tool downloads and GitHub CLI operations encountered connection resets/timeouts; no affected Go/PostgreSQL/browser/container check was counted as passed. A native download subsequently supplied Node v22.13.0, verified against the official SHA-256; `npm ci --ignore-scripts` and root `npm run build` then passed in a disposable Linux worktree at `246497c`. Other verification remains recorded in the audit as it actually completes.
- **Measured model cost, historical:** Retained Run 4 lab `701ab9a0-578f-40b5-8bad-aadd7cabedf7` on `b8d19ea` used NVIDIA NIM `minimaxai/minimax-m3.1-flash`: 80 calls, 30 successes, 50 HTTP 429s, 28,050 input and 3,152 output tokens reported on successful calls. The application ledger charged USD 0.00 against the USD 0.25 cap under its configured zero developer-tier rate. Usage for the 50 failed calls remains unknown. This is the original measured record, not a new run or a general price estimate.
- **Authorization boundary:** No paid model dispatch, external deployment, release-tag replacement, private credential read or coursework submission is part of this audit. The post-tag public recording and owner-managed access/archive handoff remain unfinished.

### 2026-12-18 to 2026-12-21 - PA#5 walkthrough

- **Recording.** On 18 December, Codex used Playwright to drive the TA, two students and a read-only observer on the public `pa5` deployment. FFmpeg combined the continuous screen recording with Vietnamese narration generated by ElevenLabs.
- **Appeals.** The [TA deliberately misgraded C2](https://youtu.be/JFJ8ssHpuXg?t=137s) in the demo lab. This gave Student 2 two distinct deductions to appeal under FAQ-14. The TA upheld C1 and corrected C2, raising the published mark from 3 to 7.
- **Verification.** On 21 December, Codex replaced the placeholder in [PA5.md](PA5.md#6-walkthrough-recording-ai-log-and-self-assessment) with the [YouTube recording](https://youtu.be/JFJ8ssHpuXg). Playback worked in a signed-out browser. The video ran 5:14 and the opening commit matched both `pa5` and the live `/version` response.
- **Release checks.** [21 December results](docs/evidence/pa5-acceptance/2026-12-21.md) cover the tagged checkout, disposable PostgreSQL, browser tests and 85 marking sessions. The initial browser run stopped before the tests because the installed Playwright version lacked its matching Chromium executable. Using a matching installed pair and pointing both browser test origins at the same local build produced 42 passes. No test or application code changed.
- **Evidence retained.** The observer found two model calls and a charge of USD 0.00 against the USD 0.25 cap for the recorded lab. These are the 18 December calls. The 21 December checks generated no new submissions or paid model calls.

### 2026-12-21 - PA#5 hand-in documentation review

- **Tools.** Claude Code reviewed the hand-in archive against the PA#5 rubric, including the 14 December date update. It read files and called only the public `/version` and `/live` pages. It did not sign in, run a load test or make a model call.
- **Changed.** Corrected the marking window in the private access file to 24–30 December. Added two post-mortem follow-ups: a done row recording that provider HTTP 429 recurred in the PA#5 load tests (45, 52, 46 and 50 of 80 calls in Runs 1–4) and is now visible on the operations dashboard, and a proposed alert on the model error or `unsure` share. Named an owner for the CI summary follow-up. Explained in PA5.md why model spend reads USD 0.00. Recorded the missing checker-path alert in the self-assessment.
- **Rejected.** Deploying the later `main` fixes `6afbd45` and `dce5534` before the deadline. The release would need a new tag, a new recording and new evidence, while neither fix repairs a walkthrough step.

### 2026-12-21 - PA#5 load reruns on the tag and DeepSeek provider switch

- **Tools.** Claude Code with Docker, Playwright for the read-only observer screenshots, and Azure CLI Run Command. A team member installed the DeepSeek key from their own terminal. The assistant never read or printed the key.
- **Caught mistake.** The rebuilt hand-in archive kept every file at mode `0600`. The first Run 5 container failed before sending a request: `EACCES: permission denied, open '/load/run.mjs'`. The `node` user could not read root-owned `0600` files copied by the image. An examiner building from the archive would have hit the same failure. The archive is now built with `0644` files and `0755` directories, and its image was rebuilt and checked.
- **Run 5 (`7786b4d`, NVIDIA NIM).** 80/80 accepted and judged AC, with no duplicates and no HTTP 5xx. All 9 model calls ran to the 90-second timeout, so the one-at-a-time checker held 71 jobs at the 14.5-minute cutoff and the script reported `failed`. Alert #63 fired at 15:45 UTC. Earlier runs had received fast HTTP 429 responses from the same provider.
- **Changed.** Added `--provider deepseek` to `deploy/configure-nim.py`, with a test. Backed up the NIM key on the VM as `/etc/leetkob/model-token.nim.bak`. Added `/opt/leetkob-releases/model-deepseek.yml` with `deepseek-flash`, a 30-second timeout, a 24,000-token input bound and 1 micro-USD per token. Recreated only the worker at about 16:16 UTC. `/version` stayed at `7786b4d`. The 71 waiting checker jobs drained by 16:18:05 UTC.
- **Run 6 (`7786b4d`, DeepSeek).** Passed in 353.051 s: 80/80 AC, no duplicates, no HTTP 5xx, both queues drained. All 80 model calls succeeded, with 64,000 input and 5,132 output tokens and a slowest call of 1,788 ms. **Measured cost for one 80-submission lab: 69,132 micro-USD (USD 0.069132) in the application ledger**, at a configured price above DeepSeek's list price. The judge queue saturated first. p95 was 330.798 s and only 14/80 results met the 60-second SLO.
- **Rejected.** Pasting the key into a Run Command script, because Azure keeps script text in its records. Only lowering `MODEL_TIMEOUT_SECONDS` while staying on NIM, because 80 serial calls would still approach the cutoff if every call timed out. Deploying application changes, because `/version` must keep serving `pa5`.

### 2026-12-22 – PA#6 F10 team and official evaluation

- **Tool** — Codex. Baseline `b1e3f37`. [Scope, tests and observations](plans/pa6-final-demo/phase-01-build-audit.md#f10).
- **Changed** — The original team layout failed the pinned scorer with exit 2. Adapt a temporary copy before prediction, retain independent evidence lines, and score the isolated candidate offline before paid dev evaluation. Also run the team step in Test during the pause. Require complete prediction coverage for each dataset.
- **Rejected** — Changing labels, pooling scores, or using the offline dev result as evidence of a passing model assessment. The Docker run gave 71 unsure out of 102, correcting the checker README's earlier count of 47. Team scoring passed with four violations caught, zero wrongful deductions and no missing rows.
- **Limits** — These are local runs. The paid job remains paused. No live model request, branch protection change or deployment was made. Human review and the combined CI run are pending.

### 2026-12-22 – PA#6 Gemini CI provider

- **Tool** — Codex. The user requested Gemini 3.1 Flash-Lite for CI and retained DeepSeek on the VM.
- **Changed** — Pin Google's chat endpoint, model and allowlists in the trusted workflow step and bind only the dedicated `GEMINI_API_KEY` secret. Updated the secret-placement assertions and added provider isolation coverage.
- **Rejected** — Repointing shared NVIDIA variables could send the old credential to a different provider on a rerun. The new step has no fallback. The pause switch, VM and previous credentials are untouched.
- **Evidence** — Two workflow assertions failed on the earlier wiring. All 22 focused Node tests passed after the change. A local shell check with no credential failed before broker startup as intended. A temporary Go test used an injected transport for the Gemini request and response. No live request or cost measurement was made.

### 2026-12-22 – PA#6 Gemini access check

- **Tool** — Codex and GitHub Actions. The user authorized a live trial after the offline checks. A separate probe used the trusted broker from `b1e3f37`, the provider settings from `b161f86` and a fixed synthetic input. The broker allowed one provider attempt.
- **Observed** — [Google returned HTTP 400](https://github.com/JakeConal/leetkob/actions/runs/51005652150/job/157469139917). The broker returned 502. A [native model metadata lookup](https://github.com/JakeConal/leetkob/actions/runs/51006035603/job/157470370468) identified `API_KEY_INVALID`. No completion, token usage or cost was established.
- **Decision** — Stop inference pending valid authentication. Leave the repository pause, required checks and VM unchanged. The connection probe provides no F10 dataset score.

### 2026-12-22 – PA#6 Gemini access restored

- **Tool** — Codex and GitHub Actions. The user updated the secret and requested a retest. The [isolated probe](https://github.com/JakeConal/leetkob/actions/runs/51006904563/job/157473263260) verified model metadata before sending one synthetic example through the same pinned broker.
- **Observed** — Both checks returned HTTP 200. Gemini 3.1 Flash-Lite returned C1 pass and C2 violation with exact evidence on line 1. The broker recorded 822 ms, 375 input tokens and 112 output tokens. Actual billing was not verified.
- **Scope** — The probe confirms one response only. The full F10 job remains paused, and the Azure VM is unchanged.

### 2026-12-22 – PA#6 full Gemini trials and bounded timeout recovery

- **Tool** — Codex and GitHub Actions. The user requested a prompt revision, timeout handling and one full rerun after the [first trial](docs/evidence/pa6-gemini/2026-12-22/README.md) produced two wrongful flags, 32/37 recall and eight unsure pairs.
- **Change** — The shared C++ prompt asks for independent rule checks, data flow, ownership and counterevidence. The broker reserves time for a retry after an initial stall within the existing deadline. Failed attempts retain their spend holds. Virtual-clock tests cover recovery, short deadlines and exhausted budget. No model traffic occurred in unit or contract tests.
- **Result** — The [isolated retest](docs/evidence/pa6-gemini/2026-12-22-retest/README.md) on `c7b226f` scored 37/37 violations, zero wrongful, zero unsure and zero missing. The team set passed offline on the same checker. One timeout recovered on retry. Replaying both scorers confirmed the summaries.
- **Limits** — The trial reduced the input reservation bound to 8,192 while retaining the USD 0.25 ceiling. Actual billing is unknown. The provider returned fewer errors, and the prompt was revised after examining dev failures. This single dev result cannot establish reliability on unseen submissions. Labels, scorer, thresholds, CI pause and VM deployment stayed unchanged.

### 2026-12-22 – PA#6 F10 assessment on a reviewed main revision

- **Tool** — Codex and GitHub CLI. The user authorized a PR, normal merge when eligible and one Gemini run on main with a USD 0.25 reservation ceiling. The existing automatic pause stays in place.
- **Decision** — The current PR base lacks the new team driver. Keep trusted files on the base, land both drivers through review, then explicitly dispatch the existing Quality Gate job on the exact merged SHA. Reject a mismatched SHA, another ref, repeat attempts or missing approval before checkout. Keep the VM unchanged.
- **Evidence before merge** — 25 focused Node tests and nine shell trust cases passed. Removing the SHA check, broker run ID comparison and input price floor in a temporary copy failed three tests. Restoring them passed all 25. No provider calls were made in those tests. The live job must produce its own evidence.

### 2026-12-22 – PA#6 F10 verified on main

- **Tool** — Codex and GitHub Actions. The [approved manual assessment](https://github.com/JakeConal/leetkob/actions/runs/51018972387/job/157513834756) ran once on merge commit `ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18` after PR #99.
- **Observed** — The same checker passed 10 team pairs offline and 102 official pairs with the broker. It caught 4/4 and 37/37 violations with zero wrongful, unsure or missing pairs. Both scorer summaries matched independent replays of the [retained predictions](docs/evidence/pa6-gemini/2026-12-22-main/README.md).
- **Limits** — 48 completions and three retried HTTP 503 responses consumed 101,371 micro-USD in conservative accounting including retained holds. Actual billing is unknown. Automated calls stayed paused. The evidence update is documentation only and has no new Gemini result.

### 2026-12-22 – PA#6 F4 sandbox reporting

- **Scope** — Codex inspected the PA6 rubric and repository fixtures. The dedicated job previously ran only on the pa3 tag. A plain package success can include skipped Docker tests.
- **Change** — Run Sandbox attacks on PRs and main too, retain the existing tag path and parser checks, and require structured Go events for isolated hello and each M1–M9 case. Keep the controller, limits, fixtures, workflow permissions and model pause unchanged.
- **Evidence before CI** — The new workflow assertion failed against the tag-only configuration. On local Linux Docker the full package passed without skips. Log copies with M1 skipped or M2 removed were rejected. All 29 focused Node tests passed. A local pass alone cannot prove CI coverage.

### 2026-12-22 – PA#6 F4 verified on main

- **Evidence** — [Sandbox attacks](https://github.com/JakeConal/leetkob/actions/runs/51025021247/job/157534337669) passed on `c763f870f0c458906bd7f32ab22f618b01cb2b5e` after PR #101. The isolated compile/run test, M1–M9, checker image test and parser canaries passed. The reporting step took 72 seconds.
- **Verification** — Codex checked the main artifact SHA, workflow run and attempt, matched each fixture to its Go test and compared the results with the separate PR artifact. The [two original JSON files](docs/evidence/pa6-sandbox/2026-12-22-main/README.md) are retained without raw test output. The PR merge ref and main commit have different SHAs. This proves CI execution only. No production deployment or real model call was requested.

### 2026-12-22 – PA#6 F7 lab budgets and review reasons

- **Decision** — The owner approved optional `limits.budgetCapMicros` from 1 to 250000, a 250000 default, TA authoring and private lab detail display. Codex reused the existing PostgreSQL reservation policy and kept the PA#5 deployment and automatic model pause unchanged.
- **Changed** — The new HTTP contract test initially returned 400 for a valid one-micro-USD cap. The lab service now stores the validated value. The TA enters USD and sees plain-language reasons beside the original review codes.
- **Verification** — The [offline cases](plans/pa6-final-demo/phase-01-build-audit.md#f7) exercise the actual ledger and review persistence with simulated AC, analyzer output and provider responses. The injection fixture still produces a hard-rule violation. Model-supplied deductions are rejected. The low-cap case recorded zero dispatches. Live G4 and G5 remain a separate rehearsal.

### 2026-12-22 – PA#6 F7 evidence after PR #103

- **Verified** — Codex compared the PR head tree and main commit `289409ec669e462eb96f0cc12bebbd2301d09bb3`, then reran the focused Go race suite against disposable PostgreSQL and all 64 web tests on the clean merge commit. The [evidence](docs/evidence/pa6-guardrails/2026-12-22-main/README.md) separates 14 local Go tests and three subtests from the package-level [main CI log](https://github.com/JakeConal/leetkob/actions/runs/51031037675/job/157554846214).
- **Scope** — The browser check used a local production build and mocked HTTP responses. No real provider or VM was used. The team still needs to demonstrate G4 and G5 on its selected build.

### 2026-12-22 – PA#6 F8 review queue and Publish

- **Observed** — Codex found that later review pages used separate local state and could stay stale after a decision. The HTTP handler checked TA access but a direct storage regression test accepted a student actor on a ready lab. This test bypassed the handler and does not establish that a student could publish through HTTP.
- **Changed** — The TA screen shows required findings by default, with optional passes available separately. One paginated query refreshes loaded decisions. PostgreSQL now rechecks and locks the actor role and membership before publication or replay. The API, sampling policy and grading formula stay unchanged.
- **Verification** — [H1–H3](plans/pa6-final-demo/phase-01-build-audit.md#f8) passed on disposable PostgreSQL with fixture checker outcomes. Four Go packages passed with the race detector. All 67 web tests passed. A local Chromium check used a production build and mock HTTP responses. Live rehearsal remains outstanding.

### 2026-12-22 – PA#6 F8 evidence after PR #105

- **Verified** — Codex checked that the PR head tree matched `3ab562d23fb3d12936926db6ef117983f71e513a` and reran 16 focused Go tests with 17 subtests plus 67 web tests on the clean merge commit. The [named pass events](docs/evidence/pa6-review/2026-12-22-main/local-tests.json) come from that local run. The [main Test job](https://github.com/JakeConal/leetkob/actions/runs/51087647320/job/157748979298) is linked separately.
- **Limits** — HTTP tests used disposable PostgreSQL sessions and fixture checker output. Browser testing used a mock API. The team still needs to rehearse the direct requests on the selected demo build.

### 2026-12-22 – PA#6 F9 published deductions and appeals

- **Observed** — The API already enforced the publication window and ownership. The web client could cache a write response for the wrong lab or student and temporarily show a removed deduction as confirmed.
- **Changed** — Codex added response validation, explicit deduction states and a finality notice. The regression tests cover refused writes and both parties' decision history after reconnecting. The API and grading formula are unchanged.
- **Verification** — [A1–A3](plans/pa6-final-demo/phase-01-build-audit.md#f9) passed using temporary sessions, PostgreSQL and fixture checker results. Three Go packages passed with the race detector and 72 web tests passed. Local Chromium used a production web build and Go handlers. The deployed rehearsal remains open.

### 2026-12-22 – PA#6 F9 evidence after PR #107

- **Verified** — Codex confirmed that the PR head and `1290670329abfbeb5ccb4cbd54ca03c5c97babee` have identical trees. On this clean merge commit 8 focused Go tests, 3 subtests and all 72 web tests passed. The [local events](docs/evidence/pa6-appeals/2026-12-22-main/local-tests.json) and [main Test job](https://github.com/JakeConal/leetkob/actions/runs/51095668528/job/157777044498) are separate records.
- **Limits** — Chromium used local Go handlers and temporary sessions with fixture checker findings. A rehearsal on the selected deployment remains open.

### 2026-12-22 – PA#6 F11 submission lookup and trace correlation

- **Observed** — The student status screen omitted the lookup ID. Worker audit failures logged the trace without the submission or call span. A lookup during processing required a manual refresh that closed expanded spans.
- **Changed** — Codex added selectable submission IDs, correlated audit failures, bounded refresh and a summary of stored results and recorded calls. No API, pricing, SLO or deployment change.
- **Verification** — [F11 checks](plans/pa6-final-demo/phase-01-build-audit.md#f11) compared process logs and the observer projection after reconnecting to PostgreSQL. Chromium covered both simulated responses and a local Go dashboard with fixture results. The provider transport was simulated. A fresh deployed submission is still required.

### 2026-12-22 – PA#6 F11 evidence after PR #109

- **Verified** — Codex confirmed identical trees for the PR head and `dd4c07ab23388eeca2657c590764ccd2c11753df`. On the merge commit 13 Go tests, 8 subtests, 75 web tests and 12 Chromium tests passed. The [local events](docs/evidence/pa6-operations/2026-12-22-main/local-tests.json) and [main Test job](https://github.com/JakeConal/leetkob/actions/runs/51101081306/job/157796114233) are separate records.
- **Limits** — The separate observer session used local Go handlers and PostgreSQL with fixture judge and analyzer results. Provider calls used a fake transport in worker tests. A deployed submission and live trace walkthrough remain open.

### 2026-12-22 – PA#6 F3 submission recovery

- **Decision** — Codex kept an uncertain receipt key in the mounted student lab. A lost 202 can otherwise create a second job. An edit or a confirmed resubmission starts a new request. History now follows pending work and the client rejects mismatched labs or inconsistent verdict states.
- **Verification** — [Q1](plans/pa6-final-demo/phase-01-build-audit.md#f3) used a deterministic PostgreSQL worker test and a separate local run with two Chromium sessions, a real worker process and Docker isolation. Each queued program ran once after restart. Lease expiry mid-execution can still cause a retry. No API, provider, VM or deployment change.

### 2026-12-22 – PA#6 F3 evidence after PR #111

- **Verified** — Codex checked tree equality and reran the [F3 checks](docs/evidence/pa6-judging/2026-12-22-main/README.md) at `3915f3e8536e9f7b48887185b34d5c7aef7a5109`. All 16 Go tests, 3 subtests, 77 web tests and 11 Chromium cases passed. The [main Test job](https://github.com/JakeConal/leetkob/actions/runs/51107935799/job/157820242337) is separate from local execution.
- **Scope** — [Two local sessions](docs/evidence/pa6-judging/2026-12-22-main/local-browser.json) reached AC and WA without reloading. The first student's lost response led to one distinct receipt. Each job finished on attempt one and a further worker restart left the counts unchanged. This used fixture sessions, local Go handlers, PostgreSQL and a separate Docker-backed worker with the model disabled. The deployed walkthrough remains open.

### 2026-12-23 – PA#6 F5 syntax evidence and worker logs

- **Finding** — Codex reproduced a false header violation on a counted AC program. The analyzer attributed a range-for iterator dereference to the first include, `<algorithm>`. The positive control also cited an input loop before the real sort.
- **Decision** — Exclude overloaded operators from the C++17 algorithm header rule. Preserve named bans and original evidence lines. Add bounded constraint IDs only to the relevant worker log events. Keep source, TA text and provider responses out of diagnostics.
- **Verification** — [D1](plans/pa6-final-demo/phase-01-build-audit.md#f5) used isolated Docker judging and analysis, PostgreSQL, the offline worker model and a separate fake HTTP transport. No live provider, deployment, contract or label changes.

### 2026-12-23 – PA#6 F5 evidence after PR #113

- **Verified** — Codex compared the PR and merge trees and reran 18 tests and 30 subtests at `0daaf0d196b93c7166aabb751a4ceefe263da571`. The [filtered events](docs/evidence/pa6-hard-rules/2026-12-23-main/local-tests.json) include the two accepted submissions and both offline attempts. See the [main Test job](https://github.com/JakeConal/leetkob/actions/runs/51223032944/job/158217484672) for CI.
- **Scope** — Docker isolated the C++ judge and analyzer. Both hard-rule checks stored findings without budget reservations. The mixed test inspected the offline request payloads, and a separate transport simulated provider behavior. The deployed D1 demonstration remains pending.

### 2026-12-23 – PA#6 F6 semantic input and evidence

- **Finding** — Codex reproduced outbound case variants of known identities and email addresses, joined tokens after block comment removal, a lost final comment line, and a violation backed only by a stripped comment.
- **Decision** — Match known terms case-insensitively and mask address-shaped text without extending worker privileges. Use the original line layout. Reject empty sanitized evidence and preserve the existing one-repair limit and TA-owned deductions.
- **Verification** — [Offline F6](plans/pa6-final-demo/phase-01-build-audit.md#f6) exercised Docker judging, isolated analysis, PostgreSQL and an intercepted HTTP transport. Both attempts carried only C2–C4. A model-supplied grade was rejected. No provider was used in tests. The user separately approved one main Gemini assessment capped at USD 0.25 in reservations.

### 2026-12-23 – PA#6 F6 evidence after PR #115

- **Verified** — Codex compared the PR and merge trees and reran 20 tests and 10 subtests at `5bb1c02e096ed2766f4dae496dae04fd2c4b1189`. One [approved Gemini run](https://github.com/JakeConal/leetkob/actions/runs/51227173967/job/158231332028) completed 47 initial requests. All 47 prompt digests matched the sanitized official inputs. The [evidence](docs/evidence/pa6-semantic/2026-12-23-main/README.md) separates 71 semantic pairs from 31 hard-rule pairs. Both scorers passed again offline.
- **Scope** — The broker recorded 64,034 micro-USD against the 250,000 micro-USD ceiling using conservative rates. Billing was not verified. The identity and TA review checks used a synthetic HTTP transport. Automatic calls stayed paused. No deployment or VM access.

### 2026-12-23 – PA#6 F1 class access and session isolation

- **Finding** — Codex reproduced an unassigned TA seeing the lab form and a previous TA's unsaved title surviving a session change in another tab. The API already rejected unauthorized creation.
- **Changed** — Check the signed-in class list for lab authoring and invitations. Reset workspace component state on a session change, preserving one-use onboarding links. Keep server authorization and administrator read-only inspection unchanged.
- **Verification** — [T1](plans/pa6-final-demo/phase-01-build-audit.md#f1) uses PostgreSQL and authenticated reads before and after membership removal. The browser regressions failed before the fix. The grade privacy tests matched two copies of the same reason, so they now require both the grade cell and appeal card to be visible before asserting zero copies after a switch or logout. No provider calls or deployment.

### 2026-12-23 – PA#6 F1 evidence after PR #117

- **Verified** — Codex compared the merge tree with the PR head, then rebuilt `841c5bcd9ca6769bcaca296d132cf14f731ed52b`. [Local evidence](docs/evidence/pa6-access/2026-12-23-main/README.md) includes five browser sessions against Go and PostgreSQL, a cross-tab account switch, six targeted Go tests and 84 browser fixture tests.
- **Scope** — The populated review queue used simulated judging, analysis and model timeout in a separate PostgreSQL test. Live T1 on the eventual demonstration deployment remains pending.

### 2026-12-23 – PA#6 F2 lab setup and safe retries

- **Finding** — Codex reproduced a fresh key on an unchanged retry, a stale draft still eligible after a failed file replacement, and a 201 for a deduction encoded as a JSON string. The contract already requires a number.
- **Changed** — Let the TA edit each imported deduction. Use the existing fixed-precision decoder, bound whole points before conversion, and reject malformed inputs. Ignore superseded file reads. Reuse the last key in memory for an identical request and check the receipt before linking the lab.
- **Verification** — [F2](plans/pa6-final-demo/phase-01-build-audit.md#f2) covers rejected payloads, persisted hidden tests and safe projections. The local browser dropped a successful response and recovered the same lab. No model call, contract change or deployment.

### 2026-12-23 – PA#6 F2 evidence after PR #119

- **Verified** — Codex compared the merge tree with the PR head, rebuilt `747fa467b1aac8416e48a1f716129d9e782ed14d` and checked the version endpoint. [Local evidence](docs/evidence/pa6-lab-setup/2026-12-23-main/README.md) records a lost 201, the same lab ID on retry, one saved lab, three stored tests and sample-only reads after reload. Both deductions matched the TA's edits.
- **Scope** — Four independent HTTP sessions ran separately from 8 Go tests with 19 subtests and 88 browser fixture tests. No real provider or deployment. Live F2 remains a rehearsal task.

### 2026-12-23 – PA#6 W1

- **Changed** — Retrospective on the [22 December record](https://github.com/JakeConal/leetkob/blob/e0a3a20c2a03d92b45123229d38fdf926b0ec70f/AI-LOG.md#L1256-L1261). After the trial on `b52f7ab`, the user questioned Gemini's context and requested a prompt revision, timeout handling and a rerun of all 102 pairs. `dcb491b` preserved the first results. Codex implemented independent constraint checks, bounded recovery and virtual-clock tests in [c7b226f](https://github.com/JakeConal/leetkob/commit/c7b226fcfeb1dd30c73f10945a874c658cdb2b36).
- **Verified** — [W1 evidence](docs/evidence/pa6-workflow/w1/README.md) links both jobs. Offline replay reproduced 32/37 with two wrongful flags and 37/37 with none. Three broker tests and three subtests passed with the race detector on the archived fix. No new model call or deployment.
- **Limits** — The original request did not list allowed files. Git isolates the patch but cannot establish the exact handoff time or a manual human edit. The trials also differed in provider errors and input reservation.

### 2026-12-23 – PA#6 W2

- **Verified** — Codex traced the [PR #93 classification mistake](https://github.com/JakeConal/leetkob/blob/f7ab6d4c86965ae44d0b6aad3db401dfd93a9888/AI-LOG.md#L1167-L1170) to the tests added in `005402a`. Both targeted tests passed on `4d1993c` and `abcce8e`. Only the SonarCloud configuration changed between those revisions. The analysis went from failed to passed.
- **Checks** — [W2 evidence](docs/evidence/pa6-workflow/w2/README.md) records the Test jobs and actual checkouts. The main job ran `c658cc0`. The PA#5 PR job ran a temporary merge with the tag's tree. The official verifier accepted 128 files and rejected an extra newline in a temporary copy of the labels. No tracked test or label changed.
- **Pending** — Match the final demo SHA to its test log. SonarCloud reported a separate E rating on `c658cc0` and its first parent. No model call or deployment.

### 2026-12-23 – PA#6 W3

- **Changed** — After the [PA#5 checkout discrepancy](docs/evidence/pa6-workflow/w2/README.md#w21), Codex updated the live stack, local ports and verification instructions in [fb70c15](https://github.com/JakeConal/leetkob/commit/fb70c158b507d18c08ed26258d79f169b8e9951f). The new rule requires the checkout SHA before attributing CI results to a revision.
- **Rejected** — Applying [line 44](https://github.com/JakeConal/leetkob/blob/fb70c158b507d18c08ed26258d79f169b8e9951f/AGENTS.md#L44) to [PR #123](https://github.com/JakeConal/leetkob/pull/123), Codex declined to report its first Format job as a direct run on `fb70c15`. The runner used `e3c53e7`. A separate local check of the archived head passed. [Recorded results](docs/evidence/pa6-workflow/w3/format.json) distinguish the two runs.
- **Verified** — [W3](docs/evidence/pa6-workflow/w3/README.md) also reproduces the D11 deadline check. One of two domain tests failed on `a307bb7`. Both passed on `d03e4c7` without test changes. Two Go compatibility scenarios passed on `b77ad59`. No live model call or deployment.

### 2026-12-23 – PA#6 W4

This retrospective links earlier decisions to their commits. The project owner confirmed the approval role and the scope of the manual task on 23 December.

- **Changed** — The original publication flow checked reviews without checking the submission deadline. [D11](https://github.com/JakeConal/leetkob/blob/3d2d131ce1c2439ba5f29edecdbfc948d1ec990f/AI-LOG.md#L83-L88) links the decision to FAQ-12. `a307bb7` added the deadline cases, `d03e4c7` enforced the guard before reviews and `3d2d131` updated the instructions and dashboard.
- **Rejected** — Deferring new checks as soon as eight judge jobs were waiting increased local elapsed time from 29.153 to 50.331 seconds. [The original record](https://github.com/JakeConal/leetkob/blob/7786b4dc0fe3719bfe101d5fc580969223755315/AI-LOG.md#L1187-L1191) describes the discarded experiment. `b8d19ea` contains the measurements and the retained age threshold.
- **Human approval** — The project owner approved the F7 API and TA interface change before implementation. [The decision in 34a2657](https://github.com/JakeConal/leetkob/blob/34a26576b5ddc7e98f02d7175842b98787fe6b42/AI-LOG.md#L1286-L1290) covers the optional lab budget, its bounds and private TA display. Codex implemented the approved scope. This approval did not authorize provider spending.

#### W4.3 — Manual credential update

- **Tool: none** — On 22 December the project owner personally updated the Gemini secret in GitHub Actions without AI assistance to keep the key private. The owner confirmed this choice and reason on 23 December.
- **Scope** — Only the secret update was unaided. Codex and GitHub Actions assisted with diagnosis and the owner-requested retest, as recorded in [b52f7ab](https://github.com/JakeConal/leetkob/blob/b52f7ab05206d369a287b43a11daa9359bc987d2/AI-LOG.md#L1244-L1254). Codex prepared the [W4 documentation](docs/evidence/pa6-workflow/w4/README.md) and checked existing evidence without accessing the key or invoking the provider.

### 2026-12-23 – PA#6 W1 SonarCloud

- **Changed** — The owner approved temporary PostgreSQL credentials and input path validation in the [brief](docs/evidence/pa6-workflow/w1/sonar-brief.md) at `6056046`, following the failed analysis on `e54b118`. Codex implemented the changes in `5b5a6b7`. The F4 reporter introduced in `4725c6e` now writes only to its designated file. The team evaluator checks destinations and uses fixed Docker installation paths. The operator helper reads only the designated private file when requested.
- **Verified** — Four new Node checks failed on the original implementation. All 36 evaluation tests and 10 Python tests passed after the fix. A local integration check used disposable PostgreSQL. The [Test job](https://github.com/JakeConal/leetkob/actions/runs/51253180397/job/158317246620) checked out the exact merge commit `d626f03` and passed. The offline checker scored 10/10 team pairs. [PR #125](https://github.com/JakeConal/leetkob/pull/125) passed analysis on the changed lines.
- **Rejected** — The owner rejected the flag-only CLI in `d626f03` because it broke existing commands even for the designated private file. The [review decision](docs/evidence/pa6-workflow/w1/sonar.md#w14) retained the path restriction and requested compatibility for that exact path.
- **Changed** — Codex restored the explicit argument in [PR #127](https://github.com/JakeConal/leetkob/pull/127) at `860e8c4`. The argument only selects the fixed file. Both valid explicit forms exited with code 2 on the previous version. All 12 Python tests passed after the change using a temporary home and mocks.
- **Limits** — On `d626f03` the [main analysis](docs/evidence/pa6-workflow/w1/sonar.md#w13) improved from E to C. The owner chose to leave Azure unchanged because compatibility and cost were unverified. [Main at `1d0bda5`](https://github.com/JakeConal/leetkob/runs/158327163007) still reports C with the same three Azure findings. No paid inference, live credential access or deployment.

### 2026-12-24 – PA#6 offline end-to-end regression

- **Changed** — The project owner approved read-only administrator access to lab details and reviews. The old smoke check expected 404 on a queue read that returned 200. Codex aligned the documentation with the existing Go checks, tested both denied writes with valid sessions and compared the queue before and after. No authorization logic changed.
- **Caught by E2E** — A repeat run gave WA for a merge-sort fixture that previously passed. A separate delayed-writer test reproduced empty stdout and stderr before `47aa0b9`. The controller now drains both streams before waiting. The original WA did not retain raw output, so its cause is unconfirmed.
- **Verified locally** — The [integrated flow](plans/pa6-final-demo/phase-01-build-audit.md#e2e-pa6) passed on the working tree after the fix. The worker ran offline. The deployment, provider settings, official cases and CI checks were unchanged.

### 2026-12-24 – PA#6 P0 regression audit

- **Baseline** — The lab authoring package passed while skipping the pinned sort-merge subtest. The older Chromium suites required an external Playwright directory. Codex reproduced both issues and tested missing and modified inputs in a temporary directory.
- **Owner decision** — The project owner approved documenting the existing administrator reads of submission lists and judge status. A live local probe received 404 for a classless administrator's submission attempt. The test now checks the concealed problem and the two student receipts. Backend permissions were unchanged.
- **Verification** — The [regression record](plans/pa6-final-demo/phase-01-build-audit.md#regression-pa6) separates mocked browser checks from the offline Compose run on `1668198226dd6de645a883853190772d02ce6155`. Both passed. No provider request, deployment, scoring or CI policy change.

### 2026-12-24 – PA#6 full browser workflow

- **Changed** — Codex extended the local Compose test to six isolated Chromium sessions. The assigned TA and students perform the complete lab and appeal flow through the web app. The administrator, unrelated TA and observer check their own screens. API probes still check authorization failures, persisted state, replay and judge counts.
- **Corrected** — The first run timed out when the test clicked a radio input with pointer events disabled. The test now clicks the visible label and verifies the selected radio before saving. No forced click or application change was needed.
- **Verified** — [Run on a clean checkout](plans/pa6-final-demo/phase-01-build-audit.md#e2e-pa6) at `58c42a8710f20ef52eadf55370d3024f25bd90b2` passed with a matching version and zero provider calls. The VM and model settings were unchanged.

### 2026-12-24 – PA#6 deployment preflight

- **Decision** — Codex separated the PA#5 marking check from the demo checkout check so a healthy older deployment cannot certify a newer demo revision.
- **Verified** — The [public run](plans/pa6-final-demo/phase-04-demo-rehearsal.md#preflight) on `47058916f84a8f34a602a3161f1751b3791ea33c` matched the published PA#5 tag. The demo run failed only on the SHA mismatch. Host checks used synthetic data. No sign-in, provider request or deployment change.

### 2026-12-24 – PA#6 F10 offline regression

- **Owner decision** — Keep automatic paid assessments paused. Run both datasets in required Test and authorize one Gemini assessment on the reviewed main merge with a USD 0.25 maximum reservation. Preserve DeepSeek on the deployment.
- **Changed** — Codex added an isolated replay of recorded semantic decisions. The checker writes fresh predictions and the unchanged scorer must accept each dataset independently. The [regression record](plans/pa6-final-demo/phase-01-build-audit.md#f10) separates replay from provider evidence.
- **Caught** — A symlinked CLI path could return without running. Both drivers now resolve the entry point and CI requires both summary files. A changed prompt failed the Docker check. The clean checkout at `aa3f61d` passed both offline scores.

### 2026-12-24 – PA#6 F10 live verification

- **Verified** — Required Test scored both datasets on [the merge](docs/evidence/pa6-gemini/2026-12-24-main/README.md). A single approved main dispatch at `89a3686a3f7054e830529e28dcaaacbbc39fb577` completed 47 Gemini batches in 50 attempts. Two timeouts and one provider error recovered. Both saved prediction files passed independent rescoring.
- **Corrected** — The initial estimate used the driver's default run cap. Checking all pages of repository variables confirmed the configured 250,000 micro-USD limit. Settled costs and outstanding holds totalled 100,880 micro-USD. Nine evidence selections differed from the recorded fixture with no verdict changes. The owner approved a documentation PR without another live run.

### 2026-12-24 – PA#6 release preparation

- **Decision** — The project owner authorized repository changes and an isolated rehearsal. Deployment, production backup and data recovery remain separate operator actions.
- **Verified** — Codex ran the [recovery drill](plans/pa6-final-demo/phase-04-demo-rehearsal.md#release-pa6) on `03df2ca`. A separate PostgreSQL restore matched the synthetic source. The reverted API retained later writes. A damaged copy failed verification. Both Compose layouts were checked with synthetic configuration. No live configuration, VM, provider call or production database was used.

### 2026-12-24 – PA#6 demo accounts and inputs

- **Decision** — The project owner authorized a local synthetic roster and public examples. Codex separated the rehearsal seed from the E2E lab seed and the PA#5 load cohort. The PA#5 provisioner creates no Admin, so the operator needs to verify that session separately.
- **Verified** — The [local check](plans/pa6-final-demo/phase-04-demo-rehearsal.md#demo-accounts) at `fb9afeb` confirmed six independent sign-ins, class visibility, observer-only metrics and an empty lab and submission history. No deployed account or live model was used.

### 2026-12-27 – PA#6 API denial checks

- **Changed** — Codex added [five checks](plans/pa6-final-demo/phase-04-demo-rehearsal.md#api-checks) for a newly created demo lab. The operator uses the signed-in windows and confirms a real H2 request once while other reviews are paused.
- **Caught** — A student's Publish request can return the same 403 for a bad CSRF proof and a role denial. The runner first checks the proof on the appeal route. A regression test failed before this change. Local E2E passed on `b59f082`. Deployment sign-ins and live checks remain unverified.

### 2026-12-28 – PA#6 worker and trace checks

- **Changed** — Codex linked each [demo check](plans/pa6-final-demo/phase-04-demo-rehearsal.md#worker-checks) to a new receipt and the signed-in student, TA and observer. The project owner approved local testing with synthetic DeepSeek data. Live sessions have no worker controller.
- **Caught** — Starting the Compose service also reran one-shot dependencies during a trial. The runner now stops and starts only the identified local worker container. The first web image build timed out during npm installation. A clean checkout of `b2f60fb` passed both Q1 restarts, the D1 worker log comparison, trace checks and the existing browser workflow. The offline result failed the DeepSeek check as expected. No live request or VM operation was performed.

### 2027-01-01 - Web redesign Phase 1: discovery and visual direction

- **Tools** - Codex, repository-local Impeccable 4.13.22 and OpenSpec 2.5.0, image generation for exploratory comps, and the local browser for visual inspection. The owner opted out of Impeccable telemetry and chose local OpenSpec tracking instead of GitHub Issues.
- **Owner decision** - Redesign the whole `apps/web` experience on `codex/redesign-web-experience`, balancing Student, assigned TA and Administrator needs while also preserving the separate observer entitlement. The owner approved **The usual**, a familiar academic workspace with cool-neutral surfaces, navy text, and indigo actions. This replaces the visual direction in D7 for the redesign branch, not the existing API or business rules. Historical GitHub Classroom, CodeGrade and Gradescope are quality references, not interfaces or functionality to copy.
- **Rejected** - The generated concept images inaccurately represented publication authority. Codex rejected them as implementation references and used truthful self-contained HTML sketches on the Impeccable decision page. The owner selected the `canon` option and its code-led HTML sketch; the persistent comp-first default was not changed. The [approved archived reference](openspec/changes/redesign-web-experience/landing-reference.html) is a concept, not a deployed screenshot.
- **Changed** - Created [`redesign-web-experience`](openspec/changes/redesign-web-experience/proposal.md) with six UI capability specs, the [route and role inventory](openspec/changes/redesign-web-experience/phase-01-discovery.md), [accepted direction](openspec/changes/redesign-web-experience/phase-01-visual-direction.md), and the [`PRODUCT.md`](apps/web/PRODUCT.md) and [`DESIGN.md`](apps/web/DESIGN.md) documents. Planned tasks preserve signed identity, class scope, hidden-test privacy, mandatory review and deadline gates, deliberate release, appeals and existing session behavior.
- **Verified / limits** - The incumbent local production build at `2fc2b897124f7aad2f7df45b8b2676e0add10340` returned that revision from `/version`. Inspected public landing at 320, 768, 1024 and 1440 CSS px and followed the real sign-in link. Archived screenshot capture and authenticated baseline remained unavailable after the local Chromium DevTools socket was refused; 1.2 remained open. The OpenSpec change passed strict validation. No deployment, paid assessment/model request, new runtime dependency or GitHub Issue was created by this redesign work.

### 2027-01-01 - Web redesign Phase 2.1: shared visual foundations

- **Changed** - Codex introduced `apps/web/app/design-tokens.css` and mapped existing public and live style aliases to the new foundation. Retained the bundled Host Grotesk, semantic status pairs, source editor behavior and legacy interaction exceptions that still have existing visual-regression assertions. Documented the actual tokens rather than presenting the approved sketch as shipping UI.
- **Caught** - A new contrast test measured the initial interactive boundary at 2.99:1 against the subtle surface. Strengthened the control border to `#718198`, then passed the 3:1 non-text threshold along with the normal-text contrast checks.
- **Verified** - Four new token tests and all 81 web unit tests passed; production build, targeted ESLint, changed-file formatting, `git diff --check`, OpenSpec strict validation and all 128 pinned official evaluation files passed their respective checks. Inspected the working-tree landing and sign-in at narrow and desktop sizes without horizontal overflow. `/version` correctly returned null for the uncommitted preview; no commit-specific build or deployment claim was made. The [foundation record](openspec/changes/redesign-web-experience/phase-02-foundations.md) records both the positive evidence and missing authenticated fixture checks.
- **Limits / owner action** - Kept task 2.1 open because Playwright was unavailable locally. The existing browser tests were not edited to match the proposed styling. The owner subsequently created eight meaningful commits on the feature branch, ending at `813940de9ab6e0518fa8c942f95cfef9eb417018`; Codex verified their presence before the next implementation package. Tests were run on the working tree, not independently on each intermediate commit.

### 2027-01-01 - Web redesign Phase 2.2: native controls and form accessibility

- **Changed** - With Impeccable's Operate and extract guidance, Codex consolidated common CSS into `apps/web/app/controls.css` and created `ActionButton`, `ActionLink`, `InputField`, `SelectField` and `TextareaField` under `apps/web/components/ui/`. Applied them at 89 call sites across account flows, dashboards/classes, authoring, review, appeals, grade adjustments, release selectors and operations. The input for submission lookup now associates its existing validation error with its label and control. Retained native semantics and existing handlers, guards and values. Code editing, file drops, publication confirmation and route-specific interaction patterns remain specialized.
- **Caught / corrected** - Responsive inspection found the Show/Hide password label wrapping at 320 CSS px. Adjusted ordinary action wrapping and kept the short password-toggle label on one line. Rebuilt and confirmed all four sign-in controls were 48px tall on desktop and mobile, with no horizontal overflow. Tested Tab order, keyboard focus, Space activation of the password toggle, native email validity and the registration link. No credentials were entered or submitted and no real registration request was sent.
- **Verified** - Six new native-component tests and all 87 web unit tests passed. Web-wide ESLint, TypeScript, production builds, changed-file Prettier, `git diff --check`, OpenSpec strict validation and the 128-file official-input integrity check passed. Impeccable `design-lookup ActionButton` resolved the new component's documentation. The [controls record](openspec/changes/redesign-web-experience/phase-02-controls.md) separates public browser observations from static tests. The preview was uncommitted (`/version` returned null), not a deployment or a verification of each commit.
- **Rejected / limits** - Six existing browser regression modules stopped on import with `ERR_MODULE_NOT_FOUND` for Playwright; no role-conditioned browser assertion ran. Did not weaken, replace or skip those tests to report a pass. OpenSpec tasks 1.2, 2.1 and 2.2 remain open for archived/authenticated evidence; task 2.3 (shared panels, tables, lists and tabs) is next. No API, backend, permissions, official data, CI policy, dependency or deployment changes were made.
- **Owner action / Git evidence** - After reviewing the proposed scoped staging groups, the owner created nine additional commits. On 2027-01-01 Codex verified the local branch contains 17 redesign commits after the original base, ending at `0bc3d982fa3f13adf9eb703618cf85caf1716521` (`docs(web): document shared controls and verification results`). The eight- and nine-commit packages are actual local history, not fabricated CI evidence. No individual commit's CI status or remote publication was verified. A scoped diff from the original base showed no modifications to the Go/API workspaces, contracts, official evaluation inputs, verifier, browser regression scripts, CI workflows or npm manifests/lockfile. The unrelated untracked `red-team-code/` directory was left untouched.

### 2027-01-01 — Web redesign Phase 2.3: shared data surfaces

- **Changed** — Using the approved Impeccable direction and OpenSpec task 2.3, Codex consolidated repeated panel, list, table, status, loading and tab treatments into `app/data-surfaces.css` and added semantic React components for shared data presentation, named scroll regions, caller-owned pagination and controlled tabs. Existing catalog, class, enrollment, lab import/review, student submission/result, appeal and release views retain their data, role checks, cursor handling and actual status labels. Added a read-only component preview and eight unit tests; no backend, API, dependency, publication, model or security changes.
- **Caught** — The initial rendered component fixture allowed intrinsically wide code to widen the entire grid. Added bounded tab-panel sizing, then adjusted the import preview's minimum table width and Kind column after seeing Sample/Hidden wrap one letter at a time. After correction, desktop and mobile document scroll width equalled client width (1425 and 305 CSS px, with a 15px scrollbar), while source and wide imports scrolled independently. The 14 fixture records, revision and labels remained intact. The four tabs measured 44px tall at both viewport sizes.
- **Verified / limits** — All 95 web unit tests, TypeScript, web-wide ESLint, production build, changed-file formatting, OpenSpec strict validation and the 128-file official-input integrity check passed. The [data surfaces record](openspec/changes/redesign-web-experience/phase-02-data-surfaces.md) distinguishes the static React/CSS render from an authenticated Next route. Impeccable's Chromium socket and local API proxy were refused, and four existing Playwright suites failed during import because the pinned package is missing locally. No integrated browser assertion or deployment was verified. Task 2.3 stays open for that gate; proposed ten coherent local commits await the owner. No new commit or CI evidence is claimed.

### 2027-01-01 - Web redesign Phase 2.4: feedback and publication confirmation

- **Owner action / Git evidence** - Before the next work package, Codex inspected the local feature branch and confirmed 28 redesign commits after the original base. The owner had created the 11 Phase 2.3 commits, including the AI log, ending at `216fbc167c7a45ed659a69a4e3844aae6c8adb8a`. No remote push or CI run was inferred from local history.
- **Changed** - Following the approved The usual direction, Impeccable Operate/harden guidance and OpenSpec task 2.4, Codex introduced tokenized, persistent `Feedback` and a non-modal `InlineConfirmation` group. Reused feedback across Student submissions, TA authoring/review and grade adjustment, account/enrollment, catalog and operations. Kept existing problem details, recovery actions and role boundaries. Publication retains deadline, review, processing, server-response and idempotency rules; added focusable pending status, an in-flight guard, safe focus return, and explicit unknown-outcome treatment. No timed toast or new modal was invented.
- **Verified** - Six new unit tests and all 101 web tests passed. TypeScript and production Next build passed. The synthetic interactive preview rendered actual components and base styles at 320 and 1440 CSS px: both document widths matched their client widths, action targets measured 44px, keyboard cancellation issued zero simulated requests, pending kept both actions disabled, ambiguity showed no success, and confirmed/refused fixture responses focused the appropriate status or explanation. This was not an authenticated route, network/header or real publication test. The detailed record is [phase-02-feedback.md](openspec/changes/redesign-web-experience/phase-02-feedback.md).
- **Limits / next** - The five original TA publication, release-results, Student lab, onboarding and operations browser modules failed on import because local Playwright is unavailable. None of the integrated assertions ran. Existing tests and gates remain unchanged; task 2.4 stays open for those checks. No API, backend, model, dependency, deployment, official evaluation input, CI policy or required test was changed. Next implementation package is task 2.5; suggested 11 focused commits (including this log) await owner staging. The unrelated untracked `red-team-code/` was not touched.

### 2027-01-01 - Web redesign Phase 2.4: integrated regression follow-up

- **Owner evidence** - The owner confirmed local Playwright installation and provided the full 88-test browser run: 84 passed and four failed, with no skips or cancellations. The local feature branch had 39 redesign commits, ending at `369d8da` before the corrective working-tree changes. The reported browser output was not independently matched to a running-server revision or CI job.
- **Corrected** - Restored the established “Publication not completed” accessible region while keeping an explicit “Publication not confirmed” warning for an uncertain server outcome. Readiness-read failure again omits every publication control and stale readiness fact. Added the shared native review-filter checkbox treatment with a 44px-high target and clickable label. No idempotency, API or permission behavior was relaxed. The newly added supplemental stale-readiness unit assertion was corrected to require no button rather than a disabled button, the stronger pre-existing browser requirement; no existing browser assertion was edited.
- **Verified / limit** - All 101 web unit tests, TypeScript, web-wide ESLint and an isolated-copy Next.js production build passed. Playwright component inspection reported 44px input and label height, 16px control text and no horizontal overflow at 320/768/1440 CSS px; native keyboard and label activation both worked. The agent's attempted integrated rerun stopped at navigation due to `ERR_NETWORK_ACCESS_DENIED`, so a fresh owner-run production build and browser suite are still required. The original run and corrections are documented in [Phase 2.4 follow-up](openspec/changes/redesign-web-experience/phase-02-feedback.md#follow-up-first-owner-run-integrated-regression). No CI, publication, real model call, or deployment is claimed.

### 2027-01-01 - Web redesign Phase 2.4: owner-confirmed regression pass

- **Owner evidence** - The owner reported rerunning Playwright and passing all 88/88 existing browser tests. Codex inspected the branch `codex/redesign-web-experience` at `b4ac11e1b6515ab30a498b87c8f1746d9e004052`, with 43 redesign commits since the original base. This is the observed pre-Phase 2.5 checkout, not an independently verified running-server SHA. The owner report, combined with previously recorded component and unit verification, closes local OpenSpec tasks 2.1–2.4. It does not close the incumbent-baseline task 1.2 or verify any later changes. See [Phase 2.4 owner rerun](openspec/changes/redesign-web-experience/phase-02-feedback.md#follow-up-owner-confirmed-passing-rerun).

### 2027-01-01 - Web redesign Phase 2.5: role-aware workspace shell

- **Changed** - Following Impeccable's approved The usual direction, Operate/adapt guidance and OpenSpec task 2.5, Codex extracted the role destination list and active section model, introduced native `WorkspaceNavView` and `AccountControls`, and separated `WorkspaceFrame` layout from current-session query presentation. The exact previous destination list, direct-link authorization, sign-in recovery and existing logout callback remain intact. Selected links expose accurate page/location semantics. Sign out stays visible without adding a popup. Consolidated duplicated global shell styles into tokenized `workspace-shell.css`; the wide lab uses the same indigo navigation, preserving its unmodified editor/summary styling. No API, business rule, dependency or observer access change.
- **Verified** - Seven new navigation/account/landmark tests and all 108 frontend unit tests passed, as did web TypeScript, web-wide ESLint, an isolated-source Next production build and the 128-file official evaluation integrity check. A local Playwright/Chromium component fixture passed 40 role/layout/viewport combinations at 320/375/768/1024/1440 CSS px, including target size, one active section, overflow, sticky header/desktop rail, anchor spacing, keyboard skip and forced colors/reduced motion. The fixture uses actual markup and CSS with synthetic content, not a hydrated, authorized route or a logout/API test.
- **Limits / next** - Three unchanged integrated navigation/lab/sticky browser tests against the isolated new production build stopped at `page.goto` with `ERR_NETWORK_ACCESS_DENIED` in the agent sandbox. No test assertion was weakened or rerouted around the restriction. The owner must stop the old server, rebuild and rerun the existing suite; keep 2.5's checkbox open until this gate passes. Details and eight proposed meaningful commit groups are in [phase-02-navigation.md](openspec/changes/redesign-web-experience/phase-02-navigation.md). No new commit was created, CI or deployment inferred, user-generated `next-env.d.ts` staged, or unrelated `red-team-code/` modified.

### 2027-01-02 - Web redesign Phase 2.6: loading, access and recovery

- **Owner preference / local verification** - The owner requested a local-only seven-stage non-model rehearsal, not a committed npm script. The runner, its five passing helper tests and its instructions are kept in the Git-ignored local directory; package scripts, workflows and tracked runner instructions remain unchanged. Rehearsal itself was not run. Remind the owner to run it on the final clean, committed revision at the end of Phase 8, alongside browser/PA#6 offline verification, before the owner creates a PR.
- **Changed** - The starting checkout was `ef41e10d3fe1f21064737240bcb236ca7696f2f3` on `codex/redesign-web-experience`. Using Impeccable's approved The usual direction and Operate/harden guidance, Codex implemented a tokenized named recovery panel, static initial loading, scope-specific 404 links, session and role recovery, and read-only retry. Integrated public catalog, Student lab/result/submission, TA authoring/reviews/publication entry, class, onboarding, admin and observer states. Access-related next-page failures now replace cached protected records and controls, while transient pagination retries retain the already loaded data. Existing mutations, model boundaries, API contracts, authorization and official inputs are unchanged.
- **Verified / limits** - All 116 web unit tests including eight new recovery tests, TypeScript, web-wide ESLint plus the new browser test, isolated-source Next production build, 60 actual-component browser render/viewport combinations, changed-file formatting, OpenSpec strict validation and the 128-file official input check passed. Nine targeted integrated browser tests (including the added denied-pagination case) stopped before assertions at navigation with `ERR_NETWORK_ACCESS_DENIED`. The original tests remain unchanged. Tasks 2.5 and 2.6 stay open until a fresh owner-run browser suite passes; the previous 88/88 report is only pre-2.5. See [phase-02-recovery.md](openspec/changes/redesign-web-experience/phase-02-recovery.md) for actual evidence and 11 suggested commits; no commit, PR, deployment, paid model request, or CI result was created.

- **Pre-commit completeness audit** - At the owner's request, Codex compared the checklist and local diff with the redesign base. It identified residual access-state leakage in the Release results lab selector and legacy read-denial branches in dashboard/review metadata. Codex corrected those UI branches and expanded the supplemental regression without changing the existing tests or publication logic. All 116 web tests, ESLint, TypeScript, isolated production build, changed-file format, strict OpenSpec validation and official input verification passed on recheck; the expanded browser test again stopped at navigation with `ERR_NETWORK_ACCESS_DENIED`. The sidecar/fingerprint and canonical design documentation review are explicitly due in 2.7, while the inaccessible original baseline remains open at 1.2. The eleven commit groups cover all 29 intended paths; no new commit group or CI script is required. See the Phase 2.6 follow-up record for the recheck and remaining acceptance gate.

### 2027-01-02 - Web redesign Phase 2.7: shared design reference and regression

- **Changed** - Confirmed the owner's eleven Phase 2.6 commits, starting the new working package at `88e7e79050116dd4ffa4fb1bf0f451628c510c25`. Following Impeccable's approved The usual direction and Document guidance, normalized the canonical component sections, generated the shared design sidecar (25 color entries, eight-step ramps and ten React/CSS specimens), stamped it using the installed tool and verified component lookup. Scoped previously unscoped identity queries to the existing session epoch, guarded presentation on failed identity reads and ensured denied session storage cannot prevent protected-cache eviction. No API, authorization, mutation, model, backend or runtime dependency change.
- **Verified / limits** - 123/123 web unit tests, web TypeScript, ESLint, isolated Next production build, 40 shell and 60 recovery layout combinations, 30 design-reference viewport combinations and three hydrated keyboard scenarios passed. The 200% root font-size scenario is text scaling, not full browser zoom validation. The official source verifier checked all 128 pinned files. The new cross-tab browser test stopped at navigation with `ERR_NETWORK_ACCESS_DENIED`; its integrated assertions did not run. The owner must execute the fresh browser suite (expected 90 tests) before closing 2.5-2.7; the only owner-confirmed 88/88 receipt predates Phase 2.5. Historical baseline 1.2 also remains open. See [Phase 2.7 verification](openspec/changes/redesign-web-experience/phase-02-shared-verification.md) for check results and ten proposed owner commit groups.
- **Handoff** - Changed-file Prettier, `git diff --check` and local OpenSpec strict validation passed. No actual commit, push, PR, CI, deployment or real model request occurred. Do not stage the pre-existing generated `next-env.d.ts`, unrelated `red-team-code/` or private local CI helper; remind the owner to run seven-stage offline rehearsal on the final committed revision after Phase 8, before opening the PR.

### 2027-01-02 - Web redesign Phase 2: owner-confirmed integration pass

- **Owner evidence** - The owner reported 90/90 browser tests passing after Phase 2.7. Observed feature branch `codex/redesign-web-experience` at `c0a2edf545feb6833a173a0c185c7348109bdffd`, with all ten Phase 2.7 commit groups present. The report is not independently tied to a running-server SHA or CI job. Together with the recorded unit, build and component evidence, it closes OpenSpec tasks 2.5-2.7. Historical baseline 1.2 remains open, and the result does not cover future Phase 3 changes. See [the follow-up](openspec/changes/redesign-web-experience/phase-02-shared-verification.md#follow-up-owner-confirmed-integration-pass-2027-01-02).

### 2027-01-02 - Web redesign Phase 3.1: public landing

- **Changed** - Continued the approved The usual code-led direction: shared sign-in actions, real Labs route in the masthead, labelled example language, inset source/sample presentation, numbered workflow and responsive composition. Preserved the truthful C++17 source, actual sample values and existing account-card transition. Moved product context into the lead instead of a kicker and kept one workflow jump to avoid duplicate navigation. Existing exact color assertions in `scripts/browser/ui-pages.test.mjs` could not be edited (write access denied); preserved the light syntax surface and previous black/red preview interaction rather than weakening tests. The dark filename strip is an adaptation of the approved dark inset; the durable shared tokens and stamped sidecar remain unchanged.
- **Verified / limits** - 123/123 web unit tests, TypeScript, ESLint, isolated production build, 7/7 static Next production-render layout and text-scale scenarios and official 128-file integrity verification passed. The static capture used compiled CSS and bundled fonts without application scripts; no live-route behavior is inferred. Impeccable first-viewport failed on a forbidden loopback socket (10013); its source detector returned five route-specific font-size advisories. Independent finish review disposition `fix`: obtain live navigation/transition evidence and explicitly reconcile the legacy preview color contract. The new browser test stopped at navigation with `ERR_NETWORK_ACCESS_DENIED`; owner-run suite now expected to contain 91 cases. See [Phase 3.1 landing](openspec/changes/redesign-web-experience/phase-03-landing.md). No tracked existing test, official input, API, model, CI workflow, runtime dependency or deployment changed. No commit or push created.

### 2027-01-02 - Web redesign Phase 3.2: class lab catalog

- **Changed** - Applied Impeccable Operate layout and hardening within the approved The usual direction. Introduced `LabCatalogView` and kept the existing auth/cursor query boundaries in `LabBrowser`. Grouped class-first filters and role actions, added truthful loaded-result summary and keyboard focus restoration, preserved labelled status/deadline/revision on narrow records, and used shared recovery states. Distinguished empty continuation from a truly empty class, retained records for transient read failures and preserved access-denial concealment. No API, backend, authorization policy, mutation, model, dependency or shared palette change.
- **Verified / limits** - 129/129 web tests (six new), web TypeScript/ESLint, isolated production build, official integrity (128 files) and 12/12 hydrated Chromium component scenarios using actual rendering/CSS passed. Impeccable layout scan returned no findings; direct capture failed at a forbidden Chromium loopback websocket (10013). New catalog browser test stopped before assertions at navigation (`ERR_NETWORK_ACCESS_DENIED`). Component evidence is not integrated browser, CI or deployed evidence; owner must run fresh 92-case suite before closing 3.2 and the pending Phase 3.1 browser gate. See [Phase 3.2 catalog](openspec/changes/redesign-web-experience/phase-03-catalog.md). Three proposed meaningful catalog commits plus a separate prior pending landing implementation group; no actual commit/push/PR/deployment or real model request. Keep the seven-stage local offline CI runner private; remind the owner to run it on the final committed revision before opening the PR.

### 2027-01-02 - Web redesign Phase 3.3: sign-in and account panel

- **Changed** - Continued the approved The usual direction and Impeccable Operate/layout/harden guidance. Scoped the compact account card to `/live`, preserved the named registration transition, separated session/query ownership from transient form presentation, and projected only the confirmed display name and role. Replaced arbitrary login/session problem text with controlled feedback, guarded repeat submissions, disabled mutation controls during an attempt, concealed and cleared attempted passwords, retained email for correction, and restored keyboard focus after rejection, retry or account switch. The existing login, logout, CSRF, session-cache scope and dashboard redirect remain the functional boundaries. No API, backend, role policy, dependency, shared token, or real model change.
- **Verified / limits** - All 135/135 web unit tests (six new), web TypeScript, ESLint, isolated production build and 11/11 hydrated Chromium component scenarios passed. Inspected synthetic desktop/mobile/error captures; 320 CSS px text scaling to 200%, forced colors, long names, password and focus transitions passed at component level. The scoped Impeccable detector returned no findings; `measure align` and `shot` failed at the forbidden loopback websocket (10013). Both new integrated sign-in tests failed before assertions at navigation with `ERR_NETWORK_ACCESS_DENIED`. The official-input verifier checked all 128 pinned files. See [Phase 3.3 sign-in](openspec/changes/redesign-web-experience/phase-03-sign-in.md). The owner must run a fresh 94-case browser suite; Phase 3.1-3.3 and the historical baseline remain open pending their respective evidence. No CI, deployment or integrated pass is claimed.
- **Handoff** - The owner now prefers meaningful commit groups rather than a rigid quota, allowing more groups for unusually important or complex tasks. At the observed starting checkout (72 commits beyond `main`), Phase 3.1-3.2 remained uncommitted. Proposed four combined groups: landing, catalog, sign-in implementation, then supporting sign-in tests and shared evidence. No commit was created by Codex. Exclude generated `next-env.d.ts`, unrelated `red-team-code/` and ignored local fixtures/CI helper. The final seven-stage offline rehearsal reminder remains due before the owner creates the PR.

### 2027-01-02 - Web redesign Phase 3.2: catalog typography fixture follow-up

- **Owner evidence / cause** - The owner reported one specific failing typography test in `scripts/browser/student-lab.test.mjs`; its accessible snapshot shows the signed-in Student's empty-class recovery rather than filters. Observed checkout `c1eaf616160ed57899037f9081e5f62f45eb1223` contains all four Phase 3.1-3.3 commits (76 feature commits beyond `main`); no total suite result or server SHA is inferred. The inherited test fixture returned no classes, while the redesigned empty-class UI intentionally hides irrelevant filters. Proposed a fixture correction scoped to the typography test: supply the real synthetic class/lab summary, retain original assertions, and extend checks to real selection/reset and 375/768/1440 CSS px. Production UI, API, authorization and other existing fixtures remain unchanged.
- **Verification / limits** - Direct writing to the protected test file was denied. Prepared an ignored local patch for explicit owner review and application; patch applicability, syntax, ESLint and Prettier passed. Hydrated catalog component checks with compiled Phase 3.3 CSS confirmed the four buttons retain 14px/650 font metrics across selection/reset at all three widths, and no-class still has no filters. Official inputs (128 files) verified. This is not a passing integrated test; the tracked test remains unchanged until the owner applies the patch and reruns. See [catalog follow-up](openspec/changes/redesign-web-experience/phase-03-catalog.md#follow-up-owner-browser-typography-regression). Keep Phase 3.1-3.3 open; no commit, CI, deployment or model call was created.

### 2027-01-02 - Web redesign Phase 3: owner-confirmed integration pass (3.1-3.3)

- **Owner evidence** - The owner reports 94/94 full browser tests passing on rerun and committing the catalog fixture correction. Inspected branch `codex/redesign-web-experience` at `1ebba1199dea0dc33c9cb402a36d1cf4a307689a`, with the correction commit and 77 commits beyond `main`. This is the observed checkout, not an independently verified running-server SHA or CI job. The report closes 3.2 and 3.3 and the browser-navigation/transition gate of 3.1. The documented landing preview palette discrepancy still requires explicit visual reconciliation, and 1.2's historical baseline remains separately open. No future change is covered by this result.

### 2027-01-02 - Web redesign Phase 3.4: registration and email verification

- **Changed** - Using Impeccable's approved The usual direction, Operate/harden guidance and two recorded route briefs, extended the compact stand-alone entry card to registration and introduced a scoped verification task panel in the existing workspace shell. Separated `RegistrationView` and `VerificationView` from the existing public request/session adapter, added safe controlled response feedback, locked in-flight requests, preserved the accepted email snapshot for explicit resend, and kept neutral inbox instructions rather than claiming mail delivery or account existence. Verification retains fragment consumption and stripping, native name/password policies, the existing POST token/session acceptance/Classes redirect, and now conceals/clears attempted passwords, restores focus, and replaces unavailable-link forms with real recovery destinations. Invitation/class/admin behavior, API, authorization, backend, shared tokens, dependencies and model boundaries are unchanged.
- **Verified / limits** - 141/141 web unit tests (six new), TypeScript, web/new-test ESLint, isolated production build, 15/15 hydrated Chromium component scenarios (320px through 1440px, 200% root text scaling, forced colors, reduced motion, pending/deduplicated requests, receipt/resend, password and focus states) and official integrity (128 files) passed. Inspected actual-component captures with synthetic callbacks. Scoped Impeccable layout scan returned `[]`; `measure align` and `shot` failed at the restricted loopback websocket (10013). The three new live-route tests stopped before assertions at navigation with `ERR_NETWORK_ACCESS_DENIED`; the owner must rerun a fresh 97-case suite before closing 3.4. The [Phase 3.4 evidence](openspec/changes/redesign-web-experience/phase-03-onboarding.md) distinguishes component results from route, token, session and CI evidence.
- **Handoff** - Three proposed groups for the owner: implementation, additional tests, and shared records/briefs (including the prior 94/94 report). No commit, PR, push, deployment, or real model request created. Generated `next-env.d.ts`, unrelated `red-team-code/` and private `.local-dev/` artifacts remain excluded. Remind the owner to run the local-only seven-stage non-model CI rehearsal at the end of Phase 8 before creating the PR.

### 2027-01-02 - Web redesign Phase 3.4: verification password locator follow-up

- **Owner evidence / cause** - The owner reported the existing onboarding browser test's strict-mode failure: the old non-exact Password label matched the native field and the new labelled Show password button. Observed checkout `376c37e02b90b1ab1fe5951e9ae4f7123946bb94` contains the three Phase 3.4 commits (80 commits beyond `main`); no full pass count or running-server SHA is inferred. Proposed an exact-label locator, preserving every credential, fragment, body and redirect assertion and the new accessible toggle. No production UI, API, backend, test count or coverage reduction.
- **Verified / limits** - Existing test-file direct write was denied. An ignored local one-line patch is ready for owner review/application; patch applicability, syntax, ESLint and Prettier passed. Actual hydrated verification component inspection reproduced the ambiguous locator and confirmed that the exact label uniquely identifies the password input with both toggle states intact. Official integrity verified 128 pinned files. The tracked test remains unchanged until the owner applies the patch and reruns the 97-case suite; task 3.4 stays open. See [onboarding follow-up](openspec/changes/redesign-web-experience/phase-03-onboarding.md#follow-up-owner-browser-password-locator-regression). No CI, deployment, commit or model request created.

### 2027-01-02 - Web redesign Phase 3.4: owner-confirmed integration pass

- **Owner evidence** - The owner reports 97/97 full browser tests passing and the exact password locator fix committed. Observed branch `codex/redesign-web-experience` at `31a5001f903cfb17a4a90934d03a2d711283cc66`, 81 commits beyond `main`. This is the observed checkout, not an independently verified server SHA or CI job. Closes task 3.4; the separate 3.1 visual palette discrepancy and 1.2 historical baseline remain open.

### 2027-01-02 - Web redesign Phase 3.5: invitation acceptance

- **Changed** - Applied approved Impeccable The usual, Operate/harden guidance and the recorded invitation surface brief. Shared the bounded verification account task panel, introduced explicit sign-in and Join views, generic recovery with current role context, single-line credential visibility controls, protected pending/receipt focus and a distinct already-enrolled receipt. Keep the one-use fragment in the route adapter; no GET or successful sign-in performs enrollment. Attempts are scoped to the session epoch/current identity, and transient unknown outcomes (transport, server failure or malformed success) retain the retry key without claiming membership. Controlled errors never disclose token validity distinctions or arbitrary problem detail. No API, server-side membership or authorization, dependency, workflow, evaluation, live model or existing test changes.
- **Verified / limits** - 146/146 web unit tests (five new), web TypeScript/ESLint, isolated Next production build, final 16/16 hydrated Chromium component scenarios and official integrity (128 pinned files) passed. Component inspection caught and corrected a wrapping Show control; reran all 15 Phase 3.4 hydrated onboarding scenarios against the new shared CSS successfully. The scoped Impeccable source detector returned no findings; direct measure/shot failed at restricted Chromium loopback (10013). Four added integrated browser scenarios stopped at navigation with `ERR_NETWORK_ACCESS_DENIED`, not at behavioral assertions; owner must run the expected 101-case suite before closing 3.5. See [Phase 3.5 invitation evidence](openspec/changes/redesign-web-experience/phase-03-invitations.md). No CI or deployed evidence is claimed.
- **Handoff** - Three meaningful commit groups for the owner: implementation, supplemental tests, and design/OpenSpec/AI records. No commit or push was created. Exclude generated `next-env.d.ts`, unrelated `red-team-code/` and ignored private fixtures/CI helper. The local-only seven-stage non-model CI rehearsal remains due on the final committed revision before opening the PR after Phase 8.

### 2027-01-02 - Web redesign Phase 3.5: owner-confirmed integration pass

- **Owner evidence** - The owner reports 101/101 browser tests passing, with zero failures, cancellations, skips or todo cases, in 147760.0109 ms. Observed feature branch `codex/redesign-web-experience` at `dec33d79291f17f12c74ddecec69e1fa31bebd95` (84 commits beyond `main`), with all three Phase 3.5 commits present. This is the observed checkout, not an independently verified running-server SHA or CI job. Together with prior component and build evidence, it closes task 3.5. Phase 3.1 visual palette reconciliation and historical baseline 1.2 remain separately open. No future Phase 4 change is covered by this result.
