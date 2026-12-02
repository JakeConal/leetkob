# Verified onboarding evidence

December 2, 2026. OpenSpec change `add-verified-account-onboarding`
(issue [#83](https://github.com/JakeConal/leetkob/issues/83)). Approved
contract: [`docs/contract/onboarding-api.md`](../contract/onboarding-api.md).

## Implementation

- Email-first student registration: no account or password before email proof;
  24-hour single-purpose verification links; Argon2id at completion.
- Assigned-TA class invitations: seven-day, email-bound, single-use, metadata-only
  projections, duplicate-active reuse, repeat-safe acceptance and 100-student cap.
- Administrator-only TA assignment: verified pristine accounts or existing
  operator TAs; role change, one class membership, session revocation and audit
  in one transaction; removal keeps the global TA role.
- Durable fixed-window rate limits with optional trusted-proxy CIDR handling.
- Encrypted transactional outbox (AES-256-GCM), fenced dispatcher leases,
  bounded retry, mandatory TLS SMTP and a restricted `leetkob_mail` role.
- Web registration, verification, invitation acceptance, TA invitation
  management and admin assignment pages using the existing shell.

## Verification actually run

| Area                | Evidence                                                                                                                                                                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract shape      | `npm run test --workspace @leetkob/api` — 75 tests, including the onboarding contract/vector checks                                                                                                                                                                     |
| Web unit tests      | `npm run test --workspace @leetkob/web` — 31 tests, including invitation parsers and a rendered registration screen                                                                                                                                                     |
| Browser flows       | `node --test scripts/browser/onboarding.test.mjs` — 3/3 against a loopback Next.js server with synthetic API responses: register → verify (fragment token never sent), explicit invitation acceptance, TA issue/revoke and admin assign/remove                          |
| Go domain/HTTP      | `go test ./internal/onboarding ./internal/mail ./internal/httpapi ./db` plus `POSTGRES_URL=... go test ./internal/adapters/postgres`                                                                                                                                    |
| Concurrent creation | Integration test: two simultaneous completions or sibling verification links create one account/session                                                                                                                                                                 |
| Invitations         | Integration tests: duplicate issue, list, accept, repeat acceptance, wrong email, revoked/expired, capacity 100                                                                                                                                                         |
| Admin gate          | Integration tests: verified promotion, student-history/unverified rejection, session revocation, audit, repeat-safe removal                                                                                                                                             |
| Outbox              | Integration tests: claim/fence, stale settlement refused, expired-lease reclaim, retry exhaustion; unit tests for backoff                                                                                                                                               |
| SMTP                | Unit tests: no STARTTLS fails closed, implicit TLS against a plaintext server fails, stalled greeting times out, errors do not contain credential/recipient                                                                                                             |
| Upgrade             | PostgreSQL test: legacy account/session/published grade unchanged after repeated initialization; no fabricated verification                                                                                                                                             |
| End-to-end          | `TestOnboardingEndToEndFlow`: register/verify over HTTP, TA invite, student accept, admin promotion and replay; synthetic mail only                                                                                                                                     |
| Same-key replay     | Invitation issue, accept, revoke, TA assign and remove store actor-scoped responses. The E2E flow repeats accept/revoke with one key and gets the stored response; reusing the accept key with a different token returns `409 conflict`                                 |
| Root lint           | `npm run lint` passed in WSL: ESLint plus `go vet ./...`                                                                                                                                                                                                                |
| Root test           | `npm test` passed evaluation (18 pass, 1 skip), API (75) and web (31) in a space-free copy. The final Go `-race` step needs a C compiler this WSL host lacks; the same packages pass `go test -race` in the Go 1.27.4 Linux/GCC image against the disposable PostgreSQL |
| Repository checks   | ESLint, Prettier, both TypeScript workspaces, production `next build`, Go build/vet, OpenAPI drift for both contracts, secret scan and npm audit                                                                                                                        |

## Limits

- No live SMTP message, Azure deployment, CI run or real credential was used.
  SMTP is configured by the operator with non-committed files.
- The dispatcher's real provider flow is tested against local synthetic SMTP
  servers only; inbox delivery is never claimed.
- Password reset, OAuth, CSV import, per-class roles and TA invitation email
  remain out of scope.
- The deployed PA#3 host is unchanged and runs none of this code.

## Reproduction

```bash
npm ci --ignore-scripts
npm run test --workspace @leetkob/api
npm run test --workspace @leetkob/web
npm run typecheck --workspace @leetkob/web
npm run check:openapi-drift
(cd apps/backend && go test ./internal/onboarding ./internal/mail ./internal/httpapi ./db)
POSTGRES_URL=... go test ./internal/adapters/postgres
```

Browser fixtures need Next.js at a loopback port and the optional Playwright
tooling; see `docs/design/theme.md`.
