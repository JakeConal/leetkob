# PA5 load test

From the repository root, build the image and run it with the two values supplied through the private marking handoff.

```sh
docker build -t leetkob-load ./load
docker run --rm -e BASE_URL -e LOAD_CREDENTIALS leetkob-load
```

Set `BASE_URL` to the HTTPS origin used by students. Set `LOAD_CREDENTIALS` to the supplied JSON object. It has `classId`, a `ta` account, an `observer` account, and a `students` array with exactly 80 accounts. Each account has `email` and `password`. The TA and students belong to the dedicated load class. The no-class observer has read-only operations access. Keep the JSON with the private marking handoff.

The image contains the lab specification, C++ submission, and Node runner. It uses the public origin over the network, with no mounts. It creates a new lab per run, with one hard rule, one semantic constraint, and a deadline one hour after creation. The normal submission flow invokes the deployed sandbox and checker under the configured lab cap. Use the lab ID emitted in `load_release` to filter the live dashboard during the run.

The runner prepares independent sessions with a six-account pool and verifies membership before dispatching the 80 initial requests together. Each student uses one idempotency key throughout the run. A 429 honors `Retry-After` in seconds or HTTP-date form. Network failures and 5xx responses get at most two retries with the same key. The runner polls lab status every three seconds, then reconciles the lab list against each student's paginated history. It reserves the final 35 seconds of its 870-second work budget for reconciliation and a further 10 seconds to record the closing version and write the result.

## Reading the output

The final `load_result` JSON line records the run times in UTC, the origin, the observed release commits, counts, timings, and an attempt ledger. Student numbers are the positions in the private credentials array. The ledger contains no credentials, session material, user IDs, or server error bodies.

- `initialSendSpreadMs` measures the interval from first to last initial client dispatch. `storageReceiptSpreadMs` measures the spread in observed server receipts for the accepted submissions, including those accepted on retry.
- `accepted` counts students with a durable acknowledgement or a matching row in their history. `finalJudgeResults` counts students whose accepted submission has a judge verdict. Infrastructure failures are reported in `failedByStatus`. A judge verdict such as WA is still a completed judge result. Accepted submissions lacking a final result are `unfinished`. An uncertain admission without history is `unresolvedAdmissions`.
- `duplicateSubmissions` counts extra stored rows per student. It is `null` until the union of all 80 histories reconciles with the TA list. Any duplicates already observed appear in `confirmedDuplicateSubmissions`. HTTP and transport attempts appear independently of final student outcomes.
- `latencyMs` measures elapsed time from the first send to the first observation of the final verdict. It reports the sample count plus nearest-rank p50 and p95, using index `ceil(p * n)` in the sorted sample. Polling delay is included.
- `queue.judge` and `queue.check` report independent pending and leased job depth, the age of the oldest such job if present, and the last terminal transition when drained. `drainMsFromFirstReceipt` uses server timestamps. `null` means no usable completion timestamp or receipt was observed.
- `model.submissions` counts distinct submissions that reached the model, and `model.calls` counts calls including retries. Cost fields use USD millionths. `costMicros` is known settled spend, `reservedMicros` covers open holds, and `unknownCostMicros` covers closed holds retained when actual usage is unknown. `chargedMicros` is the total counted against `capMicros`. `capBlockedSubmissions` counts submissions blocked from dispatch by the cap.

The runner exits nonzero if the 80 first sends do not fit in ten seconds, if fewer than 80 judge results arrive, if ownership cannot be reconciled, if any duplicates or HTTP 5xx occur, if a version change is observed, or if either queue or open model reservations remain at cutoff. Incomplete runs still produce the final JSON with available observations. A `null` release commit means the version endpoint did not return a full commit hash.

## Offline check

```sh
node --test load/*.test.mjs
```

The tests exercise distinct sessions, the real HTTP burst against a loopback mock, stable-key retries, ownership reconciliation, and reporting of stored duplicates and judge failures. See [RESULT.md](RESULT.md) for the state of deployment evidence.
