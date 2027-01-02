# Phase 3.5 - invitation acceptance

## Scope and design

Starting checkout: `31a5001f903cfb17a4a90934d03a2d711283cc66` on `codex/redesign-web-experience` (81 commits beyond `main`). The owner reports 97/97 integrated browser tests after the Phase 3.4 exact-label follow-up; this closes 3.4 without independently verifying the server SHA. Phase 3.1's visual palette discrepancy and historical baseline 1.2 remain open. Impeccable context identified the approved **The usual** world and **Operate** mode. The surface brief is `apps/web/.impeccable/surfaces/app-invitations-accept-page-tsx.md`.

- The account-task frame shares the bounded verification panel and responsive tokenized controls. The entry panel explains the separate sign-in and explicit membership actions. The Join view shows only the confirmed student's display name and role. A real account-switch link leads to the existing sign-in screen and explains that the original invitation must be reopened. TA/Admin receive a role-appropriate recovery action, not a Join control.
- `InvitationSignInView` owns transient credentials, uses the existing generic sign-in feedback, guards duplicate submissions, conceals and clears the attempted password, and retains the email for correction. Its toggle is separately labelled and constrained to one line. The actual token is retained only in the existing fragment adapter, stripped from the URL, posted only in the established request body and not passed to the presentation view.
- `InvitationSession` scopes attempt state to the existing session-cache epoch and confirmed user ID. Unconfirmed identity cannot render Join or a receipt. Joining requires an explicit click, a confirmed student and the existing CSRF/key-bearing request. A pending attempt cannot be repeated. Known refusals present controlled recovery; wrong/expired/unavailable invitations are not distinguished. Service, transport and malformed-receipt failures retain the same retry key and do not assert membership. A parsed success response alone enables the receipt and Classes link; already-enrolled is distinct from a new membership.
- No change to endpoints, server authorization, token lifetime, membership/capacity policy, account-switch mechanism, dependencies, model calls, or existing regression assertions.

## Recorded verification

| Check | Result |
| --- | --- |
| Web unit tests | 146/146 passed (five additional cases). |
| TypeScript / ESLint | Pass for web source and new test. |
| Production build | Isolated source-copy Next production build completed using a non-live API origin; owner's build untouched. |
| Hydrated Chromium components | 16/16 passed on final component revision, with actual views, workspace shell, account frame, compiled route CSS and synthetic request callbacks. 1440/768/390/320 CSS px, 320px at 200% root font size (text scaling, not zoom), forced colors and reduced motion. Checked responsive overflow/touch sizes, long names/titles, keyboard, duplicate login, credential rejection/concealment/clearing, explicit Join, pending, ambiguous outcome, generic refusal, successful and already-active membership, staff and missing/opening recovery. Desktop and narrow screenshots inspected; corrected password-toggle wrapping and redundant receipt copy, then reran the scenarios. Also reran all 15 Phase 3.4 onboarding component scenarios against the new shared CSS (15/15 passed). |
| Impeccable | Scoped layout detector returned no findings. Direct `measure align` and `shot` failed at the restricted Chromium loopback websocket (Windows error 10013); local synthetic component captures are not live-route proof. |
| Integrated browser | Four new tests in `scripts/browser/invitation-acceptance.test.mjs` cover no implicit enrollment, sign-in and explicit token/CSRF/key POST, malformed/reload and generic wrong-account recovery, TA/Admin denial, ambiguous same-key retry and cross-tab session change with in-flight receipt. Initial run stopped in all four at navigation with `ERR_NETWORK_ACCESS_DENIED`; no assertions executed. The owner must rerun the fresh full suite, expected 101 cases. |
| Official input integrity | 128 pinned files verified. Existing browser tests, official cases, API contracts, backend, workflows and dependencies remain unchanged. |

Finish disposition: **fix / integrated verification pending**. Component tests use synthetic callbacks rather than real Next route navigation or server identity. Do not claim integrated, CI or real deployment evidence. Keep task 3.5 open for owner browser verification. Proposed three meaningful commits: implementation, new tests, and design/OpenSpec/AI records including route brief. No commit, push, PR, paid model request or deployment created by Codex. Exclude generated `next-env.d.ts`, unrelated `red-team-code/` and private `.local-dev/` fixtures and CI runner.

## Follow-up: owner-confirmed integration pass (2027-01-02)

The owner reports 101/101 integrated browser tests passing, with zero failures, cancellations, skips or todo cases, in 147760.0109 ms. Inspected branch `codex/redesign-web-experience` at `dec33d79291f17f12c74ddecec69e1fa31bebd95` (84 commits beyond `main`), containing all three proposed implementation, tests and documentation commits. The owner-supplied result is not independently tied to the running server SHA or a CI job. This closes task 3.5 in combination with the prior component, build and source-integrity evidence. Phase 3.1 visual palette reconciliation and historical baseline 1.2 remain open; the report does not cover future Phase 4 work.
