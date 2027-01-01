# Phase 2.6 - Shared route recovery

## Scope and visual direction

- Working branch: `codex/redesign-web-experience`; observed starting commit `ef41e10d3fe1f21064737240bcb236ca7696f2f3`. The verification below covers the uncommitted work package, not a CI run for that commit.
- Impeccable: approved **The usual**, application/Operate and harden guidance. Recovery is a quiet, readable tool surface, with an actual next step instead of an illustration or invented data.
- OpenSpec task 2.6 targets public and protected route loading, read failure, denial, 404, sign-in and missing-link recovery. It does not replace the existing server authorization, mutation confirmation or application contracts.

## Implementation

| Surface | Shared treatment |
| --- | --- |
| Initial route loading | `PageLoading` uses an announced status and a static, accessibility-hidden skeleton; compact embedded waits retain inline loading. |
| Public and workspace 404 | The same named `RecoveryPanel` with scope-specific links; formerly duplicated CSS removed. Concealed lab errors retain their existing generic response and redirect. |
| Role/identity failure | `RolePanel` and `RoleGateView` show legitimate destinations, without mounting guarded children for loading, wrong-role, signed-out or read-failure state. Route-specific administrator notices retain their original permitted links. |
| Read failure | `LiveReadError` distinguishes sign-in, forbidden and concealed not-found states from recoverable transport and contract failures. Read retry uses the existing query refetch or reload, never a mutation retry. |
| Classes, catalog and reviews | An access-related page failure replaces previously loaded records and controls; an ordinary transient next-page failure keeps the prior authorized items and its retry. |
| Onboarding | Missing verification and invitation links reuse one safe recovery view. Existing fragment handling, verification and invitation mutations are unchanged. |
| Student and staff | The dashboard, lab, submission, published result, authoring, invitations, administration, publication entry and monitoring access adopt the shared patterns, with ongoing judgement/publication workflows and inline feedback retained. |

A recovery panel has one named region and a heading of the appropriate level. Page-level panels use a 32px heading, 42rem maximum width, existing color/type/spacing tokens, long-text wrapping and a responsive action row that stacks on phones. No external asset, dependency or API change is required.

## Verification

| Check | Recorded result |
| --- | --- |
| Frontend unit tests | **116/116 pass**, including eight new tests in `apps/web/test/shared-recovery.test.ts`: heading names and uniqueness, loading semantics, three 404 paths, denial redaction, read retry and pending semantics, missing-link destinations, guarded children and all wrong-role destinations. |
| TypeScript / ESLint | Pass: web workspace TypeScript and web-wide ESLint plus the new browser test file. |
| Production build | Pass: isolated source copy under the ignored local directory, using Next 16.4.6 and a non-functional local API origin; no production data or model calls. |
| Synthetic visual browser fixture | **60/60** combinations: twelve actual React-component recovery/initial loading states in a real shared shell at 320, 375, 768, 1024 and 1440 CSS px. Verified no document horizontal overflow, named headings, no private marker, at least 44px action height, disabled pending retry, polite loading status, and error alert. Checked native Tab order, reduced-motion static skeleton and forced-colors outline. Inspected desktop 404 and mobile read-error captures. |
| Official evaluation source integrity | Pass: 128 pinned files verified. |
| Formatting and OpenSpec | Pass: changed-file Prettier, `git diff --check` and local OpenSpec strict validation. |
| Integrated browser regression | **Blocked**: nine targeted tests (eight incumbent and one additional recovery test) against the isolated built server stopped at `page.goto` with `ERR_NETWORK_ACCESS_DENIED`. Zero integrated assertions verified. |

The new browser regression (`scripts/browser/recovery.test.mjs`) simulates a 403 on the next class/lab list page and requires previously loaded record text, server-private detail, Load more and Create lab controls to disappear, a safe account destination to remain, and zero write requests. It is separate from the original suite; the earlier 503 pagination retry regression remains unchanged. The new test is included by the existing browser test glob. The agent run did not prove that the new browser test passes.

The component fixture is a static React render with real CSS and synthetic account/record details, not a hydrated route, session-change test, live request or actual account. Screenshots and logs stay in the ignored local evidence directory. Do not infer a GitHub check, deployed revision or full route/access verification from this evidence.

## Follow-up: completeness audit before the owner commits

The owner asked whether the omitted commit commands indicated an implementation omission. Codex inspected the checklist, protected-path diff from the redesign base, and current uncommitted recovery changes. Tasks 1.2, 2.5 and 2.6 remain explicitly open; the reported 88/88 earlier browser pass does not cover 2.5 or 2.6. No existing browser suite, required check, official evaluation input, backend, API contract or workflow has changed. The DESIGN.md tokens exist, but the Impeccable sidecar and canonical documentation review are not complete; they are now explicit acceptance items for 2.7.

The source review found an additional gap: the Release results catalog retained cached lab option labels and pagination/retry controls after a denied next-page request, although it already withheld publication controls. The catalog now clears those options and omits their controls on access failure, preserving the separately authorized Class selector so the user can choose another class. Dashboard class-list denial now uses generic read recovery; denied readiness omits the retry action. Review queue now also withholds the queue when the separate lab metadata read denies access. Ordinary transient read failures and publication/mutation rules are unchanged. The new browser regression was extended to cover release selectors and publication controls, dashboard read denial and review queue metadata denial; it remains one test case in the existing suite glob. Component tests exercise the shared pure view, not a proof that every route applies it.

These changes remain within the existing proposed commit groups 4, 6, 8, 9, 10 and 11. The explicit eleven commit groups were compared to the intended working-tree diff: all 29 paths matched, without including generated `next-env.d.ts`, untracked unrelated material or private CI tools. Reverification passed all 116 web unit tests, web and new-file ESLint, TypeScript, isolated production build, changed-file formatting, strict OpenSpec validation and the 128 pinned official inputs. The expanded browser test was attempted against the new build and stopped at its first navigation with `ERR_NETWORK_ACCESS_DENIED`; none of its assertions were verified. Keep the owner acceptance gate open.

## Owner acceptance and suggested commits

Stop the old Next server, rebuild the feature branch and rerun the existing browser command with the new additional test: `npm.cmd run test:browser`. The owner's prior 88/88 result covered phases 2.1-2.4 only; after adding the new test, the expected suite size is 89. Leave 2.5 and 2.6 open until the owner reports the integrated results. Task 2.7 is the next shared layer package.

Suggested independently meaningful commits (stage only these explicit paths, not generated files or private helper files):

| # | Commit | Files |
| --- | --- | --- |
| 1 | feat(web): add shared recovery and initial loading primitives | `components/ui/recovery.tsx`, `app/recovery.css`, `app/layout.tsx` |
| 2 | refactor(web): unify public and protected not-found recovery | `components/live/live-status.tsx`, `app/not-found.tsx`, `app/live/not-found/page.tsx`, deleted `components/live/not-found-recovery.module.css`, `app/live/live.css`, `app/live/practice.css` |
| 3 | refactor(web): present safe role and session recovery | `components/live/role-gate.tsx` |
| 4 | feat(web): handle class and catalog read failures consistently | `components/live/class-screens.tsx`, `components/lab-browser.tsx`, `components/live/dashboard.tsx` |
| 5 | feat(web): align student lab and result recovery | `components/live/student-lab.tsx`, `components/live/submission-screen.tsx`, `components/live/published-result.tsx` |
| 6 | feat(web): align authoring, review and release recovery | `components/live/create-lab-form.tsx`, `components/live/review-queue.tsx`, `components/live/release-results.tsx` |
| 7 | feat(web): unify onboarding and observer access recovery | `components/live/onboarding.tsx`, `components/live/operations-dashboard.tsx`, `components/live/operations.module.css` |
| 8 | test(web): cover recovery semantics and denied pagination | `apps/web/test/shared-recovery.test.ts`, `scripts/browser/recovery.test.mjs` |
| 9 | docs(web): document route recovery conventions | `apps/web/DESIGN.md`, `docs/design/theme.md` |
| 10 | docs(openspec): record phase 2.6 evidence and pre-PR reminder | This record, `tasks.md` |
| 11 | docs(ai-log): record recovery implementation and limitations | `AI-LOG.md` |

Paths without a repository prefix above are relative to `apps/web/`. The documentation commits are separate reviewable records, not a line or commit quota.

Do not stage `apps/web/next-env.d.ts` (pre-existing generated modification), unrelated `red-team-code/`, or ignored local tools and evidence. No commit, push, PR, CI run, deployment, official-input change or real model call was made by the agent.
