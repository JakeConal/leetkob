# Phase 2.4 - Contextual feedback and confirmation

2027-01-01 — `codex/redesign-web-experience` — base `216fbc167c7a45ed659a69a4e3844aae6c8adb8a`

## Scope and implementation

The approved Impeccable direction remains **The usual**. The Operate, extract, harden and craft-floor guidance favors restrained, persistent messages, native controls, clear state semantics and inline confirmation over unnecessary overlays. This work implements the shared-feedback portion of OpenSpec task 2.4.

- `feedback.css` and `Feedback` use the existing semantic token pairs and a consistent full border, padding, radius and wrapping. Tone and announcement are separate decisions; a static message is not automatically a live region. Keep field descriptions/errors, compact status cues, loading, and source-draft feedback in their appropriate existing primitives.
- The common API error retains its actual problem details, retry-after guidance and sign-in recovery. Sign-in, registration, invitations, TA assignment, lab creation/imports, review decisions, grade adjustments, Student submissions and judge errors, public catalog pagination and system/operations reads use the shared contextual feedback. Conditional verification emails use informational feedback rather than asserting delivery. Existing pending and retry guards are retained; retry actions for health and alert history also expose their pending state.
- There was no existing custom modal or toast workflow to migrate. Important outcomes remain visible at the action instead of timing out. The publication flow is an inline, non-modal group, with a connected accessible name/description and a safe cancel-first action order.
- `PublishGate` restores focus to the enabled trigger on cancellation, a blocking explanation when readiness changes, and completion after a confirmed response. `InlineConfirmation` focuses Cancel on entry or after an unresolved response, disables both actions while waiting and focuses the wait message. Escape cannot cancel an in-flight operation. The synchronous in-flight guard complements the disabled button. The prior server-request and idempotency key lifecycle remain unchanged.
- A network, invalid-response or server failure without a confirmed outcome is explicitly labelled **Publication not confirmed**. The caller preserves the existing attempt key for ambiguous outcomes; a definitive rejection still follows the existing refusal/refetch path. Only the actual publication response or already-published state produces completion copy. Readiness does not mean released. Failed readiness refreshes show an explicit blocked/unknown explanation without rendering stale readiness facts. Administrator read-only access, deadline, processing and required-review conditions remain enforced.

## Verification

Six new component tests in `apps/web/test/shared-feedback.test.ts` cover announcement/tone independence, real message structure, sign-in recovery, confirmation labeling/action order, disabled pending and focusable wait markup, and the unknown publication outcome and stale-readiness guard. The original unit and browser assertions were not weakened or replaced.

An interactive local component fixture bundled the actual React `PublishGate`, `InlineConfirmation`, `Feedback`, existing actions and shared/base route CSS with the existing local build tooling. It uses only synthetic responses and no account, API, real publication or deployment. The temporary fixture is independent of Next's production routes and is kept under the ignored `.local-dev/phase24/` directory; its server was stopped after inspection. It does not verify API request headers or integrated authorization.

| Component observation | Observed result |
| --- | --- |
| 320×800 viewport | Document scroll/client widths 305/305 CSS px (15px scrollbar); Cancel and Publish buttons stacked, both 44px high. |
| 1440×900 viewport | Document scroll/client widths 1425/1425 CSS px; both action targets 44px high; long warning identifier wrapped without widening the document. |
| Enter, Escape and Cancel | Opening focuses Cancel; Escape and activating Cancel return focus to Publish lab; zero simulated requests. |
| Tab then Space | Focus moves to Publish final grades; activating it increments the simulated request counter to one. |
| Pending | Both buttons disabled, waiting status focused; Escape leaves group open, no extra request or success copy. |
| Ambiguous response | Unknown outcome warning and connection error visible, Cancel focused, no completion shown. |
| Simulated retry confirmed | Completion status focused after the synthetic response; two total simulated requests. |
| Simulated refusal with changed gate | Explanation focused, Publish disabled, no success copy. |

The full web unit suite, TypeScript, web-wide ESLint, production Next build, changed-file formatting, OpenSpec strict validation, diff check and the 128-file official-input integrity check were run on the working tree. No deployment or individual commit CI result is claimed.

The existing `ta-publish`, `release-results`, `student-lab`, `onboarding` and `operations` browser test modules stopped at import with `ERR_MODULE_NOT_FOUND` for the missing local Playwright package. None of their integrated assertions ran. Preserve these gates and run them in the documented browser fixture setup before closing task 2.4. The interactive fixture above is additional component-level evidence, not a replacement. Previously open authenticated checks remain open.

## Suggested focused local commit sequence

From the repository root, stage only the paths in each group. The repository metadata is read-only to the agent: these are suggested commits, not newly created history. Do not stage `red-team-code/` or the generated `next-env.d.ts`.

| Commit subject | Files (relative to root) |
| --- | --- |
| `feat(web): introduce shared contextual feedback` | `apps/web/app/feedback.css`, `apps/web/app/layout.tsx`, `apps/web/components/ui/feedback.tsx` |
| `refactor(web): align authentication and API error feedback` | `apps/web/components/live/live-status.tsx`, `sign-in-form.tsx`, `auth.module.css` |
| `refactor(web): standardize account and enrollment notices` | `apps/web/components/live/onboarding.tsx` |
| `refactor(web): standardize lab creation and import feedback` | `apps/web/components/live/create-lab-form.tsx` |
| `refactor(web): align catalog and system status recovery` | `apps/web/components/lab-browser.tsx`, `apps/web/components/system-status.tsx` |
| `refactor(web): align student submission feedback` | `apps/web/components/live/student-lab.tsx`, `student-submission-status.tsx`, `apps/web/app/globals.css` |
| `refactor(web): unify review and grade adjustment notices` | `apps/web/components/live/review-queue.tsx`, `review-scope.tsx`, `ta-grade-adjustments.tsx` |
| `refactor(web): unify operations error and retry treatment` | `apps/web/components/live/operations-dashboard.tsx`, `operations.module.css` |
| `feat(web): harden keyboard-accessible publication confirmation` | `apps/web/components/ui/inline-confirmation.tsx`, `apps/web/components/live/publish-control.tsx`, `assessment-workflows.module.css`, `apps/web/app/live/live.css`, `practice.css`, `apps/web/test/shared-feedback.test.ts` |
| `docs(web): record shared feedback design and verification` | `apps/web/DESIGN.md`, `docs/design/theme.md`, this file, `openspec/changes/redesign-web-experience/tasks.md` |
| `docs(ai-log): record phase 2.4 feedback and confirmation` | `AI-LOG.md` |

No package, API contract, Go/Nest implementation, official input, verifier, required CI check or existing browser suite is changed.


## Follow-up: first owner-run integrated regression

The owner installed the pinned Playwright 1.66.0 and Chromium, rebuilt the local Next app and reported the complete existing browser suite: **84 passed, 4 failed, 88 total**, with no skipped or cancelled tests. The report is owner-supplied console output; no exact running-server SHA or CI run was independently verified. This supersedes the earlier local missing-package blocker, not the still-open acceptance gates.

| Failed existing assertion | Correction |
| --- | --- |
| Readiness refresh handles server refusal and unavailable reads fail closed | When readiness is unavailable, retain the explanatory error and hide all publication controls rather than displaying a disabled Publish action. Known, successfully read blockers still present a disabled action. |
| Ambiguous 503 response retains the publication key without claiming success | Restore the established accessible error-region heading, “Publication not completed”. Retain “Publication not confirmed” as the explicit warning inside that region. Same-attempt retry and server-confirmed success rules are unchanged. |
| Ambiguous malformed response retains the publication key without claiming success | Same correction; keep the contract error and unknown-outcome warning together, without claiming success. |
| Reviews: readable, touch-friendly layout at phone, tablet and desktop widths | Add a reusable native checkbox label, with a 44px-high input and a wrapping, clickable text label. |

The new Phase 2.4 supplemental unit test had incorrectly expected a disabled button on failed readiness reads, in contradiction to the pre-existing integrated requirement. Strengthened the supplemental test to require **no** Publish control and an actual error; assert both established error-region wording and the explicit unknown-outcome text. All eight existing browser suite files are unchanged.

Verification on the corrected working tree: all 101 frontend unit tests, TypeScript and web-wide ESLint passed. A standalone Playwright/Chromium component fixture with production shared styles checked the native checkbox at 320, 768 and 1440 CSS px: input and label measured 44px high, control text 16px, zero horizontal overflow, Space toggled it and clicking the label toggled it back. This is component evidence, not a full route. The agent attempted to run an existing Playwright release test against the local Next server, but sandbox navigation returned `ERR_NETWORK_ACCESS_DENIED`; the owner must rebuild and rerun the existing suites locally. Do not mark the integrated verification gate complete until that evidence is available.

The actual source workspace's production build directory was left for the owner. The agent successfully compiled the complete Next.js production app from an isolated copy of the corrected source under the Git-ignored `.local-dev/` directory, avoiding changing file ownership or interrupting the owner's server. No API, backend, runtime dependency, official input or existing browser test has changed.

## Follow-up: owner-confirmed passing rerun

On 2027-01-01 the owner reported rerunning the browser suite successfully: **88/88 passed**. At the start of Phase 2.5 the observed branch was `codex/redesign-web-experience` at `b4ac11e1b6515ab30a498b87c8f1746d9e004052`, with 43 redesign commits since `2fc2b897`. This identifies the checkout inspected before the next package, not an independently established tested server SHA. The owner report supersedes the pending post-correction browser gate for tasks 2.1–2.4, in combination with their previously recorded component/unit checks. It does not establish a CI run, deployment, incumbent baseline capture, or verification of later Phase 2.5 changes.
