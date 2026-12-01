# Trusted-evaluation reliability follow-up

Scope: finish the provider request/deadline defects exposed while verifying
tasks 7.2 and 8.2 in [issue #51](https://github.com/JakeConal/leetkob/issues/51).
This is **not** completion evidence for required-check activation (8.3), the
blocked-PR demonstration (8.4), or three retained evaluations (8.5).

## Actual baseline, including the failed confirmation

| Main revision | Actions run                                                                  | Observed result                                                                                                                                                                |
| ------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `3fafee6`     | [46424111221](https://github.com/JakeConal/leetkob/actions/runs/46424111221) | Trusted scorer exit 0. Candidate: 64 pass, 36 violation, 2 unsure / 102. Exact caught count was not printed.                                                                   |
| `93125fc`     | [46431399896](https://github.com/JakeConal/leetkob/actions/runs/46431399896) | Trusted scorer exit 1. Zero wrongful; caught 5/37 (13.51%); unsure 82/102 (80.39%). Broker: 2 completed, 31 timeouts, 1 cancellation. Candidate reached its 50-minute ceiling. |

The second result invalidates a claim of repeatable success. Keep both runs;
do not select the earlier pass as the only evidence. The provider timeout
pattern alone does not prove why NVIDIA was slow.

## Narrow repair

- Send the fixed `reasoning_effort: "low"` only for
  `minimaxai/minimax-m3.1-flash`. Candidate data cannot choose effort, model,
  host, or prompt. Other model request shapes remain unchanged.
- Fail configuration before starting the evaluation when that model has fewer
  than 2,048 output tokens. Reasoning and the final answer share its token
  allowance; the setting is a token ceiling, not permission to raise spend.
- Share one broker deadline across provider attempts **and backoff**. A retry
  may not restart the clock. The candidate gets five seconds of local transport
  headroom rather than another provider-call window.
- Clamp a numeric `Retry-After` before multiplying seconds into nanoseconds:
  the largest signed integer previously overflowed to a negative delay.
- Preserve HTTP 504 as a timeout cause at the candidate boundary instead of
  reporting every broker refusal as a generic provider failure.
- Preserve the deadline cause when headers arrive but reading the provider
  response body stalls.

The lab/run USD ceilings, call ceilings, unknown-usage holds, isolation,
official bytes, labels, scorer, and thresholds are unchanged. Timeouts are
still unsure, never guessed passes. No fallback provider, credential access,
extra runtime dependency, or infrastructure deployment is introduced.

Provider references (read December 1, 2026):

- [NVIDIA hosted model card](https://docs.api.nvidia.com/nim/reference/minimaxai-minimax-m3-1-flash)
  documents the reasoning effort levels.
- [NVIDIA MiniMax deployment notes](https://docs.nvidia.com/nim/large-language-models/2.1.6/get-started/advanced/model-specific-deployment-considerations.md)
  recommend low effort for short answers and at least 2,048 tokens, since
  reasoning consumes the output budget. These recommendations are not proof
  that the hosted endpoint will meet the evaluation deadline.

## Defect-sensitive test design and actual verification

All provider responses below are deterministic substitutes; none uses a live
credential or a real model.

| Risk / input                                    | Required observable result                                                      | Defect detected                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Exact MiniMax ID vs a different model           | Only MiniMax carries low effort; `max_tokens` remains the configured 2,048      | Missing setting or cross-provider request change         |
| Output budget 2,047 / 2,048 / 4,096             | Reject below 2,048; accept at/above; leave another model's 64-token bound alone | Spending on a known insufficient reasoning configuration |
| HTTP 429, `Retry-After: 1`, total deadline 50ms | Finish within 500ms; exactly one dispatch/hold/provenance record; timeout cause | Restarting or ignoring the total retry deadline          |
| One permitted call followed by a retry          | Refuse another dispatch at the call ceiling                                     | Retry bypassing call accounting                          |
| One affordable hold followed by a retry         | Refuse dispatch; retain the full 4,160 micro-USD uncertain hold                 | Releasing unknown usage or bypassing spend accounting    |
| Persistent HTTP 502 with sufficient budget/time | At most five attempts; five records and holds totaling 20,800 micro-USD         | Infinite retry or missing reservations                   |
| `Retry-After: 9223372036854775807`              | Clamp to 30 seconds                                                             | Signed nanosecond overflow                               |
| Broker HTTP 504                                 | Candidate error matches deadline exceeded                                       | Losing the timeout diagnostic                            |
| Provider headers arrive but body stalls         | Adapter error matches deadline exceeded                                         | Body-read path hiding the timeout cause                  |

Before repair, the focused Go tests actually failed with:

```text
reasoning_effort = "", want low
Retry-After "9223372036854775807" = -1s, want 30s
retry backoff escaped the 50ms total deadline: 4.003225884s
err=semantic: read provider response; body timeout was reported as generic provider failure
```

After repair:

- `go vet` on semantic, broker, checker and model-broker command: passed.
- Semantic, broker and model-broker command tests: passed.
- Checker broker/run tests: passed.
- The same semantic/broker/command suites with `-race -count=1`, in the
  repository's digest-pinned Go image with `--network none` and cached modules:
  passed. The trusted Go-test container allows executing its generated test
  binaries in scratch; this does not alter the student parser/sandbox.
- Node reliability and unchanged workflow-contract suites: 12/12 passed,
  no skips.
- Official input integrity: 128 pinned files verified.

The full Node evaluation suite is not claimed as locally green on Windows:
existing path/URL handling causes three failures and the local C++ prerequisite
is absent. No tests were changed or skipped to hide that result. The Linux CI
checks must supply the full repository verdict.

## Provider pacing repair (December 1, after the two failed evaluations)

The two fresh evaluations both finished without provider timeouts but recorded
79 and 90 HTTP 429 attempts respectively. The free NVIDIA NIM endpoint publishes
a 40-request/minute ceiling; the broker previously sent sequential requests with
no minimum spacing and retried immediately after a bounded backoff.

The broker now:

- serializes every physical provider dispatch behind one shared pacer, so
  concurrent candidates cannot burst;
- waits at least `BROKER_MIN_REQUEST_INTERVAL_MS` (default 5000ms) between
  dispatches;
- installs a broker-wide `BROKER_RATE_LIMIT_COOLDOWN_MS` (default 30000ms, also
  honoring a bounded `Retry-After`) after a 429, including when the caller
  cancels or the retry limit is reached;
- reserves the call and spend hold only after the pacing wait succeeds, so a
  canceled waiter cannot consume the 200-call ceiling or create phantom spend.

The 5s interval is below the published 40 RPM ceiling only when no other traffic
shares the key; it is a conservative starting point, not proof of availability.
The cooldown is capped at 30s, the existing deadlines and 200-call/USD 0.25 caps
are unchanged, and no threshold or fallback verdict changed.

Defect-sensitive tests:

| Risk / input                                         | Required observable result                              | Defect detected                               |
| ---------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------- |
| Two concurrent candidates, 30ms interval             | Provider starts at least 30ms apart                     | Concurrent burst bypassing the pacer          |
| 429 then a canceled first request, 80ms cooldown     | Next request waits at least 80ms                        | Cooldown lost when the first caller times out |
| Request times out while another is in flight         | No reservation, no extra dispatch                       | Canceled pacing wait consuming a call         |
| 429 with a 1s Retry-After, 20ms cooldown             | Cooldown is at least 1s and survives the caller timeout | Ignoring provider retry hint                  |
| Startup interval/cooldown 0, negative, >30s, invalid | Configuration rejected before startup                   | Unbounded or zero pacing                      |

All tests use a fake provider; no real model call was made.

## Post-pacing verification (December 1)

Two fresh evaluations of `c8749a3` with the pacing broker, same provider/model,
deadlines, 200-call ceiling and USD 0.25 cap:

| Run                                                                           | Caught / recall | Unsure    | Wrongful | Completed calls | HTTP 429 | Duration |
| ----------------------------------------------------------------------------- | --------------- | --------- | -------- | --------------- | -------- | -------- |
| [1](https://github.com/JakeConal/leetkob/actions/runs/46552995565)            | 37/37, 100%     | 0/102, 0% | 0        | 47              | 14       | 14m10s   |
| [2](https://github.com/JakeConal/leetkob/actions/runs/46552995565/attempts/2) | 37/37, 100%     | 0/102, 0% | 0        | 47              | 19       | 21m56s   |

Both scorer exits were 0. HTTP 429s fell from 79-90 to 14-19. This is two of
the three same-revision runs required by task 8.5; the third run and retained
predictions/call logs/scorer reports are still missing. It is not held-out
evidence. The 5s pacing interval makes the gate slower by design; both runs
stayed inside the 50-minute candidate window.

## Integration and handoff boundary

The trusted broker and driver are built from the **base** revision on a PR.
A PR's live result therefore cannot qualify its own trusted-broker changes.
An eligible teammate must review/merge the repair, then inspect the resulting
main run. Do not replace the trusted-base checkout with candidate code to avoid
this review boundary.

For that reviewed verification, configure
`REAL_EVAL_MAX_OUTPUT_TOKENS=2048`, keeping the existing provider/model, explicit
free-tier prices, USD/call ceilings and approved run budget. Keep the present
provider/run deadlines; do not enlarge them again to claim success.

Completion requires a fresh full run with scorer exit 0 and recorded counts,
not merely passing fake-model tests. If the reviewed configuration still
times out, fail the gate and ask the owner for a provider/model availability
decision; do not retry indefinitely or fabricate successful evidence. Only
after that should the owner activate required-check settings and the teammate
perform the three retained evaluations, marker-host qualification, deployment,
red-team and final release work.
