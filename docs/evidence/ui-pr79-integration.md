# PR #79 compatibility review and local integration

## Scope and decision

Reviewed PR #79 at `4928475b336a1f384d6f5da1a92e71a389fd3260` against
`main` at `39b5e19` and the current onboarding UI at `7aa5be9`.
The creator chose **Reconcile, keep current theme**.

- Git's trial merge into `main` was clean.
- The trial merge into the onboarding branch conflicted in
  `student-lab.tsx` and `submission-screen.tsx`. The reconciliation preserves
  staff lab previews, administrator submission reads, student-only editing,
  and owner-only published grades.
- PR #79's indigo/dark-editor theme was not adopted. Lab surfaces, controls
  and results use the existing Swiss red/black/white tokens. Display-only
  syntax colors are confined to the white editor.
- The compact navigation now fits the actual role's item count instead of
  assuming three links. Administrator navigation keeps all four links.
- Onboarding, JSON constraint/test imports, API contracts, backend authorization,
  publication rules and model configuration were not changed.

The integrated enhancements include a visible title/deadline, keyboard-accessible
problem tabs, stable tab typography, responsive editor layout, a student
published-grade link, a stacked-layout editor shortcut, syntax display with
synchronized scrolling/line numbers, clear/undo, UTF-8 byte-limit feedback,
and focused inline submission results.

## Verification

Local verification used the current Next.js server at `http://127.0.0.1:31062`
and synthetic accounts/responses only.

- Web unit tests: **46/46 passed**, including new source-display and embedded
  result privacy tests.
- Browser tests: **20/20 passed twice** across student workspace, onboarding,
  published results and publication suites. Coverage includes 320px, 375px,
  768px and 1440px layouts, all three roles, keyboard focus, forced colors,
  admin publication exclusion, grade privacy and cross-tab session clearing.
- Web typecheck, targeted ESLint, production build and Prettier checks passed.
- `npm run security:secrets` passed with no high-confidence patterns found.
- `git diff --check` passed.
- Manual browser inspection used the synthetic local student/admin accounts;
  no actual student submission or publication was performed.

The first broader browser run exposed two stale pre-onboarding fixtures:
student sign-in expected `/live/classes` rather than the approved `/` destination,
and the publication fixture did not supply the current-user TA identity now
required by the role-aware screen. Those fixtures were aligned with the
documented behavior. No grade-privacy or publication-gate assertion was removed
or weakened, and an admin no-publication-action regression was added.

The full root format command could not pass on this Windows checkout:
the root helper cannot locate its pinned Go toolchain (the installed Windows Go
is 1.26.5, not the required 1.27.4). WSL has Go 1.27.4, but running its `gofmt -l .`
reports formatting differences in unchanged Go files. No Go file was modified
for this UI integration, and neither the helper nor formatting rules were changed.

## Merge boundary

At review time PR #79 was open, mergeable into `main`, behind `main`, and
`REVIEW_REQUIRED`. Its existing checks passed, but branch protection requires
an up-to-date branch, the required checks, and one code-owner approval.
No approval was fabricated and no protection was bypassed.

This is local integration evidence, not evidence of a merge into `main`,
new CI results, deployment, live mail, or live model verification.
