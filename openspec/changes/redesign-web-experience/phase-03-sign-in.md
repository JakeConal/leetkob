# Phase 3.3 - sign-in and account panel

## Scope and design

Starting checkout: `c0a2edf545feb6833a173a0c185c7348109bdffd` on `codex/redesign-web-experience`, with the owner's Phase 2 90/90 browser report and uncommitted Phase 3.1-3.2 work. Impeccable **Operate**, layout and harden guidance retain the approved **The usual** world. The recorded surface brief is `apps/web/.impeccable/surfaces/app-live-page-tsx.md`.

- `/live` uses one focused card, native labelled controls, an explicit password toggle, a clear primary action and genuine registration navigation. A confirmed session shows the full wrapping display name, role, dashboard link and switch action. The named `account-card` transition and registration's incumbent styling remain intact.
- `SignInForm` owns the existing session-scoped current-user read, authentication callback, logout, and dashboard redirect. `SignInView` owns transient credentials and presentation. `signInState` projects only safe display identity and flags; the view remounts when the session scope changes. Neither credentials nor stale identity appear during initial checking or sign-out. The no-CSRF entry path and explicit recovery of transient session failures remain supported.
- `signInFailure` provides controlled credential, throttling, connection and unavailable messages without arbitrary problem-detail reflection. Only validated positive integer retry seconds enter the throttling message. Disable form controls and prevent repeated submissions in flight, conceal the password on submission, clear it after each response and retain the email for correction. Give keyboard focus back to Password after failure, the next usable action after explicit retry, and Email after switching accounts. The form does not log or persist attempted passwords.
- No new authentication endpoint, authorization rule, CSRF/session contract, registration behavior, backend, runtime dependency, shared token or real model request. Design remains scoped to sign-in and reuses shared actions, fields, feedback and loading components. No private data or real credentials were used in fixtures or captures.

## Recorded verification

| Check | Result |
| --- | --- |
| Web unit tests | 135/135 passed, including six new safe-feedback/state cases. |
| TypeScript and ESLint | Passed for web workspace and new browser test. |
| Production build | Passed in isolated source copy with a non-live API origin; owner `.next` not modified. |
| Chromium component fixture | 11 hydrated scenarios passed using actual components, compiled CSS and synthetic callback/session props. 1440, 768, 390 and 320 CSS px; 320px at 200% root font size (text scale, not full browser zoom), forced colors, reduced motion, long TA name, Administrator account, checking, closing and retry. Checked horizontal overflow, target height and font size, tab order, password visibility, pending/deduplication, safe credential rejection, reset and recovery focus. Desktop, narrow and error captures were visually inspected. |
| Impeccable layout | Independent source assessment before implementation; scoped layout detector returned `[]` before and after. `measure align` and `shot` were blocked by Windows loopback websocket permission error 10013. No mechanical findings are not proof of visual quality. |
| Integrated browser | Two additional `/live` tests exercise mocked API responses, duplicate submission, credential handling, valid redirect, session retry, current identity and account switch/CSRF. Both stopped at navigation with `ERR_NETWORK_ACCESS_DENIED`; no integrated assertions executed. Owner must run the full fresh production suite, expected 94 cases. |
| Official evaluation | 128 pinned files verified. Existing browser tests, official inputs, API contracts, backend, and CI workflows remain unchanged. |

Finish disposition: **fix / integrated verification pending**. Component fixtures establish local layout and UI interaction, not live-route authentication/session, Next transitions, or deployment. Do not close task 3.3, earlier Phase 3 tasks, or the historical baseline until their remaining gates have actual evidence.

## Owner commit handoff

Two meaningful Phase 3.3 groups: implementation and supporting tests/evidence. Previous Phase 3.1 landing and 3.2 catalog implementation/tests can each be one independently reviewable commit, then commit the sign-in implementation and combined supporting tests and shared records. Group or split further only when the actual change warrants it. Do not stage generated `apps/web/next-env.d.ts`, unrelated `red-team-code/`, or ignored `.local-dev/` fixtures/CI helper. No commit, push, PR or deployment was performed.

## Owner-confirmed integration pass

The owner reports 94/94 browser tests passing after the catalog typography fixture correction, including the two added sign-in cases. The observed feature checkout is `1ebba1199dea0dc33c9cb402a36d1cf4a307689a`, with 77 commits beyond `main`. Together with the earlier unit, build and component evidence, this closes task 3.3. No independently verified running-server SHA or CI result is inferred. The Phase 3.4 registration and verification changes are separate and require a fresh rerun.
