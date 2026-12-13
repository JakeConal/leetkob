# Phase 1 judge performance, 2026-12-13

## Azure baseline

The deployed version during [Run 3](../../../load/RESULT.md#run-3-on-azure) was `ba11d28`. Only 12 of 80 verdicts were stored within 60 seconds. The following [Azure Monitor averages](../pa5-azure/ba11d28-vm-metrics.json) cover 14:07–14:15 UTC in one-minute buckets. The load ran from 14:07:35 to 14:14:04. The first and last buckets include time outside the burst. Missing values remain null.

- OS disk IOPS consumption rose from 84% to 96% and reached 100% in the final three samples. Queue depth peaked at 14.99. Bandwidth consumption peaked at 22%.
- Peak average CPU was 43.585%. At least 902.5 CPU credits remained. Available memory stayed at or above 2,243,952,640 bytes where reported.
- These samples show pressure on the disk operation limit. They cannot separate Docker, PostgreSQL and other VM activity. Faster local Docker calls may behave differently on that disk.

The following read-only query reproduces the sample selection. For a subsequent run, change the two UTC bounds to include its first and last minute.

```sh
az monitor metrics list -g JENKINS_GROUP --resource vm-leetkob-pa3 --resource-type Microsoft.Compute/virtualMachines \
  --start-time 2026-12-13T14:07:00Z --end-time 2026-12-13T14:15:00Z --interval PT1M \
  --metrics "Percentage CPU" "CPU Credits Remaining" "CPU Credits Consumed" \
  "Available Memory Bytes" "OS Disk Read Bytes/sec" "OS Disk Write Bytes/sec" \
  "OS Disk Queue Depth" "OS Disk IOPS Consumed Percentage" "OS Disk Bandwidth Consumed Percentage" \
  --aggregation Average --query 'value[].{metric:name.value,unit:unit,samples:timeseries[0].data[].{time:timeStamp,value:average}}' -o json
```

## Local comparison

[Run summaries](phase1.json) combine the Node load runner, PostgreSQL counts and worker timing logs. Each burst used a fresh PostgreSQL database, the local production Next.js build over loopback, one Go 1.27.5 worker, two judge pollers, the isolated C++17 sandbox, the isolated analyzer and `MODEL_OFF=1`. No live model requests were made. The baseline binary was built from the unchanged backend at `89fce5e` (same backend as `ba11d28`). The new worker was built from the local changes. These runs have no release SHA at `/version`.

| Run                                  | Worker umask | Stored p95 | Observed p95 | Whole run |  AC | Stored within 60 s |
| ------------------------------------ | ------------ | ---------: | -----------: | --------: | --: | -----------------: |
| First valid baseline                 | 022          |   24.991 s |     27.468 s |  29.153 s |  80 |                 80 |
| Early priority experiment, discarded | 022          |   26.120 s |     27.490 s |  50.331 s |  80 |                 80 |
| New worker 1                         | 077          |   16.912 s |     18.399 s |  23.229 s |  80 |                 80 |
| New worker 2                         | 077          |   17.789 s |     18.432 s |  23.090 s |  80 |                 80 |
| Matched new worker                   | 022          |   19.450 s |     21.351 s |  26.031 s |  80 |                 80 |
| Matched baseline rerun               | 022          |   29.918 s |     30.509 s |  35.240 s |  80 |                 80 |

The last two runs used the same worker umask and reversed the earlier order. In that pair, stored p95 fell by 35.0% and total elapsed time by 26.1%. Each new-worker run had 80 linked HTTP roots, 80 matching `check.store` spans, 800 valid worker parent links, zero duplicates and zero HTTP 5xx. Timing logs matched the sandbox span IDs for all 80 submissions in each run. Each lab had 0 real model calls. This small local sample does not establish a new Azure SLO.

Stored latency is the elapsed time from the server receipt to the completed judge job, with PostgreSQL `percentile_disc(0.95)` over stored verdicts. Observed latency starts at the client send and includes polling. The load runner accepts any final judge verdict for its completion check. An initial baseline run under umask 077 finished with 80 compilation errors. It is preserved as `baselineRestrictiveUmask` and excluded from performance comparisons. With the original file staging, that umask removed read permissions for the sandbox user. Streaming files with explicit modes fixed this for both 077 runs. For this known-good load fixture, verify `judgeVerdicts.AC == 80` in addition to the load exit code.

## What changed

- The [worker log](../../../apps/backend/sandbox/README.md) separates compile and cumulative execution times. Inspect and cleanup across four containers averaged 226.47 ms per submission in the early CLI experiment. With local Unix connection reuse these phases averaged 4.02–4.43 ms across the three final runs. These measurements include Docker response time. No sandbox or result is shared between submissions.
- The first experiment deferred new checks whenever eight fresh judge jobs were pending. It delayed checker completion without improving the local p95. The final policy defers initial checks only when at least eight pending judge jobs have waited 30 to under 60 seconds. Checks aged 60 seconds, retries and expired leases remain eligible. Running checks continue. No lease is held during deferral.
- The final local bursts drained the judge queue before 30 seconds. The [PostgreSQL regression test](../../../apps/backend/internal/adapters/postgres/judge_priority_integration_test.go) exercises priority and recovery at the thresholds. The effect of priority on a sustained Azure backlog remains unmeasured.

## Rechecking the worker

Use the [existing load procedure](../../../load/README.md) on a disposable local stack with the real sandbox, `WORKER_ISOLATED_ANALYZER=1` and `MODEL_OFF=1`. Collect the JSON worker log for the new lab. For a worker under Compose, this command outputs only numeric timings for that lab. The sum is in milliseconds per submission, including compilation and all test executions.

```sh
docker compose logs --no-log-prefix worker |
  jq -Rn --arg lab "$LAB_ID" '
    [inputs | fromjson? | select(.msg == "judge sandbox timings" and .labId == $lab)
      | ((.compileUs.inspect + .compileUs.cleanup + .executeUs.inspect + .executeUs.cleanup) / 1000)]
    | if length == 0 then error("no matching timing events")
      else {attempts: length, meanInspectAndCleanupMs: (add / length)} end'
```

For the stored SLO on a fresh lab with one generation per student, use the same receipt and completion timestamps as the evaluator. The denominator includes submissions still waiting at measurement time.

```sql
SELECT count(*) AS submissions,
       count(*) FILTER (WHERE v.submission_id IS NOT NULL AND
          coalesce(j.completed_at, v.created_at) <= s.received_at + interval '60 seconds') AS within_60s,
       percentile_disc(0.95) WITHIN GROUP
          (ORDER BY coalesce(j.completed_at, v.created_at) - s.received_at)
          FILTER (WHERE v.submission_id IS NOT NULL) AS stored_p95
FROM submissions s
LEFT JOIN judge_verdicts v ON v.submission_id = s.id
  AND v.test_revision = s.test_revision AND v.constraint_revision = s.constraint_revision
LEFT JOIN jobs j ON j.submission_id = s.id AND j.kind = 'judge' AND j.state = 'done'
  AND j.generation = s.generation AND j.test_revision = s.test_revision
  AND j.constraint_revision = s.constraint_revision
WHERE s.lab_id = :'lab_id';
```
