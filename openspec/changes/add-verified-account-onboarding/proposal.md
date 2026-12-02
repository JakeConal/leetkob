# Proposal

## Why

LeeTKOB currently provisions a fixed set of assessment accounts through an
operator command; the production app cannot register users, verify email,
enroll invited students or let an administrator assign TAs. Add a narrow,
verified onboarding flow without giving public registration TA authority or
changing the existing judging, review and publication boundaries.

## What Changes

- Add email-first student registration and verification. **Proposed technical
  default:** users choose their password when consuming the verification link;
  no active account or session exists before email proof. This prevents an
  attacker from pre-registering another person's email with a known password.
- Deliver verification and class invitation messages through SMTP over
  mandatory TLS, behind an injected delivery port and a bounded durable outbox.
  Development/tests use synthetic mail only, never a real SMTP credential.
  TA access is assigned in-app by an administrator; this release sends no TA
  invitation email.
- Let assigned TAs issue, list and revoke expiring, email-bound, single-use
  class invitations. Only the verified intended student can accept; enforce
  repeat-safe membership and the existing 100-student class limit.
- Let administrators list existing classes and their assigned TAs, assign an
  eligible verified account and revoke an assignment. Preserve the single
  global role: block promotion when student memberships or historical
  participation would turn student access into TA access.
- Add registration/verification/invitation screens, assigned-TA invitation
  management and admin assignment views in the current application shell.
- Preserve existing opaque eight-hour sessions, Argon2id, CSRF protections,
  server-owned authorization and assessment-account behavior. No JWT migration,
  self-service TA role selector, public admin signup or class-creation UI.
- Define an owner-reviewed onboarding API slice and contract vectors before
  exposing handlers. The broad draft v2 registration/session behavior is not
  silently activated or represented as already implemented.

Confirmed by the owner in this conversation: **SMTP**, **email-bound
single-use invitations**, and **single-role accounts**. Token lifetimes,
email-first password setup, outbox mechanics and exact endpoints below are
proposed defaults for contract/design review.

## Capabilities

### New Capabilities

- `identity-and-classes`: Verified student registration, email-bound class
  enrollment and administrator-only TA assignment/revocation. Reuse the
  capability name from the unarchived product-workflow roadmap, but deliver
  only this explicit slice; its JWT, CSV, OAuth and recovery work stays pending.
- `transactional-email`: Purpose-bound, expiring onboarding messages,
  encrypted outbox payloads, strict TLS SMTP delivery, bounded retry and
  secret-free development/test transport.

### Modified Capabilities

None of the three durable main specs changes. Existing publication,
grade ownership, sandbox qualification and required quality gates remain in force.

## Impact

- Go domain/application: extend `internal/access` through narrow onboarding,
  invitation and assignment ports; retain pure rules, injectable clocks,
  token generation and mail boundaries.
- PostgreSQL: additive onboarding schema and initialization after the existing
  `db/001_init.sql`, plus separately applied least-privilege email-dispatcher
  permissions. Preserve all existing users, credentials, sessions and grade
  snapshots; never fabricate historical email verification.
- HTTP: new registration/verification, class-invitation and admin-assignment
  route families. Exact shapes, errors and mutation rules require owner
  approval before implementation.
- Web: small session-scoped client forms inside existing Next.js pages/theme,
  with accessible pending, error, expired-link, capacity and permission states.
- Operations: a separate trusted mail-dispatcher process and operator-owned
  SMTP/encryption configuration. Use standard Go libraries unless a specific
  new runtime dependency is separately approved.
- No Azure deployment, live email send, live credential access, paid/model CI
  execution, branch-protection change or coursework submission is authorized.
  The earlier one-run authorization for release-results PR #82 does not apply.
