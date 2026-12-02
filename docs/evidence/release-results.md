# Functional Release results page

> This records PR #82's original implementation and verification. Its integration
> into the current onboarding/student-workspace branch retains the newer
> administrator read-only observer policy rather than the original admin block.
> See [combined integration evidence](ui-pr82-integration.md) for the current
> role behavior and checks; historical results below are not new-run evidence.

December 2, 2026. Follow-up to OpenSpec `implement-pa4-trust-gates`,
issue #51 task 6.1. Based on `main` at `a103dab`, not the older dirty PA#3
checkout. Existing publication policy, HTTP contracts, immutable grade
snapshots and student result view are reused unchanged.

## Changes and boundaries

- `/publication` now loads the current user's classes and paginated lab list,
  rather than the hard-coded example lab and reviews.
- An assigned TA selects a lab, sees its deadline and server-derived whole-lab
  processing/review counts, opens its private review queue, refreshes readiness
  and uses the shared two-step Publish confirmation.
- A student gets only a link to their own published result. Admins and signed-out
  visitors receive no private review requests or publication controls.
- Readiness queries keep counts only, not sources/evidence. Selection and session
  changes unmount the old controls. A missing, loading or failed readiness read
  never enables publication.
- The server still authorizes and evaluates every POST; client readiness is
  advisory. No automatic Publish, unpublish or per-student release was added.
- An ambiguous transport/5xx/invalid-response failure retains its idempotency
  key. A definite HTTP refusal resets the attempt; later deliberate publication
  reevaluates with a new key. Already-published responses become a terminal
  status without fabricating actor/time metadata.
- There is no existing TA publication-status GET. After navigating away/reloading,
  prior publication is discovered only when a deliberate POST returns
  `lab-already-published`; loading the page never sends a mutation to probe it.
  No new API contract or dependency was introduced for this follow-up.

## Requirement / risk / test design

Expectations come from the publication/review specification, not production
helper outputs. Browser fixtures run only against a loopback Next.js server
and intercept `/v2` with synthetic responses; they are not deployed evidence.

| Requirement / risk                      | Input/state                                                            | Observable expectation / defect detected                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Real data, not a static preview         | Assigned TA, two classes; paginated labs                               | Actual selectors/titles and later pages available; no example data or POST on load                            |
| All blockers, independent of pagination | Empty items, nonzero whole-lab pending count and unfinished processing | Publish disabled; queue length cannot substitute for whole-lab readiness                                      |
| Deadline guard                          | Zero pending work, future or invalid deadline                          | Publish remains disabled; no POST                                                                             |
| Deliberate irreversible action          | Ready lab, 320px, keyboard                                             | Cancel/Escape sends nothing; separate confirmation sends exactly one empty-body CSRF/key-protected POST       |
| Selection isolation                     | Confirmation open; switch class, or old readiness read delayed         | Old confirmation disappears; only selected lab can publish; late results cannot enable another lab            |
| Server remains authoritative            | Initially ready, POST returns reviews-pending                          | Refusal displayed, queue refreshed, Publish disabled with new count                                           |
| Read failure                            | Previously ready, refresh fails                                        | No actionable Publish remains; stale successful data cannot enable it                                         |
| Retry semantics                         | Connection lost; or definite refusal later resolved                    | Connection retry reuses key; deliberate post-refusal retry uses a new key                                     |
| Prior publication                       | Server returns lab-already-published                                   | Terminal already-released state; no further publish control                                                   |
| Role/session privacy                    | Student, admin, logout and return                                      | No private queue requests; student owner-result link only; no previous readiness or confirmation after logout |
| Empty states                            | No classes or no labs                                                  | Honest empty state, no fake progress or private queue requests                                                |

## Actual verification

- Added the browser regression before implementation. On the original static
  page, `release page loads real class/lab selectors, not example data` failed
  at the missing Class selector, with the old “Workflow preview” and
  “PA#2 Quality Gate” visible. The same regression passed after replacement.
- Existing TA-publish and owner-result browser suites remain unchanged.
- The combined release-page/TA-publish/owner-result suite passed **22/22 tests
  twice** against the built production Next.js app, including a failed
  post-publication refresh that must not erase the already-confirmed success.
- Production build (`npm run build`), TypeScript checks for both workspaces,
  repository ESLint, 28 web unit tests and 72 API tests passed.
- Go `internal/publication`, `internal/httpapi` and `internal/adapters/postgres`
  tests passed with `-race -count=1` against a dedicated PostgreSQL 18 container
  bound only to `127.0.0.1:5546`. This includes real HTTP/transaction/rollback,
  readiness, authorization and grade-visibility tests.
- Real local browser walkthrough used the built Next.js app on port 31062,
  Go API on port 8182 and the disposable database above. Accounts were
  provisioned with synthetic local-only passwords. Two synthetic labs were
  created through the normal API: one closed and one still open. Both student
  grade reads returned 404 before publication. The open lab stayed disabled;
  the closed lab published after the separate confirmation. Signing in as its
  enrolled student through `/publication` → “View my result” showed `0.00`,
  formula grade `0.00` and no deductions, as required for no submission.
  No worker, submitted-code execution or model call was needed for this
  no-submission publication check. This is **local**, not Azure evidence.
- Repository format check, secret scan and npm audit passed (zero npm
  vulnerabilities). Go vet/build passed. The OpenAPI drift check passed in a
  Linux container mounted at `/repo`.
- Full root verification is not claimed: Windows root drift/evaluation scripts
  have existing URL-to-path issues (drive prefix/percent-encoded spaces).
  The WSL race command initially lacked a C compiler; it was rerun successfully
  in the existing Go 1.27.4 Linux image with GCC, the same source mounted
  read-only and the disposable database above. No test, fixture, toolchain
  requirement or safety control was relaxed to conceal an environment failure.

Repeat browser fixtures using the optional external Playwright setup in
[`docs/design/theme.md`](../design/theme.md):

```bash
node --test scripts/browser/release-results.test.mjs \
  scripts/browser/ta-publish.test.mjs scripts/browser/published-result.test.mjs
```

`TA_PUBLISH_TEST_ORIGIN` can select another **loopback** Next.js port.
No real model run, protected-check change, Azure deployment, tag or coursework
submission is authorized or claimed by this change.
