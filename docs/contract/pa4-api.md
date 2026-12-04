# PA#4 narrow publication and student-grade contract

Status: **approved for this narrow PA#4 slice** by the project owner on
November 29, 2026. This approval covers only the two operations and evidence
rule below. It does not approve the rest of the draft v2 API, implementation,
deployment, required-check changes, model spending, or external testing.

Machine-readable operations: [`pa4-openapi.yaml`](pa4-openapi.yaml). Contract
vectors: [`fixtures/pa4-contract-vectors.json`](fixtures/pa4-contract-vectors.json).
The vectors are the acceptance source for future direct HTTP contract tests;
route implementation and executable behavior remain pending.

## Scope and compatibility

This is an additive `/v2` production contract for:

- `POST /v2/labs/{labId}/publish`
- `GET /v2/labs/{labId}/grades/me`

It does not change the unversioned PA#2 compatibility route,
`docs/contract/publish-lab.md`, or the approved PA#3 session, CSRF, Origin,
error-media-type, identity, and role boundaries in `docs/contract/pa3-api.md`.
The broad draft at `docs/contract/v2/` remains a draft except for these
owner-approved PA#4 operations; this document controls if the drafts differ.

All problems use RFC 9457 `application/problem+json` and an absolute
`https://leetkob.example/problems/<type>` URI. Responses use `Cache-Control:
no-store`. Missing or invalid sessions are indistinguishable. Role and class
membership come from current server-owned identity state, never caller-supplied
headers.

## Publish

### Request and success

`POST /v2/labs/{labId}/publish` takes a canonical UUID `labId`, an empty body,
the current PA#3 session cookie, `X-CSRF-Token`, and exactly one valid
`Idempotency-Key`. Apply the PA#3 configured-Origin rule. No request member or
client-supplied time is accepted.

Success is `200 application/json`:

```json
{
  "labId": "1ab00000-0000-4000-8000-000000000001",
  "status": "published",
  "publishedAt": "2026-11-29T12:00:00.000Z",
  "publishedBy": "1ab00000-0000-4000-8000-000000000002"
}
```

This response contains publication metadata only, not grades or provisional
findings. Publication and each eligible grade/deduction snapshot are one
atomic state transition.

### Evaluation order

Stop at the first failed step:

1. Route and method.
2. Authenticate the current session (`401 authentication-required`).
3. Validate Origin/CSRF (`403 csrf-rejected`), then UUID, empty body and
   idempotency-key shape (`400 invalid-request`).
4. Require current TA role (`403 ta-role-required`).
5. Resolve the lab and verify current TA assignment to its class. An absent or
   inaccessible lab is concealed as `404 lab-not-found`.
6. Look up an exact completed replay scoped to subject, operation, lab and key.
   Current authorization is always checked before replay. Same-key retries
   replay the stored status, media type and body; deterministic readiness
   refusals replay too.
7. For a new key, reject an already-published lab with
   `409 lab-already-published`.
8. Use server time: before `submissionDeadline`, return `409 lab-still-open`.
9. Require finalized current work, terminal judge/check results, finalized
   sampling and no failed/missing required processing; otherwise return
   `409 lab-processing-incomplete`.
10. Require all current violation/unsure findings and the finalized sampled
    pass findings to have TA decisions; otherwise return `409 reviews-pending`.
11. Under one consistent lab lock/fence, atomically persist publication
    metadata, finalized grades/deductions, audit, and the exact successful
    replay result. Return `200`.

Readiness problems contain only their documented safe extensions:

| Problem type                     |    Status | Extensions                            |
| -------------------------------- | --------: | ------------------------------------- |
| `authentication-required`        |       401 | None                                  |
| `csrf-rejected`                  |       403 | None                                  |
| `ta-role-required`               |       403 | None                                  |
| `invalid-request`                |       400 | Optional field-safe `errors`          |
| `lab-not-found`                  |       404 | None                                  |
| `lab-already-published`          |       409 | `labId`, `publishedAt`, `publishedBy` |
| `lab-still-open`                 |       409 | `submissionDeadline`                  |
| `lab-processing-incomplete`      |       409 | Safe non-negative blocker counts      |
| `reviews-pending`                |       409 | `pendingReviews`                      |
| `internal-error` / `unavailable` | 500 / 503 | No storage or identity details        |

Every problem has RFC 9457 base members `type`, `title`, `status`, `detail`,
and `instance`. `detail` is safe, non-sensitive prose. Rejected requests write
no publication, grade, deduction, or audit snapshot. A second key after a
successful publication receives `lab-already-published`; there is no unpublish
or per-student publish operation.

## Owner-only grade read

`GET /v2/labs/{labId}/grades/me` uses the current PA#3 session cookie and a
canonical UUID path. It has no body, idempotency key, or CSRF header; it
follows the PA#3 same-origin read policy. Require authentication, then student
role (`403 student-role-required`), then an accessible lab (`404 lab-not-found`
when absent or outside the student's class). The projection is scoped to the
session subject, never a caller-supplied student ID.

Before publication, or when the student is not in the frozen publication
roster, return the same concealed `404 grade-not-found`. After publication,
return only the subject's finalized grade and confirmed deductions:

```json
{
  "labId": "1ab00000-0000-4000-8000-000000000001",
  "publishedAt": "2026-11-29T12:00:00.000Z",
  "grade": "7.00",
  "deductions": [
    {
      "constraintId": "C1",
      "amount": "3.00",
      "reason": "Confirmed use of the prohibited library sort.",
      "evidence": [{ "line": 12, "text": "  std::sort(items.begin(), items.end());" }]
    }
  ]
}
```

The response excludes rejected proposals, unsure history, unsampled passes,
sample membership, reviewer identities, model requests/usage, and other
students' data. It is `200 application/json` with `Cache-Control: no-store`.
Errors are RFC 9457: `authentication-required` (401),
`student-role-required` (403), `lab-not-found` (404), `grade-not-found` (404),
or a generic `internal-error` / `unavailable` (500 / 503).

## Evidence rule for TA decisions

For an accepted violation decision, each cited line must exist and the cited
text must equal the **entire sanitized source line** exactly. Normalize line
endings only; do not trim whitespace, accept substrings, or match comment-only
text removed by sanitization. Map a valid sanitized line through its preserved
line index and store/return the exact original source line. A citation that
does not satisfy this rule is rejected as `400 evidence-invalid`, with
`invalidLines`; no mark or decision is written.

This exact-line rule is the approved PA#4 rule. It intentionally supersedes
the trim-whitespace rule in draft v2 decision D09 for this PA#4 slice; it does
not rewrite PA#3 behavior or the PA#2 compatibility contract.

## Contract-test links

[`fixtures/pa4-contract-vectors.json`](fixtures/pa4-contract-vectors.json)
defines stable IDs for route order, authorization concealment, readiness,
replay, private/public grade projections, and exact evidence mapping. The
future `apps/backend/internal/httpapi` direct HTTP contract tests shall consume
these IDs and assert both response bodies and absence of writes on rejection.
Those route tests are not claimed to exist until implementation.
