# Phase 3.4 - registration and email verification

## Scope and design

Starting checkout: `1ebba1199dea0dc33c9cb402a36d1cf4a307689a` on `codex/redesign-web-experience` (77 commits beyond `main`). The owner reported 94/94 browser tests passing after the Phase 3.2 fixture correction. Prior catalog and sign-in integration gates are closed; landing navigation/transition is owner-confirmed, while its documented visual palette discrepancy and historical baseline still require separate review. Impeccable **Operate** and harden guidance retain the approved **The usual** world. Recorded briefs: `apps/web/.impeccable/surfaces/app-onboarding-register-page-tsx.md` and `app-onboarding-verify-page-tsx.md` in the same directory.

- `/onboarding/register` shares the compact account card and named sign-in transition, truthful student/TA explanation, and native email control. `RegistrationView` owns transient input and the accepted-address snapshot; the existing `RegisterForm` adapter owns callbacks to register and resend. Lock all request controls while in flight, use the accepted address for resend, keep neutral eligible-address guidance, and restore focus after acceptance, resend, or explicit address correction. A 202 response is never proof of existence or mail delivery.
- `/onboarding/verify` retains the existing workspace shell and routes, and uses a bounded tokenized form or recovery region. `VerifyForm` continues to own one-use fragment consumption/stripping, the POST token, session acceptance and `/live/classes` redirect; `VerificationView` receives only the completion callback. Native name and password bounds, labelled Show/Hide control, duplicate submission guard, disabled pending controls, concealment and clearing of attempted passwords, retained display name and recovery focus support correction. A contracted 409 unavailable link removes credential fields and exposes real registration/sign-in recovery. Ambiguous outcomes do not assert success and offer sign-in.
- `onboardingFailure` produces controlled validation, throttling, transport, and link availability messages without reflecting server problem details; only valid positive integer retry seconds are surfaced. No new data persistence, credentials in fixtures beyond explicitly synthetic values, real model request, or API/backend/authorization/dependency change. Shared registration and verification adapters retain the original endpoint calls; invitation, class and admin behavior is not migrated in this task. Existing tests are unchanged.

## Recorded verification

| Check | Result |
| --- | --- |
| Web unit tests | 141/141 passed (six new safe-feedback and native form cases). |
| TypeScript and ESLint | Pass for web workspace and new browser test. |
| Production build | Isolated source-copy Next production build passed with a non-live API origin; owner's `.next` untouched. |
| Hydrated Chromium components | 15/15 passed using actual registration/verification views, account and workspace shells, compiled route CSS and synthetic request callbacks. 1440/768/390/320 CSS px, 320px at 200% root font size (text scale, not browser zoom), forced colors, reduced motion. Checked overflow, target size, keyboard order, pending/deduplicated requests, generic errors, corrected email and resend address, password concealment/clearing, unavailable link, ambiguous/success callback and focus. Missing-link and opening views also checked. Inspected desktop and narrow initial, receipt and recovery captures. |
| Impeccable | Scoped layout detector returned `[]`; `measure align` and `shot` could not attach to Chromium due to Windows loopback websocket error 10013. Local component captures are not live-route proof. |
| Integrated browser | Added three tests in `scripts/browser/account-onboarding.test.mjs` covering locked address/neutral receipt/resend, missing/malformed/reload/refusal fragment handling, and safe verification correction/accepted redirect. All three stopped at `page.goto` with `ERR_NETWORK_ACCESS_DENIED`; no integrated assertions executed. Fresh owner-run suite expected 97 cases. |
| Official input integrity | 128 pinned files verified. No existing regression assertion, official evaluation, contract, backend, workflow, or dependency changed. |

Finish disposition: **fix / integrated verification pending**. Component checks do not establish actual fragment handling, API headers/body, Next navigation, session behavior, or the real registration/sign-in transition. Keep task 3.4 open until the owner runs a fresh build and the complete suite. Phase 3.1 visual palette review and the historical baseline 1.2 remain separately open.

## Owner commit handoff

Three coherent groups: onboarding implementation (views, feedback, adapters and scoped CSS), supplemental unit/browser tests, and the route briefs/design/OpenSpec/AI log including the owner-confirmed Phase 3.1-3.3 regression. No actual commit, PR, push, deployment, paid model request or CI result was created. Exclude generated `next-env.d.ts`, unrelated `red-team-code/` and private local fixtures/CI helper.

## Follow-up: owner browser password locator regression

The owner reported a strict-mode failure in the existing `registration stays generic and verification consumes a fragment token` test: `getByLabel("Password")` matched both the password field and the new `Show password` button. Observed local checkout `376c37e02b90b1ab1fe5951e9ae4f7123946bb94` has 80 feature commits beyond `main`; no complete pass count or running-server SHA was established by the report.

The proposed one-line test correction uses `getByLabel("Password", { exact: true })`, retaining the existing fill, fragment, POST body, redirect and URL assertions. It preserves the useful accessible Show/Hide password names, does not alter production behavior or reduce coverage, and adds no test skips. Direct write to the existing test was denied; an ignored local patch was prepared for owner review/application. `git apply --check`, JavaScript syntax, ESLint, Prettier and official-input verification (128 pinned files) passed. Hydrated verification-component inspection reproduced two elements for the old locator and confirmed one exact password field in both visibility states, with the toggle operation intact. This is not an integrated pass. Apply the patch, rerun the original focused test and fresh 97-case suite before closing task 3.4.

## Follow-up: owner-confirmed integration pass (2027-01-02)

The owner reports all 97/97 browser tests passing and committing the exact password locator correction. The observed feature checkout is `31a5001f903cfb17a4a90934d03a2d711283cc66` (81 commits beyond `main`). The report is not independently tied to the running server SHA or a CI job. With the earlier component/build evidence, task 3.4 is closed. The report predates Phase 3.5 and does not establish coverage of this task.
