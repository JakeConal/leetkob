# PA#5 — Final Build, Running and Observed

> **Status:** All three 80-submission runs passed the 15-minute load test over public Azure HTTPS. [Run 3](load/RESULT.md#run-3-on-azure) on `ba11d28` captured 80 complete traces, but only 12/80 verdicts were stored within 60 seconds (15% vs. the 95% target). The six-step walkthrough was verified on `b0f3b64`. Final merge to `main`, pushing tag `pa5`, redeploying the exact `pa5` commit SHA, recording the continuous post-tag walkthrough video, and packaging the final hand-in zip remain before submission.

## 1. Public Deployment and Version Endpoint

- **Public URL:** <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live> (HTTPS over Caddy with Let's Encrypt certificate valid through `2027-02-26`, HSTS enabled; hosted on `vm-leetkob-pa3`, `Standard_B2als_v2` 2 vCPU / 4 GiB RAM, Ubuntu 24.04 with Landlock enabled, Southeast Asia).
- **Version endpoint:** <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/version> (implementation: [`apps/web/app/version/route.ts`](apps/web/app/version/route.ts)). Returns `{"commit":"<40-hex-sha>"}` with `Cache-Control: no-store` from the build-time `LEETKOB_COMMIT` argument (or `{"commit":null}` on unversioned local builds).
- **Release tag verification (after tagging `pa5`):** Compare `git rev-parse 'pa5^{commit}'` against `curl -fsS https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/version`. Before tagging, both Run 3 version checks returned [`ba11d28`](https://github.com/JakeConal/leetkob/commit/ba11d2830c2242cb720958de3042a334bf05201a) (`ba11d2830c2242cb720958de3042a334bf05201a`).
- **Marking accounts:** Provisioned in Azure PostgreSQL with `cmd/provision-pa5` ([`deploy/PA5-ACCOUNTS.md`](deploy/PA5-ACCOUNTS.md)) for the walkthrough class (TA, Student 1, Student 2), the separate load class (TA + 80 students), and the dedicated classless read-only telemetry observer (`24cf4bd5-aab4-4a3e-af1e-97038f1b0105`). Credentials are delivered exclusively in the private `ACCESS.md` inside the hand-in zip (`ACCESS.md` is listed in `.gitignore` and never committed).

### How the deployment is made

Releases use immutable checkouts and image tags under `/opt/leetkob-releases/<full-sha>` on `vm-leetkob-pa3` via Azure VM Run Command (see [`deploy/AZURE.md`](deploy/AZURE.md), [`deploy/NIM.md`](deploy/NIM.md), and [`deploy/PA5-ACCOUNTS.md`](deploy/PA5-ACCOUNTS.md)):

```bash
set -eu
SHA="<full-40-hex-commit-sha>"
SHORT="${SHA:0:7}"
REL_DIR="/opt/leetkob-releases/$SHA"
ENV_FILE="/etc/leetkob/deploy.env"
REL_YML="/opt/leetkob-releases/release-$SHORT.yml"

# 1. Check out the exact reviewed commit
git clone --no-checkout https://github.com/JakeConal/leetkob.git "$REL_DIR"
cd "$REL_DIR"
git fetch --depth 1 origin "$SHA"
git checkout --detach "$SHA"
test "$(git rev-parse HEAD)" = "$SHA"

# 2. Build isolated checker, analyzer, and release application images sequentially
docker build -f apps/backend/checker/Dockerfile \
  -t "leetkob-local-checker:pa5-$SHORT" -t leetkob-local-checker:pa3 apps/backend
docker build -f scripts/local-analyzer.Dockerfile \
  -t "leetkob-local-analyzer:pa5-$SHORT" -t leetkob-local-analyzer:pa3 apps/backend
docker build -f deploy/Dockerfile.backend -t "leetkob-pa5-api:$SHORT" .
docker build -f deploy/Dockerfile.worker -t "leetkob-pa5-worker:$SHORT" .
docker build -f deploy/Dockerfile.web \
  --build-arg PA3_API_ORIGIN=http://api:8080 \
  --build-arg "LEETKOB_COMMIT=$SHA" \
  -t "leetkob-pa5-web:$SHORT" .

# 3. Cut over API (applies additive migrations 004-006), reapply worker grants, then cut over worker + web
COMPOSE="docker compose --env-file $ENV_FILE -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml -f $REL_YML"
$COMPOSE up -d --no-deps --wait api
docker exec -i leetkob-postgres-1 sh -eu -c \
  'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-leetkob}" -d "${POSTGRES_DB:-leetkob}"' \
  < apps/backend/db/002_worker_permissions.sql
$COMPOSE up -d --no-deps --wait worker web

# 4. Verify health and release commit
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:3000/version
```

Always retain both `deploy/docker-compose.yml` and `deploy/docker-compose.model.yml` on every `up`/recreate so the worker keeps its bounded NVIDIA NIM configuration (`minimaxai/minimax-m3.1-flash`, USD 0.25 per-lab cap, 160 calls/lab, 1,000 calls/UTC day). For one-off `cmd/provision-pa5` batch Argon2id hashing of 85 accounts on a swapless VM, run the one-off container with `--memory 512m` mounting `/etc/leetkob/pa5-private:/private-pa5` (mode `0700`, uid/gid `65534`).

### Where each environment's configuration lives

No live secret value is stored in Git, container images, or logs.

| Environment                                                             | Configuration location (by name)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Scope                                                                                            |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Local development & smoke                                               | `scripts/run-local.sh` (ephemeral local state dir, `MODEL_OFF=1`), templates [`deploy/.env.example`](deploy/.env.example) and [`.env.example`](.env.example)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Local PostgreSQL, API, web, sandbox worker, synthetic accounts                                   |
| CI (GitHub Actions)                                                     | [`.github/workflows/quality.yml`](.github/workflows/quality.yml), GitHub repository variables (`REAL_EVAL_*`), and GitHub Actions secrets (model API key, Sonar token)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Lint, format, typecheck, Go/web/load tests, build, security, trusted eval                        |
| Production Azure VM (`vm-leetkob-pa3`, `jenkins_group`, Southeast Asia) | `/etc/leetkob/deploy.env` (`0600`, outside checkout: DB credentials, `WORKER_DATABASE_URL`, `WEB_ORIGIN`, `PUBLIC_HOST`, `DOCKER_GID`, `PA5_OBSERVER_IDS`, `LEETKOB_COMMIT`, `WORKER_JUDGE_CONCURRENCY`, `WORKER_JUDGE_LEASE_SECONDS`, `WORKER_CHECK_LEASE_SECONDS`); `/etc/leetkob/model-token` (`0400`, uid/gid `65534`, mounted into `worker` only via [`deploy/docker-compose.model.yml`](deploy/docker-compose.model.yml)); `/etc/leetkob/pa5-private/.env.pa5-access.json` (`0600`, operator-only); `/etc/leetkob/backups/` (`0700`); `/opt/leetkob-releases/release-*.yml`; Docker volumes `pgdata`, `caddy_data`, `caddy_config`, `model_audit` | Public HTTPS service (`caddy` on TCP 80/443; `postgres`, `api`, `web` bound to `127.0.0.1` only) |

### Backup, recovery, and rollback

- **Database backup & isolated restore verification:** Verified on `2026-12-13T10:27:38Z` prior to PA#5 cutover: `pg_dump --clean --if-exists | gzip -9` wrote `/etc/leetkob/backups/pre-pa5-20261213T102738Z.sql.gz` (`41 KiB`, mode `0600`) and restored cleanly (`psql -v ON_ERROR_STOP=1`) into an isolated disposable `postgres` container (`26` public tables, `5` pre-PA5 users, `2` classes, `13` labs, `26` submissions) without touching live `pgdata`.
- **Rollback to previous release:** The release immediately before `ba11d28` was `b0f3b64374ccb3f895c700f250d3554c54dcbae3` with overlay `/opt/leetkob-releases/release-b0f3b64.yml`. To roll back without rebuilding, use that checkout and overlay.
  ```bash
  cd /opt/leetkob-releases/<previous-full-sha>
  docker compose --env-file /etc/leetkob/deploy.env \
    -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml \
    -f /opt/leetkob-releases/release-<prev-short>.yml \
    up -d --no-deps --wait api worker web
  ```
  Keep `pgdata` and Caddy volumes intact; never run `down -v` or reverse schema migrations automatically (migrations `001`–`006` are additive and non-destructive). See [`deploy/AZURE.md`](deploy/AZURE.md).
- **Worker crash and retry-exhausted job recovery:** See [`deploy/RECOVERY.md`](deploy/RECOVERY.md) for bounded `60s`/`90s` leases with `lease/3` heartbeat renewal, attempt fencing, and the DB-owner-only `recover-job` CLI that requeues retry-exhausted jobs without altering `submissions.received_at` or bypassing Publish gates.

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
2. **Submit, watch auto-update, and test early appeal (Students 1 & 2):** Student 1 submits a compliant C++ solution; Student 2 submits a solution violating constraints. On `/live/submissions/{submissionId}`, the page polls every 2 seconds (surviving transient connection errors) and updates automatically from `queued` to the final judge verdict without a manual reload. Before Publish, Student 2 has no deduction ID; attempting `POST /v2/deductions/{syntheticUuid}/appeals` returns HTTP `404` `https://leetkob.example/problems/deduction-not-found` (and `GET /v2/labs/{labId}/grades/me/detail` returns HTTP `404` `https://leetkob.example/problems/grade-not-found`), storing no appeal or replay entry.
3. **Review and Publish (TA):** Wait for the deadline, resolve all required items in the review queue, then open `/publication` and press **Publish** (requires `Idempotency-Key` and passes server-side readiness gates).
4. **Read published marks (Students 1 & 2):** Each student opens `/publication` (or the lab's published result panel) to inspect their published grade, confirmed deductions, `evidenceLines`, and frozen submitted source.
5. **Appeal, reject, and accept (Student 2 & TA):** Student 2 appeals one confirmed deduction with an explanation; the TA rejects it with a written reason, and Student 2 sees the rejection reason, author, and timestamp. Per **FAQ-14**, resolved appeals do not reopen (`409 appeal-already-resolved`); to verify score recalculation and versioned audit history on acceptance, Student 2 appeals a second confirmed deduction and the TA accepts it (or the TA records a reasoned grade adjustment), incrementing the published grade version and updating Student 2's mark.
6. **Cross-student appeal refusal (Student 1):** Using Student 2's deduction ID after Publish, Student 1 attempts `POST /v2/deductions/{deductionId}/appeals` and receives HTTP `404` `https://leetkob.example/problems/deduction-not-found` (concealing existence across students).

**Live public verification (`2026-12-13`, `b0f3b64`, lab `6ebadbac-ee2c-4a3a-bedf-0a4f17be1579`):** All 6 steps passed over HTTPS with real NVIDIA NIM checking (`minimaxai/minimax-m3.1-flash`): Student 1 (`d54581a2-5aad-43da-8903-7abf62f80a2c`, merge sort) scored `10.00`, Student 2 (`70b7c1b5-7bd6-4de5-b845-2ae09d41d0ac`, `std::sort`) scored `3.00` before appeals, early appeal/grade returned `404 deduction-not-found`/`grade-not-found`, rejecting `C1` blocked reopening (`409 appeal-already-resolved`), accepting `C2` updated Student 2 to `7.00`, and Student 1's cross-student appeal returned `404 deduction-not-found`.

## 3. Logs, Metrics, Traces, SLO, and Alert

API specification: [`docs/contract/pa5-operations.md`](docs/contract/pa5-operations.md) · [`docs/contract/pa5-operations-openapi.json`](docs/contract/pa5-operations-openapi.json).

- **Observability UI:** <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live/operations> — built-in read-only operations dashboard. Sign in with the dedicated classless observer account in private `ACCESS.md` (authorized server-side via `PA5_OBSERVER_IDS`; unauthenticated requests receive `401`, non-observer students receive `403`).
- **Structured logs and submission traces:** API and worker emit structured JSON logs (`time`, `level`, `service`, `submissionId`, `traceId`). Looking up any `submissionId` in `/live/operations` (or `GET /v2/operations/submissions/{submissionId}`) shows linked structured log events and distributed spans crossing `api/http.request` → `worker/judge.queue` → `worker/judge.sandbox` → `worker/judge.store` → `worker/check.queue` → `worker/check.run` → `worker/check.analyzer` → `worker/check.hard_rules` → `worker/model.call` (`model`, `inputTokens`, `outputTokens`, `costMicros`) → `worker/check.store`. For example, live walkthrough submission `70b7c1b5-7bd6-4de5-b845-2ae09d41d0ac` traced all 10 spans across API and worker including `model.call` (`1,042 ms`, `minimaxai/minimax-m3.1-flash`, `715` input / `62` output tokens, `0` micro-USD). Logs and trace SQL projections exclude credentials, model keys, student names/IDs in prompts, source code, prompts, raw provider payloads, and hidden tests.
- **Dashboard metrics:** Filterable by time window (up to 7 days) and optional `labId`: HTTP request rate and 4xx/5xx error counts, independent `judge` and `check` queue depth and oldest-job age, judge duration (`p50`/`p95`), model call count/latency/errors/timeouts/cap-blocked count, `unsure` verdict share, and settled spend plus open/retained holds against the selected lab's configured USD 0.25 cap.
- **Service Level Objective (SLO):** **At least 95% of durably accepted submissions reach a stored final judge result (`AC`, `WA`, `TLE`, `CE`, `RE`, or `MLE`) within 60 seconds of receipt**, evaluated once per minute by the API over the 15-minute receipt window ending 60 seconds before evaluation (`[now - 16m, now - 1m)`).
- **SLO alert and real firing evidence on Azure:** Durable alert state in PostgreSQL (`operations_slo_alerts`) transitions to `firing` below 95% and `resolved` when a subsequent non-empty window meets ≥95%, emitting matching `slo alert changed` log entries ([logs for alerts 1 and 3](docs/evidence/pa5-azure/slo-alert-logs.jsonl)).
  - **Alert ID 1 (controlled worker-pause rehearsal, 0 model calls):** Fired `2026-12-13T10:42:00Z` (`good=0, total=1`, log line 1 at `10:42:12Z`) after pausing `leetkob-worker-1` for submission `b065b5e9-d1dc-48d3-9daf-96722b2952db`; resolved `2026-12-13T10:44:00Z` (`good=20, total=21`, `95.24%`, log line 2 at `10:44:12Z`).
  - **Alert ID 3 (organic 80-submission load-test breach):** Fired `2026-12-13T10:53:00Z` (`good=35, total=103`, `33.98%`, log line 3 at `10:53:12Z`) during Run 1's 80-submission queue saturation; resolved `2026-12-13T11:29:00Z` (`good=1, total=1`, `100%`, log line 4 at `11:29:12Z`) once the burst rolled out of the 15-minute window.
  - **Alert ID 33 (Run 3)** fired at the `2026-12-13T14:09:00Z` evaluation. Only `12/80` results (15%) were stored within 60 seconds against the 95% target. The [API log and observer snapshot](docs/evidence/pa5-azure/ba11d28-load-telemetry.json) agree. The alert was still firing at the last observation (`14:14:25Z`).

## 4. Load Test: 80 Submissions at Once

- **Container & instructions:** [`load/Dockerfile`](load/Dockerfile) · [`load/README.md`](load/README.md)
- [Results for all three runs](load/RESULT.md) · [Run 3 load output, observer snapshots and database checks](docs/evidence/pa5-azure/ba11d28-load-telemetry.json) · [Run 2 dashboard screenshot](docs/evidence/pa5-azure/load-dashboard.png)

Exact commands from the repository root (self-contained image, no bind mounts, network-only access to the public HTTPS deployment; sandbox controls stay enabled):

```sh
docker build -t leetkob-load ./load
docker run --rm -e BASE_URL -e LOAD_CREDENTIALS leetkob-load
```

Set `BASE_URL=https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com` and `LOAD_CREDENTIALS` to the JSON object supplied in private `ACCESS.md` (`classId`, `ta`, `observer`, and 80 distinct `students`).

**Run 3 on `ba11d28` (2026-12-13, 14:07–14:14 UTC)** passed in **388.845 s**. The load container on the Azure VM sent 80 submissions over public HTTPS within 22 ms. All 80 received HTTP 202 on the first attempt and finished with AC. There were no duplicates or HTTP 5xx responses. Median time from send to observed verdict was 184.819 s and p95 was 338.765 s. Both queues drained.

The observer and PostgreSQL confirmed **80/80 complete traces** from submission to `check.store`. The previous run had 56/80 linked HTTP roots. NVIDIA NIM returned 34 successful responses and 46 HTTP 429s. All 46 affected C2 checks were marked `unsure` and require TA review. The lab recorded `$0.00` against its `$0.25` cap at the configured developer-tier rate.

## 5. Incident Post-Mortem

- **Report:** [`docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md`](docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md)
- **Incident:** Real December 1, 2026 PA#4 trusted-evaluation CI outage triggered by NVIDIA NIM HTTP `429` throttling (79 and 90 `429` responses across two failed attempts, 57m 38s gate outage, zero student marks affected), covering all seven rubric sections, GitHub Actions/Git timeline links, fix PR #70 (`3687963`), and completed/tracked follow-ups.

## 6. Walkthrough Recording, AI Log, and Self-Assessment

- **Walkthrough recording (≤10 min continuous, recorded after tagging `pa5` on the public HTTPS URL):** _Pending — stable unlisted video link to be inserted before tagging `pa5`._
- **AI log:** [`AI-LOG.md`](AI-LOG.md) _(includes local implementation/review and live Azure deployment, SLO alerts, load test, caught assistant mistakes, and measured per-lab production model cost)._
- **Self-assessment report:** [`SELF_ASSESSMENT_REPORT.md`](SELF_ASSESSMENT_REPORT.md) _(to be updated with final PA#5 rubric rows and evidence before packaging the submission archive)._
