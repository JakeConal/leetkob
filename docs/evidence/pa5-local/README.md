# PA#5 local verification

These runs used synthetic accounts, a local PostgreSQL database, isolated compilation and analysis, and `MODEL_OFF=1`. The configured release provider remains NVIDIA NIM. The offline adapter exercises the review path without calling that provider. For the separate deployment report see [load/RESULT.md](../../../load/RESULT.md).

## Phase 1 performance checks

See the [worker comparison and Azure Monitor baseline](phase1.md) for the local 80-submission runs after `ba11d28`.

## Recheck of b0f3b64 on 2026-12-13

The local production Next.js build returned `b0f3b64374ccb3f895c700f250d3554c54dcbae3` at both ends of the run. One Go 1.27.5 worker used its default two judge pollers and one checker. The unmounted load image reached the loopback web server through a temporary TCP forwarder on Docker Desktop-compatible networking. The API and worker used separate database roles.

- [Walkthrough output](b0f3b64-smoke.txt) from [the local smoke script](../../../scripts/pa5-smoke.mjs) covers publish gates, grading, appeal decisions, student access, observer metrics and a submission trace. See [account setup](../../../deploy/PA5-ACCOUNTS.md) for the command.
- [Container output and per-student ledger](b0f3b64-container-load.jsonl) cover 12:07:10–12:07:39 UTC. All 80 requests were accepted on their first attempt with 13 ms client send spread and 142 ms server receipt spread. All 80 histories reconciled with the TA list. All verdicts were AC, with zero duplicates and zero HTTP 5xx.
- The run took 28.938 s. Observed verdict latency was 15.343 s at p50 and 24.408 s at p95. The judge and check queues drained 25.654 s and 26.397 s after the first receipt. Both depths were zero at cutoff. No provider calls or charges occurred.
- The longest stage was waiting for the judge. For this lab, 80 `judge.queue` spans averaged 12,146 ms and 80 `judge.sandbox` spans averaged 634 ms. The 80 `check.queue` spans averaged 226 ms. These numbers came from the local telemetry database, using the query below.

```sql
SELECT operation, count(*), round(avg(duration_ms)), max(duration_ms)
FROM telemetry_spans
WHERE lab_id = '3d7e0172-cb17-417a-9d8f-20eb8463cd8c'
GROUP BY operation ORDER BY operation;
```

## Earlier rehearsals

The [initial walkthrough](first-smoke.txt) included a controlled pause before the worker started. The [alert transition](first-alert.jsonl) records the resulting breach. The [first dashboard](first-dashboard.png) shows the load lab while the [trace](first-trace.png) selects a walkthrough submission. The alert is global.

The [initial burst](first-load.jsonl) and [two-worker rerun](second-load-2w-clean.jsonl) used earlier builds and different worker settings. The [second dashboard](second-dashboard.png) was captured during a separate two-worker attempt. Use the lab IDs and timestamps in each file to distinguish the samples.
