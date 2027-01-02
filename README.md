# LeeTKOB

For the final demo, start with the [PA#6 preparation plan](plans/pa6-final-demo/plan.md)
and the [PA#6 evidence map](openspec/PA6.md) in Vietnamese.

See the [PA#5 report](PA5.md) for the marking walkthrough, appeals, operations dashboard
and load results. The [PA#5 OpenSpec evidence map (Vietnamese)](openspec/PA5.md)
links each criterion to its code, tests and recorded results. For a local rehearsal,
follow the [PA#5 account setup](deploy/PA5-ACCOUNTS.md).

## Run locally with Docker Compose

From the repository root, with Docker running and a Linux Docker engine that supports Landlock:

```sh
docker compose up -d --build --wait
```

Open [LeeTKOB](http://127.0.0.1:3000/) and select **Sign in**. Compose starts the web app, Go API,
PostgreSQL and C++ judging worker, and creates synthetic demo accounts and labs.
The worker runs with the AI model disabled.

To save the generated sign-ins and lab links to a local, Git-ignored file:

```sh
mkdir -p .local-dev
docker compose cp seed:/seed/state.json .local-dev/compose-accounts.json
```

Use `docker compose down` to stop the stack and keep its data. See the
[local setup guide](scripts/LOCAL.md) for port settings, Docker socket permissions and hot reload.

## Browser regression

Run [the Chromium suites](scripts/LOCAL.md#browser-regression) with `npm run test:browser`
against a local production Next.js server. They exercise the UI with simulated API responses.

## PA#6 demo preparation

Run `npm run --silent demo:pa6:files` for a new folder of public lab inputs and C++ sources.
Follow the [six-session checklist](plans/pa6-final-demo/phase-04-demo-rehearsal.md#demo-accounts)
for Docker prerequisites and the separate deployment checks. Install full Chromium with
`npx playwright install chromium`, then run `npm run demo:pa6:check` for a disposable check
or `npm run demo:pa6` to keep the six signed-in windows open. Start with an empty lab list.
Press Ctrl+C in the terminal to remove the local project and its volumes.

Use the [API checks](plans/pa6-final-demo/phase-04-demo-rehearsal.md#api-checks) in the
same terminal to demonstrate T1, A1, H2, H3 and A2 on a newly created lab. After an
approved PA#6 deployment, `npm run demo:pa6:live` opens six isolated windows for manual
sign-in. H2 sends a real Publish request after confirmation. Pause other reviewers first.

In the same terminal, type `trace 1` or `trace 2` after the three sorting tests pass.
The [worker and model checklist](plans/pa6-final-demo/phase-04-demo-rehearsal.md#worker-checks)
covers the local Q1 restart, hard rules, DeepSeek usage and budget refusals.
The checks read existing results. Submitting through the UI on a live worker can incur charges.
Only the disposable local project accepts `worker stop` and `worker start`.

## PA#6 offline end-to-end check

Run `npm run test:pa6` after [installing Chromium and checking Docker](scripts/LOCAL.md#pa6-offline-e2e).
Six isolated Chromium sessions exercise lab creation, submission, review, publication,
appeals and monitoring. The test uses a disposable Compose project and needs no provider key.

## PA#6 deployment preflight

Run `git fetch origin --prune --tags` and `npm run preflight:pa6` from each clean demo
checkout. The command compares the full SHA with the public build and checks both pages
and three anonymous API denials. During the PA#5 marking window, use
`npm run preflight:pa6 -- --pa5` to check the published tag separately.
See the [pre-demo checklist](plans/pa6-final-demo/phase-04-demo-rehearsal.md#preflight)
for exit codes, optional host checks and remaining live steps.

Before an approved release, follow the [PA#6 backup and rollback runbook](deploy/PA6.md).
Use `bash deploy/pa6-recovery.sh drill` for a disposable local PostgreSQL restore and API rollback.

## PA#3 prototype

The current production prototype is the Go API/worker in `apps/backend` and the
Next.js `/live` interface. [PA3.md](PA3.md) is the release/account/evidence index.
The public application is
<https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live>.
The original PA#2 documentation below describes the preserved compatibility app.

For a clean PA#3 checkout, install Node.js 22.13+ and Go **1.27.5**, then prepare
both dependency caches before an offline check:

```bash
npm ci --ignore-scripts
(cd apps/backend && go mod download)
```

The four marking commands are `npm run lint`, `npm run format:check`,
`npm run typecheck` and `npm test`. They cover Go and the existing Node workspaces.
CI supplies a disposable PostgreSQL 18.7 service so database integration tests
fail on connection errors instead of silently skipping. For local integration
checks, use a separate fixture instance and set `POSTGRES_URL`, as documented in
[the backend README](apps/backend/README.md); never point tests at the deployment.
`GOFLAGS=-p=1 npm test` serializes package scheduling on limited machines without
removing the race detector or concurrent test scenarios. Docker sandbox attacks
are proven by tag CI; the marker reads those results when Docker is unavailable.

The official evaluation bytes are in `evaluation/official/`, independently
verified by the published 128-file SHA-256 manifest at the start of `npm test`.
They are excluded from format/lint rewriting to preserve those exact bytes;
[provenance](evaluation/official-provenance.md) records the lecturer's course
hand-in instruction. Team cases and predictions remain separate.

The real semantic provider is NVIDIA NIM `minimaxai/minimax-m3.1-flash`.
The committed first run used 46,336 tokens across 38 successful calls for 47
solutions; an 80-submission lab at that measured batching is about
`46,336 / 38 × 80 = 97,549` tokens. The confirmed developer trial endpoint has
zero configured token price; the application still enforces USD 0.25 per lab,
160 reserved calls per lab and 1,000 per UTC day across all labs. Unknown pricing
is rejected; changing provider/tier requires a verified price schedule. See
[deployment configuration](deploy/AZURE.md) and the measured
[dev run](evaluation/dev-run/README.md). Unit/contract tests never call a live model.
The deployed worker's actual three-case NIM calls, sanitized prompts and
2:06.60 fallback recording are in
[live release evidence](docs/evidence/pa3-review/live-model/README.md).

## PA#4 trust gates

The trusted assessment is required on `main`. Three real-model evaluations
at `c1921db` achieved 97.30–100% dev-set recall, 0–0.98% unsure and zero
wrongful deductions. The recorded trial-tier model cost was USD 0.00 per
attempt. [Evidence report](PA4.md#repeated-real-model-dev-evaluations) ·
[CI run and artifacts](https://github.com/JakeConal/leetkob/actions/runs/46572371324)

The server requires assigned-TA review and a deliberate Publish before the
student can see their finalized grade. The marking image supports offline
execution and HTTPS proxy access to `integrate.api.nvidia.com`.
[Publish boundary](PA4.md#where-we-stop-it) ·
[Checker commands](apps/backend/checker/README.md)

Verified onboarding adds `/onboarding/register`, `/onboarding/verify`,
`/invitations/accept`, per-class invitation management for assigned TAs and
`/admin/classes` for administrators. Accounts are email-verified students;
TA access is administrator-assigned and never self-selected. See the
[onboarding contract](docs/contract/onboarding-api.md) and
[backend setup](apps/backend/README.md#verified-onboarding).

The **Release results** page (`/publication`) uses your actual classes and
paginated labs. Assigned TAs can refresh readiness, resolve blockers in the
review queue and deliberately confirm publication. Students can open their
own finalized result; administrators can observe live readiness and review
evidence read-only, but cannot release marks or view students' published grades.
[Release-page behavior and local verification](docs/evidence/release-results.md).

The `pa4` tag and tag CI, PA#4 deployment verification and lecturer's held-out
result are pending. Red team is awaiting target assignment.
[Current evidence and gaps](PA4.md#red-team-and-release-evidence-still-pending) ·
[Rubric self-assessment](SELF_ASSESSMENT_REPORT.md)

LeeTKOB is a teaching-assistant workflow for checking whether accepted C++ submissions follow lab constraints before marks are published. PA#2 establishes the repository harness, implements the contract of the irreversible publication step, and provides a reviewer-facing status dashboard.

## PA#2 scope

This checkpoint includes:

- the contract and executable behavior of `POST /labs/{labId}/publish`;
- signed PA#2 bearer claims, TA role and class ownership checks;
- submission-deadline and pending-review protection plus exact-response idempotency;
- RFC 9457 problem details and contract tests;
- a NestJS API using Fastify and a responsive Next.js reviewer dashboard using TanStack Query;
- identical local and pull-request quality commands.

It deliberately does not yet include durable storage, OAuth/OIDC, the C++ sandbox, queues, model calls, live review data, the evaluation dataset, or deployment. Those belong to PA#3 and later milestones. The dashboard review rows are explicitly demonstration data and contain no student identity or source code.

## Architecture

The repository is an npm-workspace modular monolith:

- `apps/api` contains the NestJS 12 application, Fastify transport, framework-independent publication domain, signed-claim boundary, in-memory adapters, and contract tests.
- `apps/web` contains the Next.js 16 App Router application. Most of the page is server-rendered; a small TanStack Query client boundary owns API-health loading, retry, and error states.
- `apps/backend` contains the PA#3 Go module (`github.com/JakeConal/leetkob/backend`): the `cmd/api`, `cmd/worker` and `cmd/checker` commands share domain ports under `internal/`. See [`apps/backend/README.md`](apps/backend/README.md).
- `docs/design/theme.md` documents the Swiss Minimalist practice workspace. Shared tokens live in `apps/web/app/globals.css`; assessment components use `apps/web/app/live/live.css` with `apps/web/app/live/practice.css`.

## PA#2 compatibility requirements

- Node.js 22.13 or newer
- npm 10 or newer
- Go 1.27.5 (snap: `snap install go`; the checks fail on any other version)
- Git

## Run the PA#2 compatibility app

```sh
git clone https://github.com/JakeConal/leetkob.git
cd leetkob
npm ci --ignore-scripts
cp .env.example .env
```

Set `AUTH_TOKEN_SECRET` to a locally generated high-entropy value before starting the server. Never commit `.env`.

Start the development process:

```sh
npm run dev
```

The dashboard starts at `http://127.0.0.1:3000` and the API starts at `http://127.0.0.1:3001`. Set `API_PORT`, `WEB_ORIGIN`, and `NEXT_PUBLIC_API_BASE_URL` when those defaults need to change. You can also run one side at a time with `npm run dev:web` or `npm run dev:api`.

## Quality commands

These exact commands run locally and as separate GitHub required checks:

| Check                   | Command                |
| ----------------------- | ---------------------- |
| Lint                    | `npm run lint`         |
| Format verification     | `npm run format:check` |
| Static type check       | `npm run typecheck`    |
| Unit and contract tests | `npm test`             |

Each root command covers both Node workspaces and, since PA#3, the Go backend (`apps/backend`) through [`scripts/go-check.mjs`](scripts/go-check.mjs): `lint` also runs `go vet ./...`, `format:check` also verifies `gofmt -l`, `typecheck` also compiles the Go packages, and `test` also runs `go test -race ./...`. The checks fail, rather than skip, when the pinned Go toolchain is absent. `npm run build` verifies both production builds. The additional security job runs `npm run security`, which scans the current tree and reachable Git history for high-confidence credential patterns, runs `npm audit --audit-level=high`, and runs pinned `govulncheck v1.10.0` over the Go module.

## Publication contract

The standalone client contract is in [`docs/contract/publish-lab.md`](docs/contract/publish-lab.md). The route requires:

- `Authorization: Bearer <signed-claim>`;
- `Idempotency-Key: <8-128 printable ASCII characters>`;
- an empty request body.

Publication is allowed only when server time is equal to or later than the lab's submission deadline and every review-queue item has a TA decision. This follows [product-owner FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-12). A pre-deadline attempt returns the documented `lab-still-open` RFC 9457 problem, and a same-key retry replays that exact response.

The PA#2 HMAC claim verifier is an isolated boundary for deterministic testing. Replace it with the deployment identity provider before production; callers never provide trusted role or class headers.

`GET /health` returns the safe API status used by the dashboard. It does not expose configuration, credentials, student data, or storage details.

## Production contract and broader draft

The implemented PA#3 subset is
[`docs/contract/pa3-api.md`](docs/contract/pa3-api.md), with the authoritative
[`pa3-openapi.json`](docs/contract/pa3-openapi.json). It serves authentication,
classes, lab authoring, submissions and private reviews under `/v2`.
The broader draft below also describes later features that are not implemented.

- [`docs/contract/v2/README.md`](docs/contract/v2/README.md) and [`docs/contract/v2/openapi.yaml`](docs/contract/v2/openapi.yaml) define the `/v2` resource families: errors, authorization, idempotency, revisions, time and decimal representations, frontend type generation, and the separation from the unversioned v1.1 route.
- [`docs/contract/messages/README.md`](docs/contract/messages/README.md) defines the versioned judge and checker message envelopes.
- `docs/contract/v2/fixtures/` and `docs/contract/messages/v1/fixtures/` hold language-neutral fixtures. `npm test` checks them against both contracts in `apps/api/test/contract/production-contract.test.ts`.

The v1.1 publication contract above is unchanged.

## Model cost and secret policy

PA#3 uses NVIDIA NIM `minimaxai/minimax-m3.1-flash` behind an injected provider
boundary, configurable through `MODEL_NAME`. The enforced maximum is **USD 0.25
per lab**, reserved durably before dispatch. Processing returns `unsure` on
exhaustion; unknown prices refuse dispatch. See the PA#3 section above for
observed cost and the additional zero-price request ceilings.

PA#2 performs **no model calls**. Unit tests and contract tests must never make a
real model request. In deployment the operator-managed token file is mounted
only into the trusted worker; no provider key enters Git, logs, tests, the
compiler/analyzer boundary or API responses.

## Repository evidence

- PA#2 evidence index: [`PA2.md`](PA2.md)
- Assistant decisions: [`AI-LOG.md`](AI-LOG.md)
- Rubric self-assessment: [`SELF_ASSESSMENT_REPORT.md`](SELF_ASSESSMENT_REPORT.md)
- Historical PA#2 OpenSpec change: [`openspec/changes/archive/2026-10-25-establish-pa2-quality-gate`](openspec/changes/archive/2026-10-25-establish-pa2-quality-gate)

## License

Coursework repository for CSC13114 Advanced Web Application Development.
