# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Students enrolled in programming lab classes need to understand the assignment, write and submit a C++17 solution, track submission outcomes, and read their own released grades and feedback. They can appeal a released result through the existing workflow.
- Assigned teaching assistants (TAs) need to create labs, invite enrolled students, review checker findings and submission evidence, resolve appeals, and deliberately release grades when the lab is eligible.
- Administrators need to manage teaching access, inspect class and lab activity, and observe operational and review evidence without taking over the student's or assigned TA's restricted actions.
- All three signed-in roles are equally important in this redesign. Public visitors also need a clear route into the product and its existing sign-in and onboarding flows.

## Product Purpose

LeeTKOB is a teaching-assistant workflow for checking accepted programming submissions against lab constraints before grades are released. It supports the student-to-TA assessment lifecycle rather than merely providing an online code judge. Success means students understand requirements and their legitimate results, TAs can confidently review findings and release eligible grades, and administrators can supervise the service within their authorized scope.

## Positioning

LeeTKOB combines deterministic C++ judging, hard-rule and semantic checking of lab constraints, assigned-TA decisions, a deliberate publication gate, and an appeals workflow. Model findings support human assessment; they are not a replacement for required TA review or authorization.

## Operating Context

- The production-style web experience lives in the Next.js App Router workspace `apps/web`, with React, TanStack Query, the Go API and PostgreSQL; preserve the existing PA#2 compatibility entry points.
- Public and account routes include `/`, `/labs`, `/live`, `/onboarding/register`, `/onboarding/verify` and `/invitations/accept`.
- The role-specific workspace includes dashboard, classes, class invitations and lab creation, lab details and the student's code editor, submission history and detail, review queues, released results, appeals, publication, TA administration and operations monitoring.
- Local UI regression uses synthetic API responses and the existing Playwright suites under `scripts/browser/`. The PA#6 offline rehearsal runs against a disposable Compose project without a model key.

## Capabilities and Constraints

- The confirmed scope is the entire `apps/web` UI, balancing Student, TA and Administrator. Improve interaction and presentation while preserving the existing API, routes, domain behavior, and authorization contracts. Do not invent new backend capabilities or require runtime dependencies without approval.
- Keep the existing class assignment, enrollment, email verification, signed-identity and session boundaries. Visual role gates are not authorization. Never expose another student's grades, hidden test data, provisional deductions or private review evidence through student-facing projections.
- Preserve lab authoring, JSON test and constraint imports, local draft recovery and conflicts, submission polling, review decisions, appeals and grade-adjustment workflows. Preserve honest loading, empty, error, permission and retry states.
- Publication remains deliberate, assigned-TA-only, after the submission deadline and when the required review and counted-work processing gates pass. Keep the confirmation, idempotency and refresh/retry behavior. Administrators may inspect readiness, but cannot publish or read private student grades.
- Preserve operations data, trace availability, metering and budget boundaries. Never fabricate model, CI, evaluation or deployment evidence. Do not trigger live model calls, destructive migrations or external deployment as part of redesign verification.
- Existing course checkpoints and official evaluation inputs remain protected. Keep the developer workflow, branch protections, API contract tests, isolation controls and required CI checks intact.

## Brand Commitments

- Keep the LeeTKOB product name and truthful existing content. The current visual system is documented in `docs/design/theme.md`; it is evidence of the incumbent implementation, not a binding choice for the replacement look.
- The owner selected **The usual** in Impeccable's visual decision round: a familiar, clean, accessible academic web app with a light cool-neutral foundation, deep navy text and indigo actions. The approved direction sketch is `.impeccable/mocks/decision/canon.html`. The exact shared tokens and implementation acceptance checks remain to be finalized; reference products set the craft bar, not an interface to copy.
- The owner chose GitHub Classroom (historic reference), CodeGrade and Gradescope as quality-bar references. Borrow only transferable clarity in course navigation, code/evidence reading and deliberate assessment; do not reproduce another product's interface, import its capabilities or inherit its permissions.

## Evidence on Hand

- Product purpose and developer entry points: `README.md`, `PA3.md`, `PA4.md`, `PA5.md`.
- Existing UI behavior and boundaries: `docs/design/theme.md`, `apps/web/lib/live/roles.ts`, `apps/web/components/live/live-shell.tsx`, `apps/web/components/live/student-lab.tsx`.
- Existing API contract: `docs/contract/` and `openspec/specs/`.
- Current UI route inventory: `apps/web/app/`; protected and public workflow regression suites: `scripts/browser/`.
- PA#6 evidence and local rehearsal: `openspec/PA6.md`, `plans/pa6-final-demo/` and `scripts/pa6/`. Use existing verified evidence for product facts and label synthetic demonstrations as such.

## Product Principles

- Keep every role's next legitimate task clear without exposing unauthorized information or actions.
- Make assessment states and evidence understandable without conflating provisional findings with finalized grades.
- Make significant irreversible actions deliberate and recoverable from failures where the existing contract permits; never imply success before the server confirms it.
- Preserve uninterrupted coding and review work, including drafts, data density and reliable feedback.
- Ensure consistency across the whole workspace without making distinct roles or workflows indistinguishable.

## Accessibility & Inclusion

- Preserve and improve keyboard navigation, visible focus, accessible names, readable status text, error announcements, and the publication confirmation's focus behavior.
- Support the existing responsive and narrow-screen workflows; verify layout, text readability, touch targets and scrolling without hiding essential controls or evidence.
- Do not convey judgment, result, permission or processing state by color alone. Preserve actual labels and messages. An explicit new accessibility certification has not been established.
