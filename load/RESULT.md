# PA#5 Load Test Results

Both public runs executed the self-contained [`load/Dockerfile`](Dockerfile) image with no bind mounts and only `BASE_URL` and `LOAD_CREDENTIALS` supplied at runtime against the live Azure deployment (`Standard_B2als_v2`: 2 vCPU, 4 GiB RAM, 0 B swap, Ubuntu 24.04 with Landlock enabled). Full container sandbox isolation (`WORKER_ISOLATED_ANALYZER=1`, no network, CPU/memory/PID/output/non-root controls) and live NVIDIA NIM (`minimaxai/minimax-m3.1-flash`, USD 0.25 per-lab cap, 160 calls/lab, 1,000 calls/UTC day) remained enabled throughout both runs.

## Environment and Summary Comparison

- **Public URL:** <https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com>
- **Baseline run (Run 1):** `2026-12-13T10:51:28Z` to `2026-12-13T10:57:59Z` (`17:51:28–17:57:59 UTC+7`) on commit [`c7102d7f6f5a0cacabff676021ea319e5812fff3`](https://github.com/JakeConal/leetkob/commit/c7102d7f6f5a0cacabff676021ea319e5812fff3) (`WORKER_JUDGE_CONCURRENCY=1`, lab `0f910092-5e40-4e5b-a9d7-ef8a5066bd2a`).
- **Optimization commit:** [`b0f3b64374ccb3f895c700f250d3554c54dcbae3`](https://github.com/JakeConal/leetkob/commit/b0f3b64374ccb3f895c700f250d3554c54dcbae3) (`perf(worker): add configurable concurrent judge pollers`).
- **Verified run (Run 2):** `2026-12-13T11:10:52Z` to `2026-12-13T11:16:57Z` (`18:10:52–18:16:57 UTC+7`) on commit [`b0f3b64374ccb3f895c700f250d3554c54dcbae3`](https://github.com/JakeConal/leetkob/commit/b0f3b64374ccb3f895c700f250d3554c54dcbae3) (`WORKER_JUDGE_CONCURRENCY=2`, lab `0f90aca0-5f78-415b-9abb-982391d3a3f9`).

| Metric                                         | Run 1 (`c7102d7`, 1 judge poller) | Run 2 (`b0f3b64`, 2 judge pollers) |                       Delta |
| ---------------------------------------------- | --------------------------------: | ---------------------------------: | --------------------------: |
| Overall result                                 |               `passed` (exit `0`) |                `passed` (exit `0`) |         Both pass (<15 min) |
| Initial 80-student send spread                 |                           `22 ms` |                            `23 ms` |           Within 10 s limit |
| Server receipt spread                          |                        `1,236 ms` |                         `1,892 ms` |                           — |
| Accepted / final judge results                 |               `80 / 80` (`80 AC`) |                `80 / 80` (`80 AC`) |                    `0` lost |
| Duplicates / HTTP 5xx / failed                 |                   `0` / `0` / `0` |                    `0` / `0` / `0` |                       Clean |
| Total elapsed (`load_result`)                  |                `391.4 s` (6m 31s) |             **`364.9 s` (6m 05s)** |       **`-26.5 s` (-6.8%)** |
| Judge latency `p50` (send → verdict)           |                         `185.2 s` |                          `184.4 s` |                    `-0.8 s` |
| Judge latency `p95` (send → verdict)           |                         `356.9 s` |                      **`342.1 s`** |       **`-14.7 s` (-4.1%)** |
| Judge queue drain (from 1st receipt)           |                         `371.6 s` |                      **`356.8 s`** |                   `-14.8 s` |
| Check queue drain (from 1st receipt)           |                         `386.2 s` |                      **`359.6 s`** |                   `-26.6 s` |
| `judge.sandbox` avg / max (`telemetry_spans`)  |           `4,625 ms` / `5,322 ms` |           `8,834 ms` / `13,235 ms` |    `1.91×` (CPU contention) |
| `check.analyzer` avg / max (`telemetry_spans`) |           `2,071 ms` / `3,357 ms` |            `3,007 ms` / `5,491 ms` |    `1.45×` (CPU contention) |
| Submissions reaching model / calls             |                       `80` / `80` |                        `80` / `80` |           `100%` dispatched |
| Model `ok` / `HTTP 429` errors / timeouts      |                 `35` / `45` / `0` |                  `28` / `52` / `0` |         Provider rate limit |
| Model tokens (`ok` calls)                      |                Measured via spans |          `26,180` in / `1,104` out |                           — |
| Settled spend / cap (`USD`)                    |                 `$0.00` / `$0.25` |                  `$0.00` / `$0.25` |             `0` cap-blocked |
| Findings `C1` (`std::sort` hard rule)          |                         `80 pass` |                          `80 pass` |                `0` wrongful |
| Findings `C2` (merge sort model)               |            `35 pass`, `45 unsure` |             `28 pass`, `52 unsure` | Fail-safe `unsure` on `429` |

### Peak Container Resources (`docker stats`, 5-second sampling)

| Container                              | Run 1 Peak CPU / Mem             | Run 2 Peak CPU / Mem             |
| -------------------------------------- | -------------------------------- | -------------------------------- |
| `leetkob-api-1` (limit `256 MiB`)      | `149.2%` / `146.0 MiB` (`57.0%`) | `140.1%` / `151.6 MiB` (`59.2%`) |
| `leetkob-worker-1` (limit `512 MiB`)   | `30.3%` / `39.4 MiB` (`7.7%`)    | `35.6%` / `67.5 MiB` (`13.2%`)   |
| `leetkob-web-1` (limit `768 MiB`)      | `16.2%` / `126.6 MiB` (`16.5%`)  | `18.2%` / `137.5 MiB` (`17.9%`)  |
| `leetkob-postgres-1` (limit `512 MiB`) | `13.1%` / `71.8 MiB` (`14.0%`)   | `12.5%` / `68.0 MiB` (`13.3%`)   |
| `leetkob-caddy-1` (limit `128 MiB`)    | `3.0%` / `35.8 MiB` (`27.9%`)    | `4.7%` / `38.6 MiB` (`30.1%`)    |

## Dashboard Screenshot Taken During Run 2

Captured at `2026-12-13T11:11:39 UTC` (47 seconds after Run 2 started) on `/live/operations`, signed in as the dedicated read-only observer and filtered to lab `0f90aca0-5f78-415b-9abb-982391d3a3f9`. The live view shows `72` active judge jobs (`oldest 42.7 s`), `2` active checker jobs (`oldest 8.5 s`), `p50/p95` judge latency (`8,564 ms` / `9,450.25 ms` across the first 8 completed runs), `6` model calls (`2` errors), `$0.00` settled against the `$0.25` lab cap, and both real SLO alerts in history (`Alert ID 1` resolved and `Alert ID 3` firing from Run 1's breach).

![Live /live/operations dashboard during Run 2](../docs/evidence/pa5-azure/load-dashboard.png)

## What Saturated First and What Changed

1. **Primary saturation — host CPU (2 vCPUs) inside ephemeral sandbox and analyzer containers (`judge.queue` backlog):**
   - In Run 1 (`c7102d7`, single sequential `judge` poller + separate `check` poller), all 80 submissions were durably accepted in `1.24 s` (`http.request` `202` max `1,465 ms`, 0 HTTP 5xx), so HTTP ingress and PostgreSQL did not saturate.
   - Instead, `judge.queue` immediately jumped to depth 80 and accounted for **97.5%** of end-to-end judge latency (`avg 182.1 s`, `max 366.0 s`, `p50 185.2 s`, `p95 356.9 s`), while `leetkob-worker-1` itself reported only `30.3%` CPU because compilation (`g++` in `leetkob-cpp17:pa3`) and AST parsing (`libclang` in `leetkob-local-analyzer:pa3`) run inside ephemeral child containers outside the worker's cgroup.
   - **Change made ([`b0f3b64`](https://github.com/JakeConal/leetkob/commit/b0f3b64374ccb3f895c700f250d3554c54dcbae3)):** Added configurable `WORKER_JUDGE_CONCURRENCY` (default `2`, range `1–8`) in `apps/backend/cmd/worker/main.go`, `deploy/docker-compose.yml`, and `deploy/.env.example`, assigning each concurrent judge poller a distinct lease owner ID (`<id>-j1`, `<id>-j2`) while keeping `check` single-stream (`<id>-check`).
   - **Measured effect in Run 2:** Total elapsed runtime fell by **26.5 s** (`391.4 s → 364.9 s`, 6m 05s vs the 15-minute ceiling), `p95` fell by **14.7 s** (`356.9 s → 342.1 s`), and `check` finished within `2.8 s` of `judge`. However, `judge.sandbox` average duration nearly doubled (`4.63 s → 8.83 s`, `1.91×`) and `check.analyzer` rose `1.45×` (`2.07 s → 3.01 s`). That proves **the 2 vCPUs on `Standard_B2als_v2` are already saturated by running `g++` and `libclang` concurrently**, and the `6.8%` net speedup comes from overlapping Docker container lifecycle I/O (`create`/`cp`/`rm`) across the two judge slots. Further judge latency reduction requires more vCPUs rather than raising concurrency above `2`.

2. **Secondary saturation — NVIDIA NIM developer-tier rate limit (`HTTP 429`):**
   - Per-minute `telemetry_spans` counts during Run 1 showed NVIDIA NIM (`minimaxai/minimax-m3.1-flash`) accepted an initial burst (~14 calls across minutes `10:51–10:52`) and then throttled sustained throughput to **~4–6 `200 OK` calls/minute**, returning fast `HTTP 429` responses (`avg 242–245 ms`) on `45/80` calls in Run 1 and `52/80` calls in Run 2.
   - Each `429` safely resolved constraint `C2` to **`unsure`** (for TA review) with **zero wrongful deductions**, zero open budget holds at cutoff, and `$0.00` spent against the `$0.25` per-lab cap.
   - We intentionally **rejected** adding aggressive worker-side `429` retries or heavy pacing in `cmd/worker`: retrying 80 semantic calls at ~5 sustained RPM would require `>16 minutes`, exceeding the 15-minute load-test cutoff and leaving the `check` queue undrained.
   - **Expected variance for grader reruns:** Because the 2-vCPU VM is CPU-bound during the 80-submission burst, a grader rerun should complete in roughly **6–7 minutes** (`p95 ~330–380 s`), well under the 15-minute cutoff; `unsure` share on `C2` will vary with NVIDIA NIM's developer-tier rate limit at run time, while `C1` hard-rule checks (`80/80 pass`) and judge verdicts (`80/80 AC`) remain unaffected.

## Load Script Output (`load_result`, Run 2 on `b0f3b64`)

Per-student ledger omitted below for brevity (`80` entries, every student accepted on attempt 1 with `HTTP 202`, `0` duplicates, `0` failed attempts). Percentiles use nearest-rank index `ceil(p * n)` over all 80 sorted samples from first client send to first observation of the final judge verdict (including 3-second polling interval).

```json
{
  "event": "load_result",
  "status": "passed",
  "startedAt": "2026-12-13T11:10:52.285Z",
  "finishedAt": "2026-12-13T11:16:57.173Z",
  "elapsedMs": 364888,
  "baseUrl": "https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com",
  "startCommit": "b0f3b64374ccb3f895c700f250d3554c54dcbae3",
  "endCommit": "b0f3b64374ccb3f895c700f250d3554c54dcbae3",
  "versionChanged": false,
  "labId": "0f90aca0-5f78-415b-9abb-982391d3a3f9",
  "expectedStudents": 80,
  "initialSent": 80,
  "initialSendSpreadMs": 23,
  "storageReceiptSpreadMs": 1892,
  "acknowledged": 80,
  "accepted": 80,
  "finalJudgeResults": 80,
  "judgeVerdicts": { "AC": 80 },
  "failed": 0,
  "failedByStatus": {},
  "unfinished": 0,
  "unresolvedAdmissions": 0,
  "auditedStudents": 80,
  "historiesReconciled": true,
  "duplicateSubmissions": 0,
  "confirmedDuplicateSubmissions": 0,
  "accountsWithDuplicates": 0,
  "labSubmissionsObserved": 80,
  "latencyMs": { "samples": 80, "p50": 184377, "p95": 342126 },
  "model": {
    "calls": 80,
    "submissions": 80,
    "errors": 52,
    "timeouts": 0,
    "capBlockedSubmissions": 0,
    "costMicros": 0,
    "reservedMicros": 0,
    "pendingReservations": 0,
    "unknownCostReservations": 52,
    "unknownCostMicros": 0,
    "chargedMicros": 0,
    "capMicros": 250000
  },
  "queue": {
    "judge": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T11:16:53.039054Z",
      "drainMsFromFirstReceipt": 356812
    },
    "check": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T11:16:55.827566Z",
      "drainMsFromFirstReceipt": 359600
    }
  },
  "metricsObservedAt": "2026-12-13T11:16:57.155481807Z",
  "metricsAfterSubmissions": true,
  "queueAndOpenModelReservationsDrained": true,
  "attemptsByStatus": { "202": 80 },
  "requestStatuses": {
    "version": { "200": 2 },
    "login": { "200": 82 },
    "membership": { "200": 82 },
    "createLab": { "201": 1 },
    "labMetrics": { "200": 118 },
    "submit": { "202": 80 },
    "judgeStatus": { "200": 117 },
    "studentHistory": { "200": 80 }
  },
  "http5xx": 0,
  "stoppedAt": "complete",
  "error": null
}
```

### Baseline Output (`load_result`, Run 1 on `c7102d7`)

```json
{
  "event": "load_result",
  "status": "passed",
  "startedAt": "2026-12-13T10:51:28.101Z",
  "finishedAt": "2026-12-13T10:57:59.474Z",
  "elapsedMs": 391373,
  "baseUrl": "https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com",
  "startCommit": "c7102d7f6f5a0cacabff676021ea319e5812fff3",
  "endCommit": "c7102d7f6f5a0cacabff676021ea319e5812fff3",
  "versionChanged": false,
  "labId": "0f910092-5e40-4e5b-a9d7-ef8a5066bd2a",
  "expectedStudents": 80,
  "initialSent": 80,
  "initialSendSpreadMs": 22,
  "storageReceiptSpreadMs": 1236,
  "acknowledged": 80,
  "accepted": 80,
  "finalJudgeResults": 80,
  "judgeVerdicts": { "AC": 80 },
  "failed": 0,
  "failedByStatus": {},
  "unfinished": 0,
  "unresolvedAdmissions": 0,
  "auditedStudents": 80,
  "historiesReconciled": true,
  "duplicateSubmissions": 0,
  "confirmedDuplicateSubmissions": 0,
  "accountsWithDuplicates": 0,
  "labSubmissionsObserved": 80,
  "latencyMs": { "samples": 80, "p50": 185162, "p95": 356853 },
  "model": {
    "calls": 80,
    "submissions": 80,
    "errors": 45,
    "timeouts": 0,
    "capBlockedSubmissions": 0,
    "costMicros": 0,
    "reservedMicros": 0,
    "pendingReservations": 0,
    "unknownCostReservations": 45,
    "unknownCostMicros": 0,
    "chargedMicros": 0,
    "capMicros": 250000
  },
  "queue": {
    "judge": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T10:57:43.413404Z",
      "drainMsFromFirstReceipt": 371617
    },
    "check": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T10:57:57.993574Z",
      "drainMsFromFirstReceipt": 386197
    }
  },
  "metricsObservedAt": "2026-12-13T10:57:59.463059038Z",
  "metricsAfterSubmissions": true,
  "queueAndOpenModelReservationsDrained": true,
  "attemptsByStatus": { "202": 80 },
  "http5xx": 0,
  "stoppedAt": "complete",
  "error": null
}
```

## Offline Container Verification

Five unit/fault-injection tests passed both on the host and inside the built `leetkob-load` container with `--network none` and no mounts:

```sh
node --test load/*.test.mjs
docker build -t leetkob-load ./load
docker run --rm --network none -i --entrypoint node leetkob-load --input-type=module < load/load.test.mjs
```

See [README.md](README.md) for exact command usage and field definitions.
