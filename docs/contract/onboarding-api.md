# Verified onboarding API — contract 1.0 (proposed)

Status: **proposed for owner approval** on December 2, 2026. This document and
its machine-readable companions are planning artifacts; no route, table or mail
dispatcher is implemented or deployed by this contract.

Companions:

- [`onboarding-openapi.json`](onboarding-openapi.json) — machine-readable paths,
  request/response schemas and documented statuses.
- [`fixtures/onboarding-contract-vectors.json`](fixtures/onboarding-contract-vectors.json)
  — stable acceptance vectors for future direct HTTP tests.
- OpenSpec change `add-verified-account-onboarding` (`proposal.md`, `design.md`,
  capability specs). Vector scenario IDs correspond to that spec's scenarios.

## Scope and compatibility

This is an additive `/v2` family for verified student onboarding, class
invitations and administrator-only TA assignment. It reuses the PA#3 session
cookie, CSRF proof, configured-Origin rule, RFC 9457 problem media type and
`Cache-Control: no-store` behavior. It does not change:

- the PA#3 login/me/logout, class, lab, submission or review contracts;
- the PA#4 Publish and `grades/me` contracts or immutable publication rows;
- the unversioned PA#2 compatibility process;
- the broad draft v2 JWT/refresh/registration contract, which stays a draft.

Deliberate exclusions: public admin signup, caller-selected roles, per-class
roles, shared invitation codes, class creation, CSV import, OAuth, password
reset, email change, JWT/refresh sessions, TA invitation email, and any mailbox
"delivered" claim.

## Transport, identity and mutation protection

- All paths start with `/v2/` and are served same-origin as the web app.
- JSON is UTF-8. Success is `application/json; charset=utf-8`; errors are
  `application/problem+json; charset=utf-8`.
- Every response carries `Cache-Control: no-store`.
- A public mutation accepts an absent `Origin`; when present it MUST equal the
  configured web origin exactly. An authenticated mutation additionally requires
  exactly one `X-CSRF-Token` whose digest matches the current session. Failures
  are `403 role-required`, matching PA#3's mutation vocabulary.
- Identity, role and class membership come from the current server-side session
  and database. Caller role/class/verification headers are never read.
- Request objects are closed. Unknown members, duplicate JSON members, trailing
  values and unsupported media types are rejected before any write.
- Server time, not client time, decides expiry and rate windows.

## Normalization and bounds

| Value              | Rule                                                                                                                                                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email              | Trim surrounding Unicode whitespace, lowercase ASCII `A–Z`, 1–254 bytes, exactly one `@`, nonempty local part ≤64 bytes and domain ≤253 bytes, no inner whitespace/control characters, no display name, no trailing dot. `+` tags stay distinct; no alias collapsing. |
| Display name       | Trim; 1–100 Unicode code points; no control characters.                                                                                                                                                                                                               |
| Password           | 12–128 Unicode code points and ≤512 UTF-8 bytes; no composition rules or trimming; MUST NOT equal the normalized email case-insensitively.                                                                                                                            |
| Verification token | 32 random bytes encoded as 43 base64url characters `^[A-Za-z0-9_-]{43}$`. 24-hour lifetime.                                                                                                                                                                           |
| Invitation token   | Same encoding; 7-day lifetime.                                                                                                                                                                                                                                        |
| Idempotency key    | `^[A-Za-z0-9_-]{16,128}$`; required on the five resource mutations listed below.                                                                                                                                                                                      |
| Page size          | 1–100, default 50; opaque cursor; malformed cursor is `400 invalid-request`.                                                                                                                                                                                          |

Tokens are single-purpose and single-use. The database stores only a SHA-256
digest plus purpose, recipient email, optional class/inviter, expiry and
consumption/revocation timestamps. Email links put the raw token in the URL
fragment, which browsers do not send in the request line; client code posts it
in a JSON body.

## Endpoint index

| Method / path                                                  | Actor            | Key | Success                                              |
| -------------------------------------------------------------- | ---------------- | --- | ---------------------------------------------------- |
| `POST /v2/auth/register`                                       | public           | no  | `202 {status:"accepted"}`                            |
| `POST /v2/auth/verifications/resend`                           | public           | no  | `202 {status:"accepted"}`                            |
| `POST /v2/auth/verifications/complete`                         | public           | no  | `201` session                                        |
| `GET /v2/classes/{classId}/invitations`                        | assigned TA      | no  | `200` invitation page                                |
| `POST /v2/classes/{classId}/invitations`                       | assigned TA      | yes | `201` new / `200` existing active invitation         |
| `POST /v2/classes/{classId}/invitations/{invitationId}/revoke` | assigned TA      | yes | `200` invitation metadata                            |
| `POST /v2/invitations/accept`                                  | verified student | yes | `200 {classId,className,enrolledAt,alreadyEnrolled}` |
| `GET /v2/admin/classes`                                        | admin            | no  | `200` class page                                     |
| `GET /v2/admin/classes/{classId}/tas`                          | admin            | no  | `200` TA page                                        |
| `POST /v2/admin/classes/{classId}/tas`                         | admin            | yes | `201` new / `200` already assigned                   |
| `POST /v2/admin/classes/{classId}/tas/{userId}/remove`         | admin            | yes | `200` removal                                        |

All IDs in paths are canonical UUIDs. A malformed or absent ID is
`400 invalid-request`; a well-formed but inaccessible class is the concealed
`404 resource-not-found`, except where a listed precondition is checked first.

## Evaluation order

Stop at the first failure; a rejected request performs no durable mutation,
token consumption, audit or outbox write.

1. Method/path.
2. Media type and body size.
3. Configured Origin.
4. Closed JSON shape and value bounds.
5. Authentication (`401`) for protected operations.
6. CSRF proof (`403`) for authenticated mutations.
7. Role and current class assignment (`403`, or concealed `404` for another
   class's resources).
8. Durable rate limit (`429` + `Retry-After`).
9. Idempotency replay for keyed operations (same key and fingerprint returns the
   stored status/media type/body; a different fingerprint is `409 conflict`).
10. Domain preconditions (token state, eligibility, capacity, duplicate state).
11. Transactional commit, including its outbox row and audit row.

Authorization is always re-evaluated before replay. Replay records are scoped to
the current actor, operation, resource and key for at least 24 hours.

## Public registration

### `POST /v2/auth/register`

Request: `{"email":"student@example.test"}`.

Responses:

| Status        | Body                      | Meaning                                                                                          |
| ------------- | ------------------------- | ------------------------------------------------------------------------------------------------ |
| `202`         | `{"status":"accepted"}`   | Accepted for processing. The same body is returned for a new, already-pending or existing email. |
| `400`         | problem `invalid-request` | Malformed body or email syntax.                                                                  |
| `403`         | problem `role-required`   | Present but wrong Origin.                                                                        |
| `413` / `415` | problem                   | Body too large / wrong media type.                                                               |
| `429`         | problem `rate-limited`    | Durable limit reached; `Retry-After` in whole seconds.                                           |

A new request creates only a pending verification challenge and one encrypted
outbox message; it creates no `users` row, password or session. For an email
that already belongs to an account, the server returns the same `202` but
writes no challenge and sends no onboarding link, so the endpoint cannot be used
to reset or probe an account. Comparable bounded work is performed on each path.

### `POST /v2/auth/verifications/resend`

Request: `{"email":"student@example.test"}`. Same `202` body, error set and
privacy behavior as registration. A pending registration may accumulate at most
one unexpired challenge per resend; resending does not invalidate earlier
unexpired links. Successful completion consumes all of them.

### `POST /v2/auth/verifications/complete`

Request:

```json
{
  "token": "SYNTHETIC_43_CHARACTER_BASE64URL_TOKEN_PLACEHOLDER",
  "password": "a synthetic onboarding password",
  "displayName": "Synthetic Student"
}
```

Success `201`: the exact login session body —
`{"user":{"id","displayName","role":"student"},"csrfToken","expiresAt"}` — plus
the host-only `HttpOnly` session cookie and current CSRF behavior.

| Status | Problem                    | Meaning                                                                                                              |
| ------ | -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `400`  | `invalid-request`          | Shape/bounds/password policy.                                                                                        |
| `403`  | `role-required`            | Wrong Origin.                                                                                                        |
| `409`  | `verification-unavailable` | Unknown, expired, consumed, revoked, cross-purpose, or the email already has an account. No partial account/session. |
| `429`  | `rate-limited`             | Attempt/token limit.                                                                                                 |

One transaction verifies the digest, rechecks that the normalized email still
has no account, creates the verified student, creates the session, and consumes
every pending verification challenge for that email. Concurrent completion
creates at most one account and one successful session; the other receives the
same safe `409`.

## Assigned-TA class invitations

### Invitation projection

```json
{
  "id": "4d2a…",
  "classId": "8f31…",
  "email": "student@example.test",
  "status": "pending",
  "createdAt": "2026-12-02T10:00:00.000Z",
  "expiresAt": "2026-12-09T10:00:00.000Z",
  "acceptedAt": null,
  "revokedAt": null,
  "delivery": {
    "state": "queued",
    "attempts": 0,
    "lastAttemptAt": null
  }
}
```

`status` is `pending`, `accepted`, `revoked` or `expired` (computed at read
time). `delivery.state` is `queued`, `sending`, `accepted` or `failed`:

- `queued`: awaiting a dispatcher attempt or retry;
- `sending`: a live leased attempt exists;
- `accepted`: the SMTP server returned a 2xx for the message;
- `failed`: retry budget exhausted or a permanent rejection.

No API exposes the raw token, message body, SMTP transcript or recipient
mailbox state. `accepted` is not a claim that the message reached an inbox.

### `GET /v2/classes/{classId}/invitations`

Requires an assigned TA. Query: `limit`, optional `cursor`. Returns
`{"items":[Invitation…],"nextCursor":string|null}` in `createdAt` descending
order, filtered to that class only. Another class's TA gets concealed `404`;
students and admins get `403 role-required`.

### `POST /v2/classes/{classId}/invitations`

Request `{"email":"student@example.test"}`, `Idempotency-Key`, CSRF, Origin.
Creates at most one pending invitation per normalized `(class,email)`.

| Status | Meaning                                                                                               |
| ------ | ----------------------------------------------------------------------------------------------------- |
| `201`  | New invitation and its queued message committed together.                                             |
| `200`  | An active invitation already exists; its metadata is returned and no second token/message is created. |
| `400`  | Invalid email/body/key.                                                                               |
| `403`  | Wrong role (student/admin) or bad CSRF/Origin.                                                        |
| `404`  | Assigned-TA check failed for this class (concealed).                                                  |
| `409`  | `conflict` for idempotency mismatch.                                                                  |
| `429`  | Issue limit reached.                                                                                  |

### `POST /v2/classes/{classId}/invitations/{invitationId}/revoke`

Requires the same class's assigned TA, CSRF, Origin and a key. Returns `200`
with the updated projection (`status:"revoked"`, `revokedAt`). Repeating on an
already revoked invitation returns the same stored result. Unknown invitation or
another class is concealed `404`. Revocation consumes the token but does not
remove an already accepted membership.

### `POST /v2/invitations/accept`

Requires an authenticated **student** (otherwise `401` or `403`). Request
`{"token":"…"}`, CSRF, Origin and a key.

| Status      | Meaning                                                                                                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`       | `{classId,className,enrolledAt,alreadyEnrolled}`; exactly one active membership exists.                                                                                           |
| `400`       | Invalid body/key.                                                                                                                                                                 |
| `401`/`403` | Missing session / non-student role or bad CSRF/Origin.                                                                                                                            |
| `409`       | `invitation-unavailable` for unknown, expired, revoked, consumed by another account, cross-purpose or wrong email; `class-capacity-reached` with `capacity:100` for a full class. |
| `429`       | Acceptance limit.                                                                                                                                                                 |

Acceptance requires the session account's verified normalized email to equal the
invitation's email. A GET request never enrolls. The class row is locked before
the student row; the invitation is consumed and the membership inserted or
reactivated in one transaction. If the same authorized student retries after
success while the membership is still active, the result is `200` with
`alreadyEnrolled:true` and no second membership or audit event; if that
membership was later removed, the old token returns `invitation-unavailable`
and never restores it. Pending invitations reserve no seats, and classes hold at
most 100 active students (TAs excluded), including under concurrent acceptance.

## Administrator TA assignment

All admin endpoints require a current `admin` role; others receive
`403 role-required`. Class IDs outside the database return `404
resource-not-found`.

### `GET /v2/admin/classes`

Returns `{"items":[{"id","name","activeStudentCount","taCount"}],"nextCursor"}`,
paginated and ordered by name then ID. Counts are current; they are not a
gradebook and expose no student identities.

### `GET /v2/admin/classes/{classId}/tas`

Returns `{"items":[{"userId","email","displayName","assignedAt",
"verification":"verified"|"operator"}],"nextCursor"}`. `operator` identifies an
existing provisioned TA account with no real verification timestamp; it is not
a claim that email was verified.

### `POST /v2/admin/classes/{classId}/tas`

Request `{"email":"ta@example.test"}`, CSRF, Origin and a key.

| Status | Meaning                                                                                |
| ------ | -------------------------------------------------------------------------------------- |
| `201`  | New assignment `{userId,classId,role:"ta",assignedAt}`.                                |
| `200`  | Already assigned to this class; same stable projection, no extra audit.                |
| `400`  | Invalid body/key.                                                                      |
| `404`  | Unknown class.                                                                         |
| `409`  | `ta-assignment-rejected` with `reason` below; no role/assignment/session/audit change. |

Eligibility:

- target exists with current `role="student"`;
- target has `email_verified_at` set (accounts already `role="ta"` may be
  assigned without inventing verification);
- target has no student membership (including removed rows), submission,
  counted selection or published grade;
- target is not an administrator or the acting administrator.

`reason` is one of `not-found`, `unverified`, `student-history`,
`not-a-student`, `admin-target`. The assignment transaction locks the class then
the target user, changes the role to `ta`, inserts/reactivates exactly the
requested class membership, revokes all target sessions, and writes one
`ta_assignment_audit` row. No other class is assigned implicitly.

### `POST /v2/admin/classes/{classId}/tas/{userId}/remove`

Requires admin, CSRF, Origin and a key. Returns `200`
`{userId,classId,role:"ta",removedAt}`. Repeating is repeat-safe and returns the
same stored result. The global role stays `ta`; only this class assignment ends.
Access is denied on the next protected request because role/memberships are
re-read server-side; other assignments, decisions and published grades are
unchanged. An unknown user/class or an already-removed assignment is handled by
the same idempotent result only when the original target matches; otherwise it
is `404 resource-not-found`.

## Problems

All problems use the RFC 9457 base members `type`, `title`, `status`, `detail`
and `instance`, with absolute `https://leetkob.example/problems/<type>` URIs and
no storage, credential, token, email-delivery or other-student detail.

| Type                       | Status | Extensions                                 |
| -------------------------- | -----: | ------------------------------------------ |
| `invalid-request`          |    400 | Optional non-sensitive `errors` field list |
| `authentication-required`  |    401 | —                                          |
| `role-required`            |    403 | —                                          |
| `resource-not-found`       |    404 | —                                          |
| `conflict`                 |    409 | `conflictKind` for idempotency mismatch    |
| `verification-unavailable` |    409 | —                                          |
| `invitation-unavailable`   |    409 | —                                          |
| `class-capacity-reached`   |    409 | `capacity` (100)                           |
| `ta-assignment-rejected`   |    409 | `reason`                                   |
| `rate-limited`             |    429 | `Retry-After` header                       |
| `payload-too-large`        |    413 | —                                          |
| `unsupported-media-type`   |    415 | —                                          |
| `unavailable`              |    503 | —                                          |
| `internal-error`           |    500 | —                                          |

Existing PA#3 problem types keep their PA#3 meaning. New types are additive and
do not rename or weaken PA#3/PA#4 types.

## Rate limits (fixed durable windows)

| Operation             | Subject                         | Limit       |
| --------------------- | ------------------------------- | ----------- |
| Register              | normalized email                | 3 / hour    |
| Register              | trusted client                  | 10 / hour   |
| Resend                | normalized email                | 3 / 15 min  |
| Resend                | trusted client                  | 10 / hour   |
| Complete verification | token digest + normalized email | 10 / 15 min |
| Issue invitation      | class                           | 60 / hour   |
| Issue invitation      | TA                              | 120 / hour  |
| Accept invitation     | user                            | 20 / hour   |
| Accept invitation     | token digest                    | 10 / 15 min |
| Assign/remove TA      | admin                           | 60 / hour   |

The client subject uses `RemoteAddr` only. A forwarded address is trusted only
when the peer belongs to a configured trusted-proxy CIDR; arbitrary
`X-Forwarded-For` values never reset a limit. Exhaustion returns `429` with
`Retry-After` in whole seconds and a generic `rate-limited` problem.

## Durable effects and audit

- Registration/resend: pending challenge plus one encrypted outbox row, or no
  rows for an existing account. Never a `users` row.
- Verification completion: exactly one verified student, one session, all
  sibling challenges consumed, one outbox row for the welcome/next-step message
  if the contract later defines one (this release may omit it).
- Invitation issue: exactly one token row, one outbox row and no seat.
- Acceptance: exactly one active membership and token consumption; repeat
  acceptance adds no membership or audit event.
- TA assignment: one audit row `assign`, role change, one active membership,
  target sessions revoked. Removal: one audit row `remove`, membership
  `removed_at`; no role change or grade/publication write.
- No onboarding path writes labs, submissions, findings, decisions, grades or
  publication snapshots. A frozen roster stays unchanged when a student joins
  later.

## Migration and rollback

The implementation must be additive: a nullable `users.email_verified_at`, the
onboarding token/outbox/attempt/audit tables and indexes. Existing accounts keep
`NULL` verification and their passwords/sessions. Initialization must be
repeat-safe. Rollback stops using the routes/dispatcher and reverts the previous
build; additive rows remain and are never truncated as part of rollback.

## Approval

This contract is not approved until the owner records an approval date and any
required changes. No route implementation may start before that approval.

**Approval record:** the project owner approved this contract, its OpenAPI
document and vectors in-session on **December 2, 2026** (issue #83; conversation
reply "Approved"). Approval covers the contract content only. It does not
authorize live SMTP delivery, Azure deployment, paid model/CI execution,
branch-protection changes or coursework submission.
