# PA#5 operations dashboard

Sign in as the dedicated observer and open `/live/operations`. Enter the submission UUID from the walkthrough to see its structured log events and linked spans. The dashboard uses the normal SameSite session cookie and checks the configured `PA5_OBSERVER_IDS` on every dashboard API request. Assign this account the student role and zero current class memberships. An empty allowlist denies operations access to every account. Supply the observer credentials separately in `ACCESS.md`.

The [OpenAPI document](pa5-operations-openapi.json) defines the three read-only endpoints. Responses use `Cache-Control: no-store` and errors use the existing problem types. A valid UUID with no recorded spans returns `404` on the trace lookup. Submissions made before instrumentation may have no trace. A trace can contain several root spans, since a status poll or an idempotent retry has its own HTTP request. The original request and queue lineage use the same trace ID.

## Metrics

Time filters use RFC 3339 and half-open intervals `[from, to)`. With no timestamps the range is the last hour. Select at most seven days ending at or before the server time. An optional `labId` filters every metric to one lab. A valid unknown lab UUID yields empty metrics. Global HTTP counts include API requests with no attributable lab, which are omitted from a lab-filtered view.

| Group       | Measurement                                                                                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requests    | Count from `http.request` spans by start time. Rate is the count divided by interval seconds. Client and server errors are HTTP 4xx and 5xx.                                                                                                                         |
| Queues      | Current pending plus leased jobs, separately for judge and check. Age measures time since the oldest active job was created. When a queue is empty, `drainedAt` is its latest recorded terminal transition in scope. Historical rows may lack a terminal timestamp.  |
| Judge       | Count and p50 and p95 elapsed milliseconds from `judge.sandbox` span attempts started in the interval.                                                                                                                                                               |
| Model calls | Real provider calls begun in the interval and distinct submissions with such a call. Retries each count as a call. Errors include timeouts. Model latency includes failed calls. Separate counts show submissions where budget or a call limit prevented a dispatch. |
| Findings    | Original constraint verdicts stored in the interval. The `unsure` share is the number of unsure verdicts divided by the total, or null for no findings.                                                                                                              |
| Cost        | All amounts are micro-US dollars. `costMicros` is known settled spend on reservations made in the interval. Current open holds and closed holds retained because cost is unknown are reported separately.                                                            |
| Cap         | `settledToDateMicros` is cumulative known spend. `chargedMicros` is cumulative cap usage in scope, which includes settled spend and all open or retained holds. `capMicros` is the selected lab's configured ceiling. The global view has no shared cap.             |

The trace response exposes API and worker service names, stable event names, HTTP route templates, statuses, attempt numbers, model names, measured token counts or costs when known, and judge verdict codes. The SQL projection does not read source, prompts, provider payloads, credentials, student identity, hidden tests, or free-form errors.

## Judge result SLO

At least **95% of accepted submissions must have a stored judge result within 60 seconds of receipt**. Each minute the API evaluates the 15-minute receipt window ending 60 seconds before the evaluation time. It includes each durably accepted submission once. A stored AC, WA, TLE, CE, RE or MLE counts as a judge result. A late result, infrastructure failure or missing result counts as a miss. The durable judge job completion timestamp is used when available, with the verdict timestamp as a fallback for older rows. Checker and model completion have their own timings.

The API checks the objective on startup and once a minute. The durable history opens one alert below 95% and resolves it after a non-empty window meets the target. An empty window shows `no-data` and leaves an open alert intact. The dashboard's Alerts view and `GET /v2/operations/alerts` expose each alert's firing time, original sample and resolution time. The API's structured `slo alert changed` log records the same alert ID and evaluation time. History survives restarts and is read-only through the observer API.
