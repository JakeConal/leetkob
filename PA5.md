# PA#5 — Final Build, Running and Observed

> **Status:** Pre-deployment scaffold on `feat/pa5-final-build`. Local implementation, contract tests, browser verification, worker crash recovery, and offline/local load checks are complete. Live Azure PA#5 deployment, public HTTPS `/version` verification, live SLO alert rehearsal, public 80-submission load test, `pa5` tag push, and the post-tag walkthrough video remain pending explicit deployment release.

## 1. Public Deployment and Version Endpoint

- **Public URL:** _Pending PA#5 public deployment._ (Target host: the existing Azure VM documented in [`deploy/AZURE.md`](deploy/AZURE.md), previously serving PA#3/PA#4 at `https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live`.)
- **Version endpoint:** `GET /version` (implementation: [`apps/web/app/version/route.ts`](apps/web/app/version/route.ts)). Returns `{"commit":"<40-hex-sha>"}` with `Cache-Control: no-store` when built with `LEETKOB_COMMIT`, or `{"commit":null}` for unversioned local builds.
- **Release tag verification (after tagging `pa5`):** Compare `git rev-parse 'pa5^{commit}'` against `curl -fsS "$BASE_URL/version"`.
- **Marking accounts:** Provisioned with `cmd/provision-pa5` ([`deploy/PA5-ACCOUNTS.md`](deploy/PA5-ACCOUNTS.md)) for the walkthrough class (TA, Student 1, Student 2), the separate load class (TA + 80 students), and the dedicated classless read-only telemetry observer. Credentials are delivered exclusively in the private `ACCESS.md` inside the hand-in archive (`ACCESS.md` is listed in `.gitignore` and never committed).

### How the deployment is made

Run from the reviewed release checkout on the Azure host (`/opt/leetkob`) using Azure VM Run Command (see [`deploy/AZURE.md`](deploy/AZURE.md), [`deploy/NIM.md`](deploy/NIM.md), and [`deploy/PA5-ACCOUNTS.md`](deploy/PA5-ACCOUNTS.md)):

```bash
set -eu
cd /opt/leetkob
export LEETKOB_COMMIT="$(git rev-parse HEAD)"

# 1. Build isolated sandbox, checker, and analyzer images
docker build -t leetkob-cpp17:pa3 apps/backend/sandbox/cpp17
docker build -f apps/backend/checker/Dockerfile -t leetkob-local-checker:pa3 apps/backend
docker build -f scripts/local-analyzer.Dockerfile -t leetkob-local-analyzer:pa3 apps/backend

# 2. Build application images (passing LEETKOB_COMMIT into the web build)
docker compose --env-file /etc/leetkob/deploy.env \
  -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml \
  build api worker web

# 3. Start PostgreSQL, API, live-model worker, web, and HTTPS reverse proxy
docker compose --env-file /etc/leetkob/deploy.env \
  -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml \
  --profile public up -d --wait

# 4. Verify local health and baked release commit
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:3000/version
```

On first PA#5 rollout against an existing database, confirm the worker role grants in [`apps/backend/db/002_worker_permissions.sql`](apps/backend/db/002_worker_permissions.sql) are applied, run `cmd/provision-pa5` writing credentials to an operator-only `0600` file outside the checkout, and set `PA5_OBSERVER_IDS` in `/etc/leetkob/deploy.env` before recreating `api`. Always retain both `deploy/docker-compose.yml` and `deploy/docker-compose.model.yml` on every `up`/recreate so the worker keeps its bounded NVIDIA NIM configuration (`minimaxai/minimax-m3.1-flash`, USD 0.25 per-lab cap, 160 calls/lab, 1,000 calls/UTC day).

### Where each environment's configuration lives

No live secret value is stored in Git, container images, or logs.

| Environment                                                             | Configuration location (by name)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Scope                                                                                            |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Local development & smoke                                               | `scripts/run-local.sh` (ephemeral local state dir, `MODEL_OFF=1`), templates [`deploy/.env.example`](deploy/.env.example) and [`.env.example`](.env.example)                                                                                                                                                                                                                                                                                                                                                                                                                      | Local PostgreSQL, API, web, sandbox worker, synthetic accounts                                   |
| CI (GitHub Actions)                                                     | [`.github/workflows/quality.yml`](.github/workflows/quality.yml), GitHub repository variables (`REAL_EVAL_*`), and GitHub Actions secrets (model API key, Sonar token)                                                                                                                                                                                                                                                                                                                                                                                                            | Lint, format, typecheck, Go/web/load tests, build, security, trusted eval                        |
| Production Azure VM (`vm-leetkob-pa3`, `jenkins_group`, Southeast Asia) | `/etc/leetkob/deploy.env` (`0600`, outside checkout: DB credentials, `WORKER_DATABASE_URL`, `WEB_ORIGIN`, `PUBLIC_HOST`, `DOCKER_GID`, `PA5_OBSERVER_IDS`, `LEETKOB_COMMIT`, `WORKER_JUDGE_LEASE_SECONDS`, `WORKER_CHECK_LEASE_SECONDS`); `/etc/leetkob/model-token` (`0400`, uid/gid `65534`, mounted into `worker` only via [`deploy/docker-compose.model.yml`](deploy/docker-compose.model.yml)); optional `/etc/leetkob/onboarding-mail.env` ([`deploy/ONBOARDING-MAIL.md`](deploy/ONBOARDING-MAIL.md)); Docker volumes `pgdata`, `caddy_data`, `caddy_config`, `model_audit` | Public HTTPS service (`caddy` on TCP 80/443; `postgres`, `api`, `web` bound to `127.0.0.1` only) |

### Backup, recovery, and rollback

- **Database backup & restore verification:** Before a release, take a logical snapshot with `pg_dump` into a private operator directory (`0700`) and verify restoration into a separate disposable database—never overwrite live `pgdata`. _(Live PA#5 backup/restore drill pending deployment.)_
- **Rollback to previous release:** Check out the preceding tested Git commit in `/opt/leetkob`, rebuild `api`, `worker`, and `web` with that commit's `LEETKOB_COMMIT`, and run `docker compose --env-file /etc/leetkob/deploy.env -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml --profile public up -d --wait`. Keep `pgdata` and Caddy volumes intact; never run `down -v` or reverse schema migrations automatically (migrations `001`–`006` are additive and non-destructive). See [`deploy/AZURE.md`](deploy/AZURE.md). _(Live rollback verification pending deployment.)_
- **Worker crash and retry-exhausted job recovery:** See [`deploy/RECOVERY.md`](deploy/RECOVERY.md) for bounded `60s`/`90s` leases with `lease/3` heartbeat renewal, attempt fencing, and the DB-owner-only `recover-job` operator CLI that requeues failed jobs without altering `submissions.received_at` or bypassing Publish gates.

## 2. Publishing, Appeals, and Real-Time Results

API specification: [`docs/contract/pa5-appeals.md`](docs/contract/pa5-appeals.md) · [`docs/contract/pa5-appeals-openapi.json`](docs/contract/pa5-appeals-openapi.json).

### Product Owners' FAQ entries relied upon

Pinned reference: [`tkob-team/LeeTKOB-FAQ` (`2b82b90`)](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md).

- **[FAQ-08](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-08):** Before Publish, grades and deductions are concealed from students (`GET /v2/labs/{labId}/grades/me/detail` returns HTTP `404` `https://leetkob.example/problems/grade-not-found`). After Publish, each student sees only their frozen score, confirmed deductions, TA-confirmed `evidenceLines`, and their own frozen source (`GET /v2/submissions/{submissionId}/source`); internal checker proposals, raw evidence text, prompts, and sampling state are never exposed.
- **[FAQ-11](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-11) & [FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-12):** Counted Accepted submissions start at `10.00` minus remaining confirmed deductions, floored at `0.00`. Accepting an appeal removes that deduction from the formula and appends a new immutable grade version recording author, timestamp, and reason. A TA manual grade adjustment (`PUT /v2/labs/{labId}/grades/{studentId}/adjustment`) stores `targetGrade - formulaGrade`, is preserved across future appeal acceptances (clamped to `0.00–10.00`), and keeps `publishedAt` fixed.
- **[FAQ-13](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-13):** Each published deduction allows at most one appeal within `[publishedAt, publishedAt + 7 days)`. A request at or after the deadline returns HTTP `409` `https://leetkob.example/problems/appeal-window-closed`.
- **[FAQ-14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-14):** Appeals are single-decision and **cannot be reopened** once resolved. A second resolution returns HTTP `409` `https://leetkob.example/problems/appeal-already-resolved`; a second appeal with a different `Idempotency-Key` returns HTTP `409` `https://leetkob.example/problems/appeal-already-exists`. Because resolved appeals do not reopen, walkthrough step 5 demonstrates a rejection on one confirmed deduction and an acceptance on a second confirmed deduction (and TAs also retain a reasoned, versioned grade-adjustment action if a post-rejection score change is warranted).

### Six-step grading walkthrough

1. **Create lab (TA):** Sign in at `/live`, open `/live/classes`, select the walkthrough class, and create a lab with tests and two constraints (one hard rule and one semantic/model constraint), each with a deduction and a short valid deadline.
2. **Submit, watch auto-update, and test early appeal (Students 1 & 2):** Student 1 submits a compliant C++ solution; Student 2 submits a solution violating constraints. On `/live/submissions/{submissionId}`, the page polls every 2 seconds (surviving transient connection failures) and updates automatically from `queued` to the final judge verdict without a manual reload. Before Publish, Student 2 has no deduction ID; attempting `POST /v2/deductions/{syntheticUuid}/appeals` returns HTTP `404` `https://leetkob.example/problems/deduction-not-found` (and `GET /v2/labs/{labId}/grades/me/detail` returns HTTP `404` `https://leetkob.example/problems/grade-not-found`), storing no appeal or replay entry.
3. **Review and Publish (TA):** Wait for the deadline, resolve all required items in the review queue, then open `/publication` and press **Publish** (requires `Idempotency-Key` and passes server-side readiness gates).
4. **Read published marks (Students 1 & 2):** Each student opens `/publication` (or the lab's published result panel) to inspect their published grade, confirmed deductions, `evidenceLines`, and frozen submitted source.
5. **Appeal, reject, and accept (Student 2 & TA):** Student 2 appeals one confirmed deduction with an explanation; the TA rejects it with a written reason, and Student 2 sees the rejection reason, author, and timestamp. Per **FAQ-14**, resolved appeals do not reopen; to verify score recalculation and versioned audit history on acceptance, Student 2 appeals a second confirmed deduction and the TA accepts it (or the TA records a reasoned grade adjustment), incrementing the published grade version and updating Student 2's mark.
6. **Cross-student appeal refusal (Student 1):** Using Student 2's deduction ID after Publish, Student 1 attempts `POST /v2/deductions/{deductionId}/appeals` and receives HTTP `404` `https://leetkob.example/problems/deduction-not-found` (concealing existence across students).

_Status: Verified locally across PostgreSQL integration tests, 79/79 Playwright browser tests, and `scripts/pa5-smoke.mjs`; public HTTPS walkthrough pending deployment._

## 3. Logs, Metrics, Traces, SLO, and Alert

API specification: [`docs/contract/pa5-operations.md`](docs/contract/pa5-operations.md) · [`docs/contract/pa5-operations-openapi.json`](docs/contract/pa5-operations-openapi.json).

- **Observability UI:** Built-in read-only operations dashboard at `/live/operations` (URL prefix matches the deployed HTTPS origin once live). Sign in with the dedicated classless observer account in private `ACCESS.md` (authorized server-side via `PA5_OBSERVER_IDS`).
- **Structured logs and submission traces:** API and worker emit structured JSON logs (`level`, `time`, `service`, `submissionId`, `traceId`). Looking up any `submissionId` in `/live/operations` (or `GET /v2/operations/submissions/{submissionId}`) shows linked structured log events and distributed spans crossing the HTTP ingress → durable queue → `judge.sandbox` → hard rules → each model provider attempt (`model`, input/output tokens, settled micro-USD cost) → stored verdict. Logs and trace SQL projections exclude credentials, model keys, student names/IDs in prompts, source code, prompts, raw provider payloads, and hidden tests.
- **Dashboard metrics:** Filterable by time window (up to 7 days) and optional `labId`: HTTP request rate and 4xx/5xx error counts, independent `judge` and `check` queue depth and oldest-job age, judge duration (`p50`/`p95`), model call count/latency/errors/timeouts/cap-blocked count, `unsure` verdict share, and settled spend plus open/retained holds against the selected lab's configured USD cap.
- **Service Level Objective (SLO):** **At least 95% of durably accepted submissions reach a stored final judge result (`AC`, `WA`, `TLE`, `CE`, `RE`, or `MLE`) within 60 seconds of receipt**, evaluated once per minute over the 15-minute receipt window ending 60 seconds before evaluation (`[now - 16m, now - 1m)`).
- **SLO alert and firing evidence:** The API persists alert state transitions in PostgreSQL (`operations_slo_alerts`), opening an alert when a non-empty window falls below 95% and resolving it when a subsequent non-empty window reaches ≥95%. Each transition emits a structured `slo alert changed` log entry carrying the matching `alertId` and evaluation timestamp, visible in the `/live/operations` Alerts panel and `GET /v2/operations/alerts`.
  - **Local rehearsal evidence:** Verified firing and recovery in [`docs/evidence/pa5-local/first-alert.jsonl`](docs/evidence/pa5-local/first-alert.jsonl).
  - **Public deployment alert evidence:** _Pending PA#5 deployment and live alert rehearsal on the Azure host._

## 4. Load Test: 80 Submissions at Once

- **Container & instructions:** [`load/Dockerfile`](load/Dockerfile) · [`load/README.md`](load/README.md)
- **Results report:** [`load/RESULT.md`](load/RESULT.md)

Exact commands from the repository root (self-contained image, no bind mounts, network-only access to the public HTTPS deployment; sandbox controls stay enabled):

```sh
docker build -t leetkob-load ./load
docker run --rm -e BASE_URL -e LOAD_CREDENTIALS leetkob-load
```

Set `BASE_URL` to the deployed HTTPS origin and `LOAD_CREDENTIALS` to the JSON object supplied in private `ACCESS.md` (`classId`, `ta`, `observer`, and 80 distinct `students`).

_Status: Offline container and mock verification (`5/5` tests with `--network none`) and a local model-off Docker-sandbox benchmark are complete. The public 80-submission run with live NVIDIA NIM, live `/live/operations` screenshot, first-saturated-resource analysis, and any resulting optimization commit are pending deployment and will be recorded in [`load/RESULT.md`](load/RESULT.md)._

## 5. Incident Post-Mortem

- **Report:** [`docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md`](docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md)
- **Incident:** Real December 1, 2026 PA#4 trusted-evaluation CI outage triggered by NVIDIA NIM HTTP `429` throttling (79 and 90 `429` responses across two failed attempts, 57m 38s gate outage, zero student marks affected), covering all seven rubric sections, GitHub Actions/Git timeline links, fix PR #70 (`3687963`), and completed/tracked follow-ups.

## 6. Walkthrough Recording, AI Log, and Self-Assessment

- **Walkthrough recording (≤10 min continuous, recorded after tagging `pa5` on the public HTTPS URL):** _Pending — stable unlisted video link will be inserted here before tagging `pa5`._
- **AI log:** [`AI-LOG.md`](AI-LOG.md) _(local PA#5 entries recorded; production deployment, live alert, and measured per-lab production model cost pending public run)._
- **Self-assessment report:** [`SELF_ASSESSMENT_REPORT.md`](SELF_ASSESSMENT_REPORT.md) _(to be updated with final PA#5 rubric rows and evidence before packaging the submission archive)._
