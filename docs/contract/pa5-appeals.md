# PA5 appeals and grade corrections

The [PA5 OpenAPI contract](./pa5-appeals-openapi.json) covers the following routes. Writes require the current session, the configured first-party `Origin`, and its `X-CSRF-Token`. Responses set `Cache-Control: no-store`.

| Method and path                                                   | Access                                                                     | Result                                                                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GET /v2/labs/{labId}/grades/me/detail`                           | Student in the lab's class                                                 | Owner's current score, counted submission ID, deduction state, appeal deadline, adjustment, and any appeal outcome. |
| `GET /v2/submissions/{submissionId}/source`                       | Owner of the published counted submission, with current student membership | Exact original text with `Content-Type: text/plain; charset=utf-8` and `X-Content-Type-Options: nosniff`.           |
| `POST /v2/deductions/{deductionId}/appeals`                       | Owner of the published deduction, with current student membership          | Creates the appeal from `{ explanation }` and an `Idempotency-Key`. Returns `201` and its `Location`.               |
| `GET /v2/deductions/{deductionId}/appeals/{appealId}`             | Owner or an assigned TA                                                    | Appeal with its decision and reason when resolved.                                                                  |
| `POST /v2/deductions/{deductionId}/appeals/{appealId}/resolution` | Assigned TA                                                                | Resolves the appeal from `{ expectedRevision, outcome, reason }`.                                                   |
| `GET /v2/labs/{labId}/appeals`                                    | Assigned TA                                                                | Page of appeals with the original deduction, ordered oldest first. Optional `status` filters the page.              |
| `GET /v2/labs/{labId}/grades`                                     | Assigned TA                                                                | Page of the frozen roster and current grades.                                                                       |
| `GET /v2/labs/{labId}/grades/{studentId}`                         | Assigned TA                                                                | Current grade and every grade version in order.                                                                     |
| `PUT /v2/labs/{labId}/grades/{studentId}/adjustment`              | Assigned TA                                                                | Sets a target score from `{ expectedGradeVersion, targetGrade, reason }`. Returns the grade and its history.        |

The original `GET /v2/labs/{labId}/grades/me` remains the compact projection of the latest grade and its effective deductions. For published detail, `evidenceLines` contains one-based source line numbers from the TA-confirmed decision as of Publish. The source route lets the owner look up those lines in the frozen submission. Internal evidence text, overridden checker proposals, and sampling state are excluded from both grade projections. [FAQ-08](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-08)

## Timing, ownership, and decisions

- One appeal is allowed per published deduction in the half-open interval `[publishedAt, publishedAt + 7 days)`. A request at the exact end receives HTTP 409 [`appeal-window-closed`](https://leetkob.example/problems/appeal-window-closed), with the deadline. Explanations and decision reasons must contain non-whitespace text and be at most 2,000 characters. [FAQ-13](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-13)
- Before Publish the student cannot obtain a deduction ID. A syntactically valid guessed ID and another student's ID both receive HTTP 404 [`deduction-not-found`](https://leetkob.example/problems/deduction-not-found), without an appeal or a replay entry. The own-grade detail separately returns HTTP 404 [`grade-not-found`](https://leetkob.example/problems/grade-not-found) before Publish.
- After checking current access, the server checks the stored request for the supplied key, then an existing appeal on the deduction, then the window. A byte-for-byte replay of the original response remains available after the deadline or resolution. A changed explanation with the same key receives HTTP 409 [`idempotency-key-reused`](https://leetkob.example/problems/idempotency-key-reused). A different key for the same deduction receives HTTP 409 [`appeal-already-exists`](https://leetkob.example/problems/appeal-already-exists).
- A stale write to a pending appeal or grade receives HTTP 409 [`revision-conflict`](https://leetkob.example/problems/revision-conflict). A resolved appeal receives HTTP 409 [`appeal-already-resolved`](https://leetkob.example/problems/appeal-already-resolved). A TA can make a reasoned grade correction after either outcome. [FAQ-14](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-14)
- Rejection records the reason, TA, and time at the current grade version. Acceptance removes the deduction from that student's formula and appends a new grade version. The formula starts from 10.00 for counted Accepted work, subtracts all remaining deductions, and floors at 0.00. A manual correction stores `targetGrade - formulaGrade`; future acceptance preserves that adjustment and clamps the effective grade to 0.00–10.00. Publication dates stay fixed across corrections. [FAQ-11](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-11) · [FAQ-12](https://github.com/tkob-team/LeeTKOB-FAQ/blob/2b82b90ca3696fa81c68464f8a51ceb86406fef6/FAQ.md#faq-12)

For manual walkthroughs, use separate deductions to demonstrate rejection and acceptance. For the early request, send the same request shape with a synthetic UUID while signed in as the owner, before publishing. For the ownership check, obtain the ID as the owner after Publish, then send the request as a separate student account. Session cookies and CSRF tokens should be omitted from any recorded request.

## Migration and verification

`004_appeals.sql` adds an evidence snapshot, appeals, resolutions, grade adjustments, and transactionally recorded publication events. It can be applied repeatedly. The existing frozen deductions and version-one grades are preserved. For earlier publications it backfills a line only when the frozen submission, source hash, finding versions, amount, and contemporaneous decision agree. Older deductions with missing or unverifiable evidence expose an empty `evidenceLines` array. Those deductions can still be appealed. Audit rows link to the recorded decision or grade version. The UI refreshes grades and decisions through authenticated HTTP reads.

Run the focused PostgreSQL tests against a disposable local database whose connection is available through `POSTGRES_URL`.

```sh
cd apps/backend
go test -count=1 -run 'TestPA5Appeals|TestPublish' ./internal/adapters/postgres
go test ./internal/publication ./internal/httpapi
```

The tests run across the real HTTP routes using authenticated sessions, with publication and appeal replay across pool reconnection, exact deadline checks, both decisions, out-of-class and cross-student refusals, concurrent attempts, grade history, and a forced write failure that rolls the full transaction back.
