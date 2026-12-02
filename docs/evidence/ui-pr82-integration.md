# PR #82 integration with the current UI

## Review and reconciliation

Combined PR #82 at `e3f1c05fb3d5ce5bcd74813e119b273ce4ab4b02` with the
current onboarding/student-workspace branch at `d8dfa92`.
The creator requested combining this PR with the current work.

- Resolved conflicts in `README.md`, the publication page and the theme guide.
  Preserved onboarding documentation and PR #79's editor/accessibility guidance.
- Replaced `/publication`'s static examples with actual class/lab selectors,
  pagination, server-derived whole-lab readiness and the existing deliberate
  TA Publish boundary.
- Retained the current Swiss theme and shared route styling. No dependency,
  API contract, backend authorization, grade projection or model setting changed.
- Preserved PR #82's publication retry handling: ambiguous failures reuse the
  same attempt key, definite refusals require a new attempt, and confirmed
  publication survives a failed follow-up readiness read.

## Role compatibility

PR #82 originally blocked administrators from the release screen. The current
branch already authorizes read-only administrators to view classes, labs and
review evidence. The integration preserves that approved observer policy:

- Assigned TAs see readiness, review links and the separate Publish confirmation.
- Students see actual class/lab selections and only their own result link. They
  do not request private readiness, read review queues or receive Publish actions.
- Administrators can select every available class/lab and refresh readiness.
  They can open the lab/review evidence, but receive no Publish or confirmation
  controls, even while readiness is loading, and no student grade link.
- Readiness queries retain only whole-lab counts, not queue source/evidence.
  Failed admin refreshes hide stale ready state.
- Completed admin checks are labelled **Readiness checks complete**, not
  published. Copy explicitly says this does not establish publication status.
  No publication actor or timestamp is invented.
- Signed-out users receive sign-in guidance, not release actions.

The imported role regression was adapted to this existing observer contract:
the student prohibition on private reads remains; admin read-only cases now
explicitly cover loading, failure, refreshed readiness, class changes and 320px
layout. Every fixture publication handler asserts the caller is a TA.
The onboarding suite now checks the new student owner-result route rather than
the old static page's wrong-role panel. Its student private-read and mutation
exclusions remain asserted.

## Local verification

Used the existing Next.js server at `http://127.0.0.1:31062`.
Browser publication operations used intercepted synthetic responses only.

- Web unit tests: **48/48 passed**.
- Combined browser suite: **40/40 passed twice** across release results, the student
  workspace, onboarding, owner-grade privacy and TA publication.
- Web typecheck, targeted ESLint, full Prettier check and production web build passed.
- `git diff --check` passed.
- `npm run security:secrets` passed with no high-confidence patterns found.
  The initial five-minute attempt timed out; the longer-limit rerun completed.
- New unit checks cover read-only gate rendering and terminal already-published
  responses without fabricated metadata.
- New browser checks also cover HTTP 503 and malformed success responses:
  neither claims success, and retry retains the same publication key.
- Manual real-local-API inspection confirmed student owner-result links and
  administrator class/lab/readiness access. No actual Publish, student
  submission, mail dispatch or live model request was made for these checks.

This does not claim the full root suite: the existing Windows/root Go-toolchain
and checkout-format limitations are recorded in
[`ui-pr79-integration.md`](ui-pr79-integration.md).
No check, fixture safety boundary, evaluation label or branch protection
was disabled or relaxed.

## Delivery boundary

This integrates the feature branch into the current work; it does not merge
PR #82 into `main` or deploy it. Its original CI/evidence is historical, not
proof of new combined CI results. Required reviews and protected checks
remain authoritative.
