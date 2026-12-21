# PA#5 Load Test Results

All six public runs executed the self-contained [`load/Dockerfile`](Dockerfile) image with no bind mounts and only `BASE_URL` and `LOAD_CREDENTIALS` supplied at runtime against the live Azure deployment (`Standard_B2als_v2`: 2 vCPU, 4 GiB RAM, 0 B swap, Ubuntu 24.04 with Landlock enabled). Full container sandbox isolation (`WORKER_ISOLATED_ANALYZER=1`, no network, CPU/memory/PID/output/non-root controls) and the live model checker remained enabled in every run, with a USD 0.25 per-lab cap, 160 calls/lab and 1,000 calls/UTC day. Runs 1–5 used NVIDIA NIM (`minimaxai/minimax-m3.1-flash`). Run 6 used DeepSeek (`deepseek-flash`) after the provider switch described below.

## Run 6 on Azure

**Run 6 is the result for the tagged release.** It ran against `pa5` ([`7786b4d`](https://github.com/JakeConal/leetkob/commit/7786b4dc0fe3719bfe101d5fc580969223755315)) on 21 December 2026 from `16:19:56.653Z` to `16:25:49.704Z` (23:19–23:25 UTC+7). Both version checks returned the tagged commit. The container ran on a team member's computer, outside Azure, against [the public HTTPS origin](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com). The lab ID was `116b2286-d0c8-4b26-a30b-4e9759df1e02`.

**80 students submitted once each in 17 ms. All 80 received HTTP 202 on their first attempt and finished with AC. The script reported `passed` after 5 min 53.051 s.** There were no duplicates, failed admissions, unfinished jobs or HTTP 5xx responses. Both queues and all model reservations drained.

| Metric                                      | Run 5 (`7786b4d`, NIM) | Run 6 (`7786b4d`, DeepSeek) |
| ------------------------------------------- | ---------------------: | --------------------------: |
| Status                                      |     `failed` (cut off) |                    `passed` |
| Initial dispatch / server receipt spread    |       20 ms / 1,532 ms |            17 ms / 1,721 ms |
| Accepted / final AC / duplicate / HTTP 5xx  |        80 / 80 / 0 / 0 |             80 / 80 / 0 / 0 |
| Send to observed verdict, p50 / p95         |  145.188 s / 275.944 s |       173.097 s / 330.798 s |
| Judge drained from first receipt            |              288.369 s |                   343.586 s |
| Checker drained from first receipt          |  not drained (71 left) |                   346.774 s |
| Model calls / errors / timeouts             |              9 / 9 / 9 |                  80 / 0 / 0 |
| Model cost charged against the USD 0.25 cap |               USD 0.00 |                USD 0.069132 |

- **What saturated first.** The judge queue again. The [screenshot at 16:23](../docs/evidence/pa5-azure/run6-dashboard-1623.png) shows 30 judge jobs waiting, the oldest for 215.58 s, while the checker held 3 jobs, the oldest at 12 s. Judge p95 per run was 9,459 ms. The judge, not the model, sets the p95. Run 6's p95 is 7% above Run 4's 307.929 s.
- **Model calls.** Worker logs for the lab show 80 successful `deepseek-flash` calls, 64,000 input and 5,132 output tokens, and a slowest call of 1,788 ms. The dashboard p95 at 16:23 was 1,052.4 ms. No finding was `unsure`.
- **Cost.** The ledger charged 69,132 micro-USD, which is USD 0.069132 or 28% of the cap. The worker prices every token at 1 micro-USD because the price setting accepts whole micro-USD only. That is above DeepSeek's list price, so the provider bill is lower than the ledger.
- **SLO.** Only 14/80 judge results arrived within 60 seconds. The dashboard showed the alert still firing at the 16:23 evaluation (17.5%). The 60-second objective is still missed under an 80-submission burst on this two-vCPU VM.

![Operations dashboard during Run 6, 16:23 UTC](../docs/evidence/pa5-azure/run6-dashboard-1623.png)

[Run 6 load result](../docs/evidence/pa5-azure/7786b4d-run6-load-result.json) · [Dashboard at 16:20](../docs/evidence/pa5-azure/run6-dashboard-1620.png)

## Run 5 on Azure

Run 5 ran against `pa5` on 21 December 2026 from `15:43:35.678Z` to `15:58:05.794Z`, from the same computer outside Azure, on lab `fcc2f3e3-41b9-4947-a77d-3c6e35e8336d`. **The judge side passed: 80/80 accepted, 80 AC, no duplicates and no HTTP 5xx. The script reported `failed` because the checker queue still held 71 jobs at its 14.5-minute cutoff.**

- **Model timeouts.** NVIDIA NIM stopped answering. All 9 calls that started ran to the 90-second `MODEL_TIMEOUT_SECONDS` limit and became `unsure`. In Runs 1–4 the same provider had refused excess calls with fast HTTP 429 responses, about 245 ms on average in Runs 1–2. The checker processes one job at a time, so each timeout held the queue for 90 s. At that rate 80 jobs would need about two hours. The [15:46 screenshot](../docs/evidence/pa5-azure/run5-dashboard-1546.png) shows the first timeout, and the [15:56 screenshot](../docs/evidence/pa5-azure/run5-dashboard-1556.png) shows 8 calls, 8 timeouts and 72 checker jobs waiting, the oldest for 710.99 s.
- **Alert.** SLO alert #63 fired at the `15:45:00Z` evaluation with 16/80 judge results within 60 seconds.
- **Change made because of it.** At about 16:16 UTC the team installed a DeepSeek key and restarted the worker with a configuration overlay (`MODEL_URL=https://api.deepseek.com/chat/completions`, `MODEL_NAME=deepseek-flash`, `MODEL_TIMEOUT_SECONDS=30`). The application code and `/version` stayed at `7786b4d`. The 71 waiting checker jobs then drained by 16:18:05 UTC ([screenshot](../docs/evidence/pa5-azure/deepseek-switch-1618.png)). The overlay and rollback are in [PA5.md](../PA5.md#how-the-deployment-is-made).
- **Packaging fault found first.** The first Run 5 attempt never sent a request. The hand-in archive stored every file at mode `0600`, so the image copied `run.mjs` as root-only and the `node` user could not read it (`EACCES: permission denied, open '/load/run.mjs'`). The archive was rebuilt with mode `0644` files and `0755` directories, and its image was rebuilt and checked before Run 5.

[Run 5 load result](../docs/evidence/pa5-azure/7786b4d-run5-load-result.json)

## Run 4 on Azure

**80 students submitted once each in 22 ms. All 80 received HTTP 202 on their first attempt and finished with AC.** The container exited with code 0 after 7 min 22.914 s. There were no duplicate submissions, failed admissions, unfinished jobs or HTTP 5xx responses. The 15-minute load test passed. Only 14 verdicts met our separate 60-second objective.

The generator ran on the Azure application VM against [the public HTTPS origin](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com) from `2026-12-13T14:45:13.601Z` to `14:52:36.515Z` (21:45–21:52 UTC+7). The lab ID was `701ab9a0-578f-40b5-8bad-aadd7cabedf7`. Both version checks returned [`b8d19eac89801e1ebb3f6ee67aeda95bad46f115`](https://github.com/JakeConal/leetkob/commit/b8d19eac89801e1ebb3f6ee67aeda95bad46f115). This measurement predates the release tag.

| Metric                                     |     Run 3 (`ba11d28`) |     Run 4 (`b8d19ea`) |
| ------------------------------------------ | --------------------: | --------------------: |
| Initial dispatch / server receipt spread   |      22 ms / 2,105 ms |      22 ms / 1,792 ms |
| Accepted / final AC / duplicate / HTTP 5xx |       80 / 80 / 0 / 0 |       80 / 80 / 0 / 0 |
| Stored within 60 seconds (goal 76/80)      |           12/80 (15%) |         14/80 (17.5%) |
| Receipt to stored verdict, p95             |             335.255 s |             303.101 s |
| Send to observed verdict, p50 / p95        | 184.819 s / 338.765 s | 159.693 s / 307.929 s |
| Mean judge queue / sandbox time            |   173.783 s / 8.767 s |   153.689 s / 7.883 s |
| Judge drained from first receipt           |             355.007 s |             317.858 s |
| Checker drained from first receipt         |             384.008 s |             437.311 s |
| Whole run                                  |             388.845 s |             442.914 s |
| Model success / HTTP 429                   |               34 / 46 |               30 / 50 |
| Complete traces                            |                 80/80 |                 80/80 |

### What limited throughput

The judge queue was the first visible bottleneck. The [observer snapshot at 14:45:45 UTC](../docs/evidence/pa5-azure/b8d19ea-load-telemetry.json) showed 74 judge jobs, the oldest waiting 27.49 s, alongside five checker jobs. The 80 judge jobs each succeeded on attempt one. Waiting for a judge took 153.689 s on average and reached 309.554 s. The dashboard sandbox p95 was 9.491 s. The client percentiles include queueing and three-second polling. The stored p95 uses PostgreSQL `percentile_disc(0.95)` over receipt-to-completion intervals.

After Run 3, [the worker change](https://github.com/JakeConal/leetkob/commit/b8d19eac89801e1ebb3f6ee67aeda95bad46f115) reused local Docker connections for inspection and cleanup, streamed files into each fresh container, timed each sandbox phase and gave priority to judges waiting 30 to under 60 seconds in bursts of at least eight. Retries and expired checker leases remain eligible. [Local comparisons](../docs/evidence/pa5-local/phase1.md) informed the threshold. No VM resize or sandbox relaxation was used.

The judge drained **37.149 s earlier**, but the whole run took **54.069 s longer**. The checker finished 119.453 s after the judge, up from 29.001 s. Mean checker queue time increased from 6.443 s to 110.228 s. All 80 checker jobs finished on their first attempt. Both queues and all open reservations drained. The timing data cannot isolate scheduling effects from provider variability.

Azure Monitor recorded 100% OS disk IOPS consumption for three consecutive one-minute samples (14:49–14:51 UTC), a peak queue depth of 14.77 and a peak one-minute CPU average of 39.62%. At least 899.41 CPU credits remained. The disk limit was reached during the burst. These VM-wide measurements cannot attribute the I/O to a single service.

### Traces, alerts and model spend

- The [Run 4 evidence](../docs/evidence/pa5-azure/b8d19ea-load-telemetry.json) contains the load output, observer snapshots, database aggregates and Azure Monitor samples. The observer found 80 complete traces, 800 structured log entries and 720 valid parent links. Neither service reported telemetry persistence failures. The [dashboard screenshot](../docs/evidence/pa5-azure/load-dashboard.png) was captured during Run 2. Run 4 has JSON snapshots only.
- At 14:53 UTC, both the observer and database counted 14/80 stored verdicts within 60 s. Alert #33 was still open. Its original 12/80 sample belongs to Run 3. The current evaluation was 17.5%, below the 95% target.
- All 80 C1 checks passed. NVIDIA NIM received one C2 call per submission. The 30 successful calls reported 28,050 input and 3,152 output tokens. All 50 HTTP 429 responses produced `unsure` with cause `provider-failure` and mandatory review. One additional C2 pass was flagged for review. Overall, 50 of 160 findings were unsure (31.25%).
- No call timed out or was blocked by the cap. The application charged `$0.00` against the `$0.25` lab cap under the configured developer-tier rate. The 50 rate-limited responses supplied no usage data. The ledger retained 50 unknown-cost records at zero reserved micro-USD.

<details>
<summary>Run 4 load_result on b8d19ea (student ledger omitted)</summary>

```json
{
  "event": "load_result",
  "status": "passed",
  "startedAt": "2026-12-13T14:45:13.601Z",
  "finishedAt": "2026-12-13T14:52:36.515Z",
  "elapsedMs": 442914,
  "baseUrl": "https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com",
  "startCommit": "b8d19eac89801e1ebb3f6ee67aeda95bad46f115",
  "endCommit": "b8d19eac89801e1ebb3f6ee67aeda95bad46f115",
  "versionChanged": false,
  "labId": "701ab9a0-578f-40b5-8bad-aadd7cabedf7",
  "expectedStudents": 80,
  "initialSent": 80,
  "initialSendSpreadMs": 22,
  "storageReceiptSpreadMs": 1792,
  "acknowledged": 80,
  "accepted": 80,
  "finalJudgeResults": 80,
  "judgeVerdicts": {
    "AC": 80
  },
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
  "latencyMs": {
    "samples": 80,
    "p50": 159693,
    "p95": 307929
  },
  "model": {
    "calls": 80,
    "submissions": 80,
    "errors": 50,
    "timeouts": 0,
    "capBlockedSubmissions": 0,
    "costMicros": 0,
    "reservedMicros": 0,
    "pendingReservations": 0,
    "unknownCostReservations": 50,
    "unknownCostMicros": 0,
    "chargedMicros": 0,
    "capMicros": 250000
  },
  "queue": {
    "judge": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T14:50:35.335838Z",
      "drainMsFromFirstReceipt": 317858
    },
    "check": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T14:52:34.788144Z",
      "drainMsFromFirstReceipt": 437311
    }
  },
  "metricsObservedAt": "2026-12-13T14:52:36.502703935Z",
  "metricsAfterSubmissions": true,
  "queueAndOpenModelReservationsDrained": true,
  "attemptsByStatus": {
    "202": 80
  },
  "requestStatuses": {
    "version": {
      "200": 2
    },
    "login": {
      "200": 82
    },
    "membership": {
      "200": 82
    },
    "createLab": {
      "201": 1
    },
    "labMetrics": {
      "200": 144
    },
    "submit": {
      "202": 80
    },
    "judgeStatus": {
      "200": 143
    },
    "studentHistory": {
      "200": 80
    }
  },
  "http5xx": 0,
  "stoppedAt": "complete",
  "error": null
}
```

</details>

## Run 3 on Azure

**The burst passed in 6 min 28.845 s.** All 80 students received HTTP 202 on their first attempt and all 80 programs earned AC. The observer retrieved a complete trace for every submission. The 60-second SLO still failed, with only 12 of 80 judge results stored on time.

The Docker load generator ran on the application VM and used [public HTTPS](https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com) from `2026-12-13T14:07:35.713Z` through `14:14:04.559Z` (21:07–21:14 UTC+7). Both version checks returned [`ba11d2830c2242cb720958de3042a334bf05201a`](https://github.com/JakeConal/leetkob/commit/ba11d2830c2242cb720958de3042a334bf05201a). The [Run 3 evidence](../docs/evidence/pa5-azure/ba11d28-load-telemetry.json) includes the load output without the student ledger, two observer snapshots, the alert log and PostgreSQL aggregates for lab `c3d87a52-18fe-4930-b58d-52ac909a60ea`.

| Metric                                      |     Run 2 (`b0f3b64`) |     Run 3 (`ba11d28`) |
| ------------------------------------------- | --------------------: | --------------------: |
| HTTP roots linked to judge jobs             |                 56/80 |             **80/80** |
| Stored verdicts within 60 s (target ≥95%)   |           12/80 (15%) |           12/80 (15%) |
| Initial send spread / server receipt spread |      23 ms / 1,892 ms |      22 ms / 2,105 ms |
| Duplicates / HTTP 5xx / failed submissions  |             0 / 0 / 0 |             0 / 0 / 0 |
| Send to first observed verdict, p50 / p95   | 184.377 s / 342.126 s | 184.819 s / 338.765 s |
| Judge drained after first receipt           |             356.812 s |             355.007 s |
| Checker drained after first receipt         |             359.600 s |             384.008 s |
| Total elapsed                               |             364.888 s |             388.845 s |
| NVIDIA NIM success / HTTP 429               |               28 / 52 |               34 / 46 |

### Trace coverage and worker execution

The read-only observer looked up 80 distinct submission IDs and found 800 log entries and 720 valid parent links with no missing parents. PostgreSQL confirmed that each HTTP POST root matched the judge job and that `check.store` stayed in the original trace. The 285 lab requests comprised 80 submissions and 205 GETs. Neither the API nor the worker logged a telemetry persistence failure.

To inspect individual traces in `/live/operations`, look up `6c2ffeee-a55d-4111-9c63-341670337402` for a successful model call or `c7cb8309-3f22-4ac0-80b5-f3ff3c73389c` for a rate-limited call. All 80 judge jobs and 80 checker jobs finished on attempt one. [Local regression tests](../docs/evidence/pa5-local/lease-telemetry.md) exercised lease takeover and connection contention separately.

### Latency and alert

At `14:08:53Z`, the observer saw 16 completed judges, 64 active judge jobs (oldest 73.55 s) and 3 active checker jobs. Waiting in `judge.queue` accounted for the largest delay, averaging 173.783 s and peaking at 344.281 s. The dashboard p95 of 9.882 s covers sandbox execution alone. The client p95 of 338.765 s includes queueing and polling.

Client p95 fell by 3.361 s from Run 2, but total elapsed time rose by 23.957 s. The checker finished 29.001 s after the judge, up from 2.788 s. Both queues were empty at cutoff. Alert #33 fired at the `14:09:00Z` evaluation, appeared in the API log at `14:09:58Z` and was still firing at the final observation at `14:14:25Z`. Draining within 15 minutes does not change how many verdicts met the 60-second target.

[Azure Monitor samples](../docs/evidence/pa5-azure/ba11d28-vm-metrics.json) for the minutes covering Run 3 show OS disk IOPS consumption reaching 100% in the last three buckets. The highest available one-minute CPU average was 43.585%, with at least 902.5 CPU credits remaining. Disk pressure warrants investigation. The VM metrics cannot attribute individual operations to Docker or PostgreSQL. [Phase 1 measurements](../docs/evidence/pa5-local/phase1.md) cover the subsequent local worker changes.

### Model results and cost

C1 passed for all 80 submissions. C2 passed for 34 and required TA review for all 46 HTTP 429 responses (`unsure`, `provider-failure`). That is 57.5% of model calls and 28.75% of the 160 findings. There were no timeouts or cap blocks.

The 34 successful calls reported 31,790 input and 1,293 output tokens. The lab ledger charged `$0.00` against the `$0.25` cap at the configured zero rate. No reservations remained open. The ledger retained 46 unknown-cost records at zero micro-USD because the provider supplied no usage for the 429s. These figures describe the application ledger only.

<details>
<summary>Run 3 load_result on ba11d28 (student ledger omitted)</summary>

```json
{
  "event": "load_result",
  "status": "passed",
  "startedAt": "2026-12-13T14:07:35.713Z",
  "finishedAt": "2026-12-13T14:14:04.559Z",
  "elapsedMs": 388845,
  "baseUrl": "https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com",
  "startCommit": "ba11d2830c2242cb720958de3042a334bf05201a",
  "endCommit": "ba11d2830c2242cb720958de3042a334bf05201a",
  "versionChanged": false,
  "labId": "c3d87a52-18fe-4930-b58d-52ac909a60ea",
  "expectedStudents": 80,
  "initialSent": 80,
  "initialSendSpreadMs": 22,
  "storageReceiptSpreadMs": 2105,
  "acknowledged": 80,
  "accepted": 80,
  "finalJudgeResults": 80,
  "judgeVerdicts": {
    "AC": 80
  },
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
  "latencyMs": {
    "samples": 80,
    "p50": 184819,
    "p95": 338765
  },
  "model": {
    "calls": 80,
    "submissions": 80,
    "errors": 46,
    "timeouts": 0,
    "capBlockedSubmissions": 0,
    "costMicros": 0,
    "reservedMicros": 0,
    "pendingReservations": 0,
    "unknownCostReservations": 46,
    "unknownCostMicros": 0,
    "chargedMicros": 0,
    "capMicros": 250000
  },
  "queue": {
    "judge": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T14:13:34.532566Z",
      "drainMsFromFirstReceipt": 355007
    },
    "check": {
      "depth": 0,
      "oldestAgeSeconds": null,
      "drainedAt": "2026-12-13T14:14:03.533103Z",
      "drainMsFromFirstReceipt": 384008
    }
  },
  "metricsObservedAt": "2026-12-13T14:14:04.54567072Z",
  "metricsAfterSubmissions": true,
  "queueAndOpenModelReservationsDrained": true,
  "attemptsByStatus": {
    "202": 80
  },
  "requestStatuses": {
    "version": {
      "200": 2
    },
    "login": {
      "200": 82
    },
    "membership": {
      "200": 82
    },
    "createLab": {
      "201": 1
    },
    "labMetrics": {
      "200": 126
    },
    "submit": {
      "202": 80
    },
    "judgeStatus": {
      "200": 125
    },
    "studentHistory": {
      "200": 80
    }
  },
  "http5xx": 0,
  "stoppedAt": "complete",
  "error": null
}
```

</details>

## Earlier runs and judge concurrency comparison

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
| `judge.sandbox` avg / max (`telemetry_spans`)  |           `4,625 ms` / `5,322 ms` |           `8,834 ms` / `13,235 ms` |                     `1.91×` |
| `check.analyzer` avg / max (`telemetry_spans`) |           `2,071 ms` / `3,357 ms` |            `3,007 ms` / `5,491 ms` |                     `1.45×` |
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

## What Changed Between Runs 1 and 2

1. **Primary delay — `judge.queue` backlog**
   - In Run 1 (`c7102d7`, single sequential `judge` poller + separate `check` poller), all 80 submissions were durably accepted in `1.24 s` (`http.request` `202` max `1,465 ms`, 0 HTTP 5xx), so the longest delays occurred after admission.
   - `judge.queue` immediately jumped to depth 80 and accounted for **97.5%** of end-to-end judge latency (`avg 182.1 s`, `max 366.0 s`, `p50 185.2 s`, `p95 356.9 s`), while `leetkob-worker-1` itself reported only `30.3%` CPU because compilation (`g++` in `leetkob-cpp17:pa3`) and AST parsing (`libclang` in `leetkob-local-analyzer:pa3`) run inside ephemeral child containers outside the worker's cgroup.
   - **Change made ([`b0f3b64`](https://github.com/JakeConal/leetkob/commit/b0f3b64374ccb3f895c700f250d3554c54dcbae3)):** Added configurable `WORKER_JUDGE_CONCURRENCY` (default `2`, range `1–8`) in `apps/backend/cmd/worker/main.go`, `deploy/docker-compose.yml`, and `deploy/.env.example`, assigning each concurrent judge poller a distinct lease owner ID (`<id>-j1`, `<id>-j2`) while keeping `check` single-stream (`<id>-check`).
   - **Measured effect in Run 2:** Total elapsed runtime fell by **26.5 s** (`391.4 s → 364.9 s`, 6m 05s vs the 15-minute ceiling), `p95` fell by **14.7 s** (`356.9 s → 342.1 s`), and `check` finished within `2.8 s` of `judge`. However, `judge.sandbox` average duration nearly doubled (`4.63 s → 8.83 s`, `1.91×`) and `check.analyzer` rose `1.45×` (`2.07 s → 3.01 s`). These measurements are consistent with CPU contention on the two-vCPU VM. The sampled container statistics exclude the short-lived compiler and analyzer containers, so they cannot establish host CPU saturation or isolate the source of the speedup.

2. **Secondary saturation — NVIDIA NIM developer-tier rate limit (`HTTP 429`):**
   - Per-minute `telemetry_spans` counts during Run 1 showed NVIDIA NIM (`minimaxai/minimax-m3.1-flash`) accepted an initial burst (~14 calls across minutes `10:51–10:52`) and then throttled sustained throughput to **~4–6 `200 OK` calls/minute**, returning fast `HTTP 429` responses (`avg 242–245 ms`) on `45/80` calls in Run 1 and `52/80` calls in Run 2.
   - Each `429` safely resolved constraint `C2` to **`unsure`** (for TA review) with **zero wrongful deductions**, zero open budget holds at cutoff, and `$0.00` spent against the `$0.25` per-lab cap.
   - We intentionally **rejected** adding aggressive worker-side `429` retries or heavy pacing in `cmd/worker`: retrying 80 semantic calls at ~5 sustained RPM would require `>16 minutes`, exceeding the 15-minute load-test cutoff and leaving the `check` queue undrained.
   - **Rerun variability.** The four bursts finished in 6–8 minutes. VM load, network path and provider throttling may change the elapsed time and C2 review count on another run.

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
