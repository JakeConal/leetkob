# Design

## Context

See `proposal.md` for motivation. Current facts that constrain the design:

- The HTTP contract currently exposes only `login`, `me`, `logout`,
  `classes`, lab authoring/reads, submissions and reviews. There is no
  registration, verification, invitation or admin route.
- `users` has one global `role` and no verification column. Sessions are opaque,
  eight-hour, DB-backed and re-read the current role/memberships per request.
- `memberships` keeps historical rows with `removed_at`; active membership is
  `removed_at IS NULL`. `ProvisionAccounts`/`ApplyAssessment` intentionally
  never reactivate a removed membership.
- `auth_rate_limits` already provides durable windowed counters but counts only
  login failures, keyed by a caller-derived client host.
- PostgreSQL is initialized by the embedded `db/001_init.sql`; operator grants
  live separately in `db/002_worker_permissions.sql`. No mail service,
  verification table, outbox, admin routes or web onboarding screens exist.
- The built-in `net/smtp` client can speak SMTP but has no context-aware read
  deadlines; the design must add explicit deadlines and mandatory TLS.
- Deployed Azure accounts were operator-provisioned and have no real email
  proof. Nothing in this change may backfill a false verification timestamp.

## Goals / Non-Goals

**Goals**

- Email-first student registration where the email owner chooses the password.
- Verified, email-bound, single-use class invitations with an honest delivery
  state and transactional outbox.
- Admin-only TA assignment/removal under the existing single-role model with
  current authorization rechecked on every request.
- Additive, restart-safe schema; deterministic lock order; least-privilege mail
  dispatcher; no live credential in code, tests, logs or archives.
- Focused, accessible web flows in the existing shell and theme.

**Non-Goals**

- Per-class roles, class creation UI, CSV import, invitation codes shared by an
  entire class, Google/OAuth, password reset, email change, JWT/refresh tokens,
  admin self-registration, bulk mail, marketing or delivery webhooks.
- Reopening/applying comments/labs, or changing judging, sampling, publication,
  sandbox, evaluation or CI rules.
- Backfilling verification for existing synthetic accounts.

## Decisions

### 1. Separate, owner-reviewed onboarding contract

Add `docs/contract/onboarding-api.md` plus machine-readable vectors before
handlers. It is an additive `/v2` family that references the PA#3 session,
CSRF, Origin, problem-media-type and no-store rules instead of restating them.
The broad draft at `docs/contract/v2/` stays a draft; its registration/session
JWT behavior is not activated. Stable vector IDs cover role forgery, generic
responses, expiry boundaries, cross-purpose tokens, capacity and concurrency,
promotion eligibility, assignment removal, replay, rate limits and mail states.

Why: `AGENTS.md` requires reviewed contracts and contract tests first. A new
document also prevents silently changing the assessed PA#3 problem catalog.

### 2. Email-first registration, password chosen at verification

Flow:

```text
POST /v2/auth/register {email, displayName?}        -> 202 generic, no account
        |
        +-- verification challenge (24h, purpose "account-verification")
        |
        v
email link  /onboarding/verify#token=<raw>          (fragment never sent to server)
        |
POST /v2/auth/verifications/complete                 -> 201 session + CSRF
     {token, password, displayName?}
```

- `register` stores nothing in `users`; it creates a pending registration
  challenge keyed by normalized email plus the verification outbox row.
- `verifications/complete` in one transaction verifies the digest, locks the
  email scope, rechecks that no account is known, hashes the password with the
  existing bounded Argon2id parameters and inserts `users.role='student'`,
  `email_verified_at=now` and the verification session. It then consumes every
  outstanding verification challenge for that email.
- Password policy: 12–128 characters, no composition quotas, no trimming,
  compared as a whole, rejected if equal to the email. The contract documents
  it and the UI explains it.
- Resend does not invalidate earlier unexpired links; the first successful
  completion consumes them all, and completion never touches an existing
  account's password.
- Registration/resend return the same generic `202` for new, pending and
  existing addresses, and perform comparable durable work so response timing
  does not reveal account state.

Alternatives rejected: password at request time (an attacker can pre-register a
victim's email and later reset it), creating an unverified account (adds a
second session/authorization state everywhere), and revealing "email already
used" (account enumeration).

### 3. Purpose-scoped token rows with digests, independent of sessions

Add a single `onboarding_tokens` table for verification and invitation links:
hex/id, purpose (`account-verification`, `class-invitation`), normalized
recipient email, optional class and inviter, SHA-256 digest of a 32-byte
base64url token, expiry, consumed/revoked timestamps, attempt counter and
created time. Unique indexes enforce the digest and one open token per
(email,purpose) where applicable. Tokens are never stored raw and never become
session cookies.

Links put the token in the URL **fragment** so browsers do not send it in the
HTTP request, access logs or `Referer`. Client code strips the fragment before
any exchange and posts the token in the request body. Pages set
`Referrer-Policy: no-referrer` and `Cache-Control: no-store`.

### 4. Single global role with a defined promotion eligibility gate

`users.role` remains the only role. An admin assigns a TA to a class, which
updates `role='ta'` and adds an active membership; promotion additionally:

- requires an admin identity and a target that currently has `role='student'`;
- requires `email_verified_at IS NOT NULL`, except for accounts already
  `role='ta'` (operator-provisioned TAs may be assigned without invented proof);
- rejects targets with any student membership (active or removed), any
  submission, counted selection or published grade, because changing the global
  role would reinterpret that student data as TA access;
- rejects target admins and self-conversion;
- revokes the target's sessions and writes an audit row in the same transaction;
- assigns exactly the requested class (no implicit other classes).

Removing one assignment sets `removed_at` on that membership only; the global TA
role and other assignments remain. Re-adding sets a new active membership row
(same row is reactivated only by an explicit admin assignment, never by an old
invitation). This keeps current access semantics and avoids a per-class role
migration. The limitation—someone cannot be a student in one class and a TA in
another—is recorded and tested.

Alternatives rejected: auto-demoting to student when the last assignment is
removed (could strand an account and invalidate UI expectations) and per-class
roles (a much larger authorization/schema change already chosen against).

### 5. Deterministic locks and transactional capacity

All onboarding transactions take locks in the order **class row → affected user
row → token/outbox row**. Invitation acceptance locks the class, counts active
students (`memberships.removed_at IS NULL AND role/student semantics`), rechecks
the token, then inserts/reactivates the membership and consumes the token in one
transaction. Assignment and enrollment also take the target user row so the
concurrent promo/enrollment case has one winner. The 100-student limit excludes
TAs and is enforced under the class lock, not by invitation counts.

`SELECT ... FOR UPDATE` on `classes` serializes capacity; tests cover 99+race,
same-student repeat, removed membership, and a token revoked during acceptance.
Deadlock risk is controlled by the fixed order and bounded statements.

### 6. Additive schema and legacy compatibility

New additive objects in `db/001_init.sql` (idempotent, no destructive change):

- `users.email_verified_at timestamptz NULL`;
- `onboarding_tokens`;
- `email_outbox` and `email_delivery_attempts`;
- `ta_assignment_audit`;
- indexes for normalized email/purpose, expiry, outbox leasing;
- `auth_rate_limits` reuse with new buckets; no schema change needed.

Existing accounts keep `email_verified_at = NULL` and continue to log in. No
backfill, no forced re-verification, no password reset. Existing published
grades and rosters are untouched: enrollment only adds memberships and never
writes grade/publication rows. Initialization remains safe to run repeatedly and
the SQL structural test rejects destructive statements.

### 7. SMTP dispatcher: encrypted outbox, fenced lease, no credentials in handlers

The API writes the rendered text/HTML body, recipient and a random message ID to
`email_outbox` in the same transaction as the account/invitation. Bodies and
links are encrypted with AES-256-GCM under a key read by the dispatcher only
(`ONBOARDING_MAIL_KEY_FILE`, 32 random bytes, mode 0400). Rows store key ID,
nonce/ciphertext and category metadata; they never store the raw token.

A separate `cmd/mail-dispatcher` process claims rows with
`FOR UPDATE SKIP LOCKED` + lease/fence, decrypts, sends, and records an attempt.
Production configuration uses explicit SMTP host/port, implicit TLS or required
STARTTLS, a username/password from an operator file (not an environment dump
visible broadly), a from-address and a configured absolute origin. TLS uses the
system roots and the configured host name; no `InsecureSkipVerify`. The
dispatcher alone receives `leetkob_mail` grants (select payload columns, update
lease/state, insert attempts) and no user/invitation/submission access.

Retry: exponential backoff with jitter, at most 8 attempts / 24 hours, terminal
`failed`. States: `queued → sending (leased) → accepted (SMTP 2xx) | retryable
failed | terminal failed`. The UI says "queued", "accepted by the mail server"
or "delivery failed"; it never says "delivered" because SMTP acceptance is not
mailbox delivery. Startup without valid mail config refuses to run and says so
without secrets; the API still validates and queues nothing if its own outbox
encryption key is absent (fail closed, no plaintext fallback).

Why not send SMTP inside the request: request timeouts, provider outages,
retries after commit, and credentials would live in every API instance. Why
encrypt at rest: the DB backup/host read must not reveal live links or bodies.

### 8. Client-address trust for rate limits

Reuse `auth_rate_limits` with new buckets: registration email, registration
client, verification email, invitation issue (TA/class), acceptance (user) and
admin assignment (admin). Windows and limits are contract values with
`Retry-After`. The client identity comes from `RemoteAddr` only; an
`X-Forwarded-For` value is used only when the peer is in an explicitly
configured trusted-proxy CIDR (single-hop policy), never from an arbitrary
header. Without a configured proxy, all loopback Caddy requests share the same
bucket by design; the deployment doc must set the proxy trust (or rely on
per-email limits) and tests prove spoofed headers are ignored.

### 9. Admin and TA screens in the existing shell

- `/onboarding/register` and `/onboarding/verify` are public client forms with
  pending/expired/generic states; verification completes into the normal
  session store and clears protected caches exactly like login.
- `/invitations/accept` (fragment token) requires the intended verified student:
  offer sign-in/registration when signed out, then explicit acceptance. It never
  auto-accepts on GET, page load or link preview.
- `/live/classes/[classId]/invitations` is visible only to an assigned TA:
  issue, list metadata, delivery state, revoke; capacity and expired states.
- `/admin/classes` is admin-only: class/TAs list, account lookup by email,
  assign/remove with confirmation and audit note; no class creation.
- Reuse `live-shell`, TanStack Query scoped caches, existing form controls and
  the Swiss theme; no new UI dependency. Private tokens stay in memory, and
  session changes unmount private screens.

### 10. Proposed endpoints (owner approval before implementation)

```text
POST   /v2/auth/register                         public, Origin, generic 202
POST   /v2/auth/verifications/resend             public, Origin, generic 202
POST   /v2/auth/verifications/complete           public, Origin -> 201 session
GET    /v2/classes/{classId}/invitations         assigned TA, metadata+state
POST   /v2/classes/{classId}/invitations         assigned TA, CSRF, Idempotency-Key
POST   /v2/classes/{id}/invitations/{invId}/revoke  assigned TA, CSRF
POST   /v2/invitations/accept                    verified student, CSRF, Idempotency-Key
GET    /v2/admin/classes                         admin
GET    /v2/admin/classes/{id}/tas                admin
POST   /v2/admin/classes/{id}/tas                admin, CSRF, Idempotency-Key {email}
POST   /v2/admin/classes/{id}/tas/{userId}/remove  admin, CSRF, Idempotency-Key
```

Role errors use the existing `role-required` (PA#3) vocabulary; inaccessible
class IDs are concealed as resource-not-found. Assignment-by-email avoids
exposing an admin user directory; ambiguous or ineligible emails return one safe
conflict. All mutation replays are scoped to the authorized actor and current
authorization is checked before replay. Exact request/response members, bounds
and problem types are fixed in the contract artifacts and vectors.

## Risks / Trade-offs

- **SMTP deliverability and provider rejection** → honest `accepted`/`failed`
  states, bounded retry, operator-visible failure counts; users can request a new
  verification or the TA can revoke/reissue. No promise of inbox delivery.
- **Account enumeration through timing/behavior** → identical generic responses,
  comparable pending work, per-email and per-client limits; tests compare bodies
  and run the new/used paths.
- **Link leakage in chat/forwards** → tokens are single-purpose, expire,
  fragment-only in URLs, no-referrer, single-use, and email-bound for invitations;
  verification tokens bind only to their email.
- **Registration squatting on another person's email** → no password is chosen
  until proof; an attacker's registration cannot lock out the owner, and existing
  accounts are never modified by the flow.
- **Database/host read exposes mail content** → AES-GCM at rest with an
  operator-held key; tokens only as digests; logs redacted. Key rotation requires
  draining the outbox while the old key is retained; documented as operator work.
- **Global-role conflict** → explicit eligibility gate and audit; cannot promote
  anyone with student history. This blocks a legitimate hybrid TA/student case,
  which remains a follow-up rather than an implicit privilege change.
- **Capacity races** → class-row lock + count; repeat acceptance is idempotent;
  invitations never reserve seats.
- **Proxy header spoofing** → forwarded address used only behind configured
  trusted CIDRs; per-email limits still apply when the proxy is unconfigured.
- **Stale sessions after promotion/removal** → sessions are revoked on promotion;
  removal is enforced by current membership reads on every request. Any cached
  client screen is unmounted/refetched, and the server remains authoritative.
- **Operator bootstrap** → the first admin is still created by an operator; no
  public admin path. Existing synthetic accounts stay unverified to avoid false
  evidence.

## Migration Plan

1. Land the owner-approved contract and vectors first, then additive SQL and
   access/onboarding unit + PostgreSQL tests using synthetic mail and keys.
2. Deploy the schema additively (API initialization), operator applies the
   `leetkob_mail` grants, and the operator configures the SMTP/key files outside
   the repository. No existing account/session/grade is rewritten.
3. Enable the API routes and web screens behind normal review; the dispatcher is
   started separately and can be stopped without invalidating accounts or
   invitations. If SMTP is misconfigured it fails closed and outbox rows remain.
4. Rollback: stop/disable the dispatcher and revert to the previous API build;
   additive tables and the nullable verification column can remain. Do not drop
   tables, truncate outbox/intent rows or clear applied rate-limit windows.
5. Verification of the upgrade: repeat initialization, login with legacy
   credentials, published grades byte-equivalent, no fabricated verification
   timestamps, and no live mail sent by tests or local flows.

## Open Questions

- Which real SMTP provider/domain will the owner use? This affects deliverability
  and sender identity, not the design; it must be configured externally.

Resolved scope: this release sends only verification and class-invitation mail.
TA access is assigned by an administrator to an existing verified account, so no
TA invitation token or email is implemented. A later change may add it without
altering this change's account/class behavior.
