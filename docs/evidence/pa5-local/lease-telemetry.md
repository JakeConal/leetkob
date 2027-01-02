# Checker recovery and trace verification on 2026-12-13

Local, uncommitted builds using Go 1.27.5, PostgreSQL, the restricted worker login, the Docker sandbox, and `MODEL_OFF=1`. The first run used the new transaction check and separate span pool. The second run also included the final retry deadline for heartbeat failures. Both ran while other local checks were active. These are functional checks of trace completeness. Azure and live NVIDIA calls were outside the scope of this test.

## Regression checks

Before the fix, a reclaimed checker wrote one finding, a rejected heartbeat left the analyzer running until the parent timed out, and occupying all four application connections caused an HTTP span to be dropped. After the fix the following tests passed five consecutive runs with the race detector. They use the existing Go integration test environment with a disposable PostgreSQL database.

```sh
cd apps/backend
go test -race -count=5 -run 'Test(CheckLeaseLoss|ReclaimedCheck|HTTPSpanSurvives|OperationalTrace|Pipeline|WorkerCannot)' ./internal/checking ./internal/adapters/postgres
```

## Two bursts from the load container

[Load summaries and observer results](lease-telemetry.jsonl) contain the load harness output without the per-student array, plus the observer checks. All times are UTC.

| Start    |  AC | Duplicate / 5xx |  Elapsed | Observed p95 | Successful submission POSTs | Complete traces |
| -------- | --: | --------------: | -------: | -----------: | --------------------------: | --------------: |
| 13:51:40 |  80 |           0 / 0 | 38.257 s |     33.495 s |                          80 |              80 |
| 13:53:39 |  80 |           0 / 0 | 38.838 s |     33.755 s |                          80 |              80 |

For each lab, the observer API reported 173 HTTP requests. SQL grouped these into 80 distinct submission POSTs with HTTP 202 and 93 list GETs with HTTP 200. The observer lookup for each of the 80 unique submission IDs returned one accepted POST root. Within that trace, the parent IDs connected judge queue, sandbox, judge storage, check queue, check execution, analyzer, hard rules, offline model attempts and findings storage. Each burst had 800 verified parent links. Both queues drained. The API and worker logs had zero `telemetry persistence failed` entries.

The 500 ms write budget still applies if PostgreSQL itself is slow or unavailable. These checks reproduce one possible cause of the earlier dashboard discrepancy. Establishing the precise cause on Azure requires the logs for that run.

For an independent read-only comparison in psql, set `lab_id` to the load lab UUID and compare the successful POST count with stored submissions. Idempotent retries can produce several HTTP spans for one submission.

```sql
SELECT method, route, http_status, count(*) AS requests,
       count(DISTINCT submission_id) AS distinct_submissions
FROM telemetry_spans
WHERE operation = 'http.request' AND lab_id = :'lab_id'::uuid
GROUP BY method, route, http_status;

-- Follow the judge job's original parent, ignoring replay and polling roots.
-- Both local all-AC runs returned 80, 80, 80.
SELECT count(DISTINCT s.id) AS submissions,
       count(DISTINCT s.id) FILTER (WHERE h.span_id IS NOT NULL) AS with_http_root,
       count(DISTINCT s.id) FILTER (WHERE cs.span_id IS NOT NULL) AS with_stored_findings
FROM submissions s
LEFT JOIN jobs j ON s.id = j.submission_id AND j.kind = 'judge'
LEFT JOIN telemetry_spans h ON h.submission_id = s.id
  AND h.span_id = j.trace_parent_span_id AND h.trace_id = j.trace_id
  AND h.operation = 'http.request' AND h.http_status = 202
LEFT JOIN telemetry_spans cs ON cs.submission_id = s.id AND cs.trace_id = h.trace_id
  AND cs.operation = 'check.store' AND cs.status = 'ok'
WHERE s.lab_id = :'lab_id'::uuid;
```
