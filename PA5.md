# PA#5 — Final Build, Running and Observed

> **Release for marking** · [`pa5`](https://github.com/JakeConal/leetkob/tree/pa5) · [Public application](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live) · [Version](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/version) · [Operations](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live/operations)
>
> The [5:14 walkthrough](https://youtu.be/JFJ8ssHpuXg) shows all six steps on `pa5` (`7786b4d`). The earlier rehearsal used `b0f3b64`. [Run 6](load/RESULT.md#run-6-on-azure) on `pa5` passed in 5 min 53 s with 80/80 AC and 80/80 model calls, but only 14/80 verdicts met the 60-second target. On 21 December the production model moved from NVIDIA NIM to DeepSeek `deepseek-flash` through configuration only, after NIM calls began timing out in [Run 5](load/RESULT.md#run-5-on-azure).

**Submission is due 23 December 2026 at 22:00 UTC+7.** Keep the tagged build online throughout marking, from 24 December through **30 December 2026 at 22:00 UTC+7**, and through the PA#6 demo if it falls later. See the [assignment](https://classroom.google.com/c/ODg2MTU1OTQ4NDc0/a/OTAzMzMxODY3ODY1/details), [14 December amendment](https://classroom.google.com/c/ODg2MTU1OTQ4NDc0/p/ODI3MDA1ODY5ODAx) and [six criteria](docs/requirements/acceptance-matrix.md#pa5-published-rubric-and-release-acceptance).

## 1. Public Deployment and Version Endpoint

- **Public URL:** <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live> (HTTPS over Caddy with Let's Encrypt certificate valid through `2027-02-26`, HSTS enabled; hosted on `vm-leetkob-pa3`, `Standard_B2als_v2` 2 vCPU / 4 GiB RAM, Ubuntu 24.04 with Landlock enabled, Southeast Asia).
- **Version endpoint:** <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/version> (implementation: [`apps/web/app/version/route.ts`](apps/web/app/version/route.ts)). Returns `{"commit":"<40-hex-sha>"}` with `Cache-Control: no-store` from the build-time `LEETKOB_COMMIT` argument (or `{"commit":null}` on unversioned local builds).
- **Release check.** Compare `git rev-parse 'pa5^{commit}'` with the full `commit` from [`/version`](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/version). On 21 December the two matched at `7786b4dc0fe3719bfe101d5fc580969223755315`. The [verification report](docs/evidence/pa5-acceptance/2026-12-21.md) covers all 85 marking accounts and the recorded trace. The archive keeps the tagged application code with updated documentation. Later changes on `main` in `6afbd45` and `dce5534` are outside this release.
- **Marking accounts:** Provisioned in Azure PostgreSQL with `cmd/provision-pa5` ([`deploy/PA5-ACCOUNTS.md`](deploy/PA5-ACCOUNTS.md)) for the walkthrough class (TA, Student 1, Student 2), the separate load class (TA + 80 students), and the dedicated classless read-only telemetry observer (`24cf4bd5-aab4-4a3e-af1e-97038f1b0105`). Credentials are delivered exclusively in the private `ACCESS.md` inside the hand-in zip (`ACCESS.md` is listed in `.gitignore` and never committed).

### How the deployment is made

Releases use immutable checkouts and image tags under `/opt/leetkob-releases/<full-sha>` on `vm-leetkob-pa3` via Azure VM Run Command (see [`deploy/AZURE.md`](deploy/AZURE.md), [`deploy/NIM.md`](deploy/NIM.md), and [`deploy/PA5-ACCOUNTS.md`](deploy/PA5-ACCOUNTS.md)):

```bash
set -euo pipefail
BASE=/opt/leetkob-releases
REPO=https://github.com/JakeConal/leetkob.git
SHA=$(git ls-remote --exit-code "$REPO" 'refs/tags/pa5^{}' | cut -f1)
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]]
SHORT=${SHA:0:7}
REL_DIR="$BASE/$SHA"
REL_YML="$BASE/release-$SHORT.yml"
test ! -e "$REL_DIR"
test ! -e "$REL_YML"
git clone --depth 1 --branch pa5 --single-branch "$REPO" "$REL_DIR"
cd "$REL_DIR"
test "$(git rev-parse HEAD)" = "$SHA"
test "$(git rev-parse 'pa5^{commit}')" = "$SHA"

# Existing PA5 host with the qualified sandbox and analyzer images.
# Reuse only if their build inputs and the database schema are unchanged.
PREV=b8d19eac89801e1ebb3f6ee67aeda95bad46f115
for part in apps/backend/db apps/backend/checker apps/backend/sandbox/cpp17 scripts/local-analyzer.Dockerfile deploy/docker-compose.yml deploy/docker-compose.model.yml; do
  diff -qr "$BASE/$PREV/$part" "$part" >/dev/null
done
sed "s/:b8d19ea$/:$SHORT/" "$BASE/release-b8d19ea.yml" > "$REL_YML"
DC=(docker compose -p leetkob --env-file /etc/leetkob/deploy.env -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml -f "$REL_YML" -f "$BASE/model-deepseek.yml")
"${DC[@]}" config --quiet
LABEL="org.opencontainers.image.revision=$SHA"
docker build --label "$LABEL" -f deploy/Dockerfile.backend -t "leetkob-pa5-api:$SHORT" .
docker build --label "$LABEL" -f deploy/Dockerfile.worker -t "leetkob-pa5-worker:$SHORT" .
docker build --label "$LABEL" -f deploy/Dockerfile.web --build-arg PA3_API_ORIGIN=http://api:8080 \
  --build-arg "LEETKOB_COMMIT=$SHA" -t "leetkob-pa5-web:$SHORT" .

# Verify the backup and wait for an idle queue before switching versions.
umask 077
BACKUP="/etc/leetkob/backups/pre-$SHORT-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
docker exec leetkob-postgres-1 sh -ec 'pg_dump --clean --if-exists -U "${POSTGRES_USER:-leetkob}" -d "${POSTGRES_DB:-leetkob}"' | gzip -6 > "$BACKUP"
gzip -t "$BACKUP"
ACTIVE=$(docker exec -i leetkob-postgres-1 sh -ec 'psql -XAt -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-leetkob}" -d "${POSTGRES_DB:-leetkob}"' <<'SQL'
SELECT count(*) FROM jobs WHERE state IN ('pending','leased');
SQL
)
test "$ACTIVE" = 0
"${DC[@]}" up -d --no-build --pull never --no-deps --wait --wait-timeout 150 api worker web
curl -fsS http://127.0.0.1:8080/healthz
test "$(curl -fsS https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/version | jq -r .commit)" = "$SHA"
```

Always pass `deploy/docker-compose.yml`, `deploy/docker-compose.model.yml`, the release file and `/opt/leetkob-releases/model-deepseek.yml` on every `up` or recreate. Without the last file the worker falls back to the NVIDIA NIM settings in `docker-compose.model.yml`. Since 21 December 2026 the overlay holds the production model settings, outside Git:

```yaml
services:
  worker:
    environment:
      MODEL_URL: https://api.deepseek.com/chat/completions
      MODEL_NAME: deepseek-flash
      MODEL_TIMEOUT_SECONDS: "30"
      MODEL_MAX_INPUT_TOKENS: "24000"
      MODEL_INPUT_MICRO_USD_PER_TOKEN: "1"
      MODEL_OUTPUT_MICRO_USD_PER_TOKEN: "1"
```

The remaining limits come from `docker-compose.model.yml`: USD 0.25 per lab, 160 calls per lab and 1,000 calls per UTC day. Install a provider key with `python3 deploy/configure-nim.py --provider deepseek` (or `--provider nvidia`) from a trusted terminal. The script encrypts the key for the VM, so Azure Run Command receives only ciphertext. For one-off `cmd/provision-pa5` batch Argon2id hashing of 85 accounts on a swapless VM, run the one-off container with `--memory 512m` mounting `/etc/leetkob/pa5-private:/private-pa5` (mode `0700`, uid/gid `65534`).

### Where each environment's configuration lives

No live secret value is stored in Git, container images, or logs.

| Environment                                                             | Configuration location (by name)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Scope                                                                                            |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Local development & smoke                                               | `scripts/run-local.sh` (ephemeral local state dir, `MODEL_OFF=1`), templates [`deploy/.env.example`](deploy/.env.example) and [`.env.example`](.env.example)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Local PostgreSQL, API, web, sandbox worker, synthetic accounts                                   |
| CI (GitHub Actions)                                                     | [`.github/workflows/quality.yml`](.github/workflows/quality.yml), GitHub repository variables (`REAL_EVAL_*`), and GitHub Actions secrets (model API key, Sonar token)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Lint, format, typecheck, Go/web/load tests, build, security, trusted eval                        |
| Production Azure VM (`vm-leetkob-pa3`, `jenkins_group`, Southeast Asia) | `/etc/leetkob/deploy.env` (`0600`, outside checkout: DB credentials, `WORKER_DATABASE_URL`, `WEB_ORIGIN`, `PUBLIC_HOST`, `DOCKER_GID`, `PA5_OBSERVER_IDS`, `LEETKOB_COMMIT`, `WORKER_JUDGE_CONCURRENCY`, `WORKER_JUDGE_LEASE_SECONDS`, `WORKER_CHECK_LEASE_SECONDS`); `/etc/leetkob/model-token` (`0400`, uid/gid `65534`, DeepSeek key since 21 December, mounted into `worker` only via [`deploy/docker-compose.model.yml`](deploy/docker-compose.model.yml)); `/etc/leetkob/model-token.nim.bak` (`0400`, previous NVIDIA NIM key); `/opt/leetkob-releases/model-deepseek.yml` (model provider overlay); `/etc/leetkob/pa5-private/.env.pa5-access.json` (`0600`, operator-only); `/etc/leetkob/backups/` (`0700`); `/opt/leetkob-releases/release-*.yml`; Docker volumes `pgdata`, `caddy_data`, `caddy_config`, `model_audit` | Public HTTPS service (`caddy` on TCP 80/443; `postgres`, `api`, `web` bound to `127.0.0.1` only) |

### Backup, recovery, and rollback

- **Database backup & isolated restore verification:** Verified on `2026-12-13T10:27:38Z` prior to PA#5 cutover: `pg_dump --clean --if-exists | gzip -9` wrote `/etc/leetkob/backups/pre-pa5-20261213T102738Z.sql.gz` (`41 KiB`, mode `0600`) and restored cleanly (`psql -v ON_ERROR_STOP=1`) into an isolated disposable `postgres` container (`26` public tables, `5` pre-PA5 users, `2` classes, `13` labs, `26` submissions) without touching live `pgdata`.
- **Rollback.** The Azure revision before the tagged release was [`b8d19ea`](https://github.com/JakeConal/leetkob/commit/b8d19eac89801e1ebb3f6ee67aeda95bad46f115). If the service fails during cutover, restore the previous application images and recheck health. The grading endpoint must serve the tagged SHA during the marking window.
  ```bash
  cd /opt/leetkob-releases/b8d19eac89801e1ebb3f6ee67aeda95bad46f115
  docker compose --env-file /etc/leetkob/deploy.env \
    -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml \
    -f /opt/leetkob-releases/release-b8d19ea.yml \
    -f /opt/leetkob-releases/model-deepseek.yml \
    up -d --no-build --pull never --no-deps --wait api worker web
  ```
  Keep `pgdata` and Caddy volumes intact; never run `down -v` or reverse schema migrations automatically (migrations `001`–`006` are additive and non-destructive). See [`deploy/AZURE.md`](deploy/AZURE.md).
- **Model provider rollback.** To return to NVIDIA NIM, restore the previous key and recreate the worker without the DeepSeek overlay. Application images and `/version` do not change.
  ```bash
  cp -p /etc/leetkob/model-token.nim.bak /etc/leetkob/model-token
  cd /opt/leetkob-releases/7786b4dc0fe3719bfe101d5fc580969223755315
  docker compose -p leetkob --env-file /etc/leetkob/deploy.env \
    -f deploy/docker-compose.yml -f deploy/docker-compose.model.yml \
    -f /opt/leetkob-releases/release-7786b4d.yml \
    up -d --no-build --pull never --no-deps --wait worker
  ```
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
- **Model spend against the cap:** Until 21 December, NVIDIA NIM served `minimaxai/minimax-m3.1-flash` at a zero developer-tier price, so the ledger recorded USD 0.00 and only the call limits could bind. DeepSeek `deepseek-flash` is priced at 1 micro-USD per input or output token, above its list price, because the setting accepts whole micro-USD only. Run 6 charged USD 0.069132 of the USD 0.25 lab cap for 80 calls. Provider errors and timeouts surface as model errors and `unsure` findings on the same dashboard.
- **Service Level Objective (SLO):** **At least 95% of durably accepted submissions reach a stored final judge result (`AC`, `WA`, `TLE`, `CE`, `RE`, or `MLE`) within 60 seconds of receipt**, evaluated once per minute by the API over the 15-minute receipt window ending 60 seconds before evaluation (`[now - 16m, now - 1m)`).
- **SLO alert and real firing evidence on Azure:** Durable alert state in PostgreSQL (`operations_slo_alerts`) transitions to `firing` below 95% and `resolved` when a subsequent non-empty window meets ≥95%, emitting matching `slo alert changed` log entries ([logs for alerts 1 and 3](docs/evidence/pa5-azure/slo-alert-logs.jsonl)).
  - **Alert ID 1 (controlled worker-pause rehearsal, 0 model calls):** Fired `2026-12-13T10:42:00Z` (`good=0, total=1`, log line 1 at `10:42:12Z`) after pausing `leetkob-worker-1` for submission `b065b5e9-d1dc-48d3-9daf-96722b2952db`; resolved `2026-12-13T10:44:00Z` (`good=20, total=21`, `95.24%`, log line 2 at `10:44:12Z`).
  - **Alert ID 3 (organic 80-submission load-test breach):** Fired `2026-12-13T10:53:00Z` (`good=35, total=103`, `33.98%`, log line 3 at `10:53:12Z`) during Run 1's 80-submission queue saturation; resolved `2026-12-13T11:29:00Z` (`good=1, total=1`, `100%`, log line 4 at `11:29:12Z`) once the burst rolled out of the 15-minute window.
  - **Alert ID 33 (Run 3)** fired at the `2026-12-13T14:09:00Z` evaluation. Only `12/80` results (15%) were stored within 60 seconds against the 95% target. The [API log and observer snapshot](docs/evidence/pa5-azure/ba11d28-load-telemetry.json) agree. The alert was still firing at the last observation (`14:14:25Z`).
  - **Alert ID 63 (Run 5)** fired at the `2026-12-21T15:45:00Z` evaluation with 16/80 (20%) results within 60 seconds. It was still firing during Run 6, at 14/80 (17.5%) at the `16:23:00Z` evaluation ([screenshot](docs/evidence/pa5-azure/run6-dashboard-1623.png)).
  - **Run 4** recorded 14/80 (17.5%) at the `2026-12-13T14:53:00Z` evaluation. The [observer snapshot](docs/evidence/pa5-azure/b8d19ea-load-telemetry.json) showed alert #33 still open. Its original 12/80 firing sample belongs to Run 3. No new alert transition occurred during Run 4.

## 4. Load Test: 80 Submissions at Once

- **Container & instructions:** [`load/Dockerfile`](load/Dockerfile) · [`load/README.md`](load/README.md)
- [Comparison of all six runs](load/RESULT.md) · [Run 6 load output](docs/evidence/pa5-azure/7786b4d-run6-load-result.json) · [Run 6 dashboard screenshot](docs/evidence/pa5-azure/run6-dashboard-1623.png) · [Run 4 load output, observer, SQL and VM metrics](docs/evidence/pa5-azure/b8d19ea-load-telemetry.json)

Exact commands from the repository root (self-contained image, no bind mounts, network-only access to the public HTTPS deployment; sandbox controls stay enabled):

```sh
docker build -t leetkob-load ./load
docker run --rm -e BASE_URL -e LOAD_CREDENTIALS leetkob-load
```

Set `BASE_URL=https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com` and `LOAD_CREDENTIALS` to the JSON object supplied in private `ACCESS.md` (`classId`, `ta`, `observer`, and 80 distinct `students`).

**[Run 6 on `pa5`](load/RESULT.md#run-6-on-azure)** ran on 21 December 2026 from 16:19:56 to 16:25:49 UTC, from a computer outside Azure. 80 submissions left in 17 ms. All 80 were accepted on their first attempt and earned AC. There were no duplicates or HTTP 5xx responses. Both queues drained, the checker 3 s after the judge. Total elapsed time was 353.051 s, with p50 of 173.097 s and p95 of 330.798 s. All 80 DeepSeek calls succeeded, with 64,000 input and 5,132 output tokens, and the ledger charged USD 0.069132 against the USD 0.25 cap. The judge queue saturated first, as in earlier runs.

**[Run 5 on `pa5`](load/RESULT.md#run-5-on-azure)**, 40 minutes earlier, judged 80/80 but failed its 14.5-minute cutoff with 71 checker jobs waiting. Every NVIDIA NIM call ran to the 90-second timeout. The provider switch to DeepSeek was the change made because of it.

**[Run 4 on `b8d19ea`](load/RESULT.md#run-4-on-azure)** ran on 13 December 2026 from 14:45 to 14:52 UTC. The Docker container on the application VM sent 80 submissions over public HTTPS in 22 ms. All 80 were accepted on their first attempt and earned AC. Both queues drained. There were no duplicates or HTTP 5xx responses. Total elapsed time was 442.914 s. The client observed p50 of 159.693 s and p95 of 307.929 s.

The [worker optimization](https://github.com/JakeConal/leetkob/commit/b8d19eac89801e1ebb3f6ee67aeda95bad46f115) reduced judge drain time by 37.149 s versus Run 3. Total elapsed time increased by 54.069 s as the checker finished later. PostgreSQL and the observer confirmed 80 complete traces. NVIDIA NIM returned 30 successes and 50 HTTP 429 responses. All affected C2 checks required review. The application ledger charged `$0.00` against the `$0.25` cap at the configured developer-tier rate.

## 5. Incident Post-Mortem

- **Report:** [`docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md`](docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md)
- **Incident:** Real December 1, 2026 PA#4 trusted-evaluation CI outage triggered by NVIDIA NIM HTTP `429` throttling (79 and 90 `429` responses across two failed attempts, 57m 38s gate outage, zero student marks affected), covering all seven rubric sections, GitHub Actions/Git timeline links, fix PR #70 (`3687963`), and completed/tracked follow-ups.

## 6. Walkthrough Recording, AI Log, and Self-Assessment

[Watch the continuous walkthrough on YouTube (5:14)](https://youtu.be/JFJ8ssHpuXg). Recorded on the public deployment on 18 December 2026, after tagging `pa5` on 13 December. The opening version check shows `7786b4dc0fe3719bfe101d5fc580969223755315`.

| Step | Start                                        | What to check                                                                                                                                             |
| ---- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | [00:13](https://youtu.be/JFJ8ssHpuXg?t=13s)  | The TA creates a lab with tests, a hard rule and a model-assisted constraint.                                                                             |
| 2    | [00:52](https://youtu.be/JFJ8ssHpuXg?t=52s)  | Both submissions update without reloading. The [early appeal](https://youtu.be/JFJ8ssHpuXg?t=93s) returns HTTP 404.                                       |
| 3    | [01:50](https://youtu.be/JFJ8ssHpuXg?t=110s) | The TA reviews both submissions, deliberately simulates a grading error on C2 and publishes after the deadline.                                           |
| 4    | [02:41](https://youtu.be/JFJ8ssHpuXg?t=161s) | Student 1 sees 10/10. Student 2 sees 3/10 and both deductions.                                                                                            |
| 5    | [02:59](https://youtu.be/JFJ8ssHpuXg?t=179s) | The TA rejects the C1 appeal with a reason. Accepting the [separate C2 appeal](https://youtu.be/JFJ8ssHpuXg?t=205s) raises the mark to 7/10 in version 2. |
| 6    | [04:05](https://youtu.be/JFJ8ssHpuXg?t=245s) | Student 1 attempts to appeal Student 2's deduction and receives HTTP 404.                                                                                 |

At [04:24](https://youtu.be/JFJ8ssHpuXg?t=264s), the read-only observer looks up Student 2's submission (`62d3564f-6aed-43e7-b360-b0de3ccc923e`) to inspect its trace, logs and service metrics. [SLO and alert history](https://youtu.be/JFJ8ssHpuXg?t=293s) start at 04:53.

- **AI log:** [`AI-LOG.md`](AI-LOG.md) _(includes local implementation/review and live Azure deployment, SLO alerts, load test, caught assistant mistakes, and measured per-lab production model cost)._
- [PA5 self-assessment and evidence by criterion](SELF_ASSESSMENT_REPORT.md)
