# Phase 1 - Discovery and baseline

## Scope and revision

- Confirmed by the product owner: redesign all of `apps/web`, balancing Student, TA and Administrator, with improved interactions but unchanged API and domain behavior.
- Branch observed: `codex/redesign-web-experience`.
- Base `HEAD` observed: `2fc2b897124f7aad2f7df45b8b2676e0add10340`. Untracked Impeccable/product/OpenSpec planning files are not part of this Git commit. The unrelated `red-team-code/` working-tree item is outside the change.
- Product record: `apps/web/PRODUCT.md`; landing page build path: `comp` in `apps/web/.impeccable/config.json`. Application screens remain code-first when the visual direction is approved.
- Inventory source: `git ls-files apps/web/app` filtered to `page.tsx` and `not-found.tsx` produced 20 modules. `app/version/route.ts` is an existing version endpoint, not a UI module.
- Protected invariants: proposal plus six added UI capability specs; existing lab publication, grading/appeals, review and operations requirements remain normative. No API, domain, permission, evaluation, sandbox or deployment changes are authorized by the redesign.

## Existing visual evidence (not a current-build baseline)

The first loopback reading attempt from the agent terminal to `http://127.0.0.1:3000/version` failed with a forbidden socket error. Historic images below were inspected as incumbent design evidence only; they are not screenshots of the current branch, current PA#6 demo, or a new test run. Subsequent current-branch public baseline observations are recorded separately below.

| Evidence in repository | Observed design | Opportunity to verify in redesign |
| --- | --- | --- |
| `docs/evidence/pa5-local/first-dashboard.png` (earlier offline synthetic rehearsal, its README records the run provenance) | Black/white operations surface, ruled sections, two-column metrics, filters and read-only labels, distinct no-data values, alert section lower down | Bring important scope and queue/alert information closer together without altering units, denominator, windows, no-data, SLO or eligibility |
| `docs/evidence/pa3-azure/desktop-reviews.png` (PA#3 initial deployment evidence, not the present build) | Review hierarchy puts publication blocked first; repeated source code and decision forms create a long page; explicit evidence and unsure states | Reduce repetitive scanning and keep selected evidence/decision context connected, without changing the publication priority, decision authority or required reason/evidence |
| `docs/evidence/pa3-azure/mobile-reviews.png` (PA#3 initial deployment evidence, not the present build) | Review content stacks, code occupies large vertical regions, keyboard skip-link is visible on the captured view | Assess compact responsive regions, independent code scrolling, readable controls and focus visibility without hiding required information |
| `docs/evidence/pa3-review/live-model/s01-student-ac.png` (historic student status evidence) | Three-stage submit/judge progress and a test timing table; AC is text-labelled | Make current status and legitimate next step more prominent while preserving judge-only visibility before publish |

Source corroboration: `docs/design/theme.md`, `apps/web/app/globals.css` and `apps/web/app/live/practice.css` establish the incumbent Host Grotesk, white/grey/black geometry with red status signals, zero control radius, shared shell and role-specific responsive behavior. The observations above are design hypotheses, not verified defects or measurements of the present build.

## Current public baseline (2027-01-01, partial)

The checkout had no changes to tracked files before building. Ran `npm.cmd run build --workspace @leetkob/web` with `PA3_API_ORIGIN=http://127.0.0.1:1` and `LEETKOB_COMMIT=2fc2b897124f7aad2f7df45b8b2676e0add10340`. The production build and its Next TypeScript check succeeded. Started the built app at `http://127.0.0.1:31061/`, with the same unused proxy origin, and observed `GET /version` in the browser returning that exact commit.

The landing was rendered and visually inspected at these CSS viewport widths (height 900; document scroll width measured in the browser):

| Width | Document scroll width | Observation |
| --- | --- | --- |
| 320 | 305 | Hero and example stack; the workflow continues down the page. |
| 768 | 753 | Hero and example remain side by side; step descriptions wrap. |
| 1024 | 1009 | Two-column hero and three workflow regions. |
| 1440 | 1425 | Two-column hero; example and workflow visible in the first viewport. |

No horizontal document overflow was observed at those widths. The primary Sign in link navigated from `/` to `/live`, which rendered labeled Email and Password inputs, Show password, Sign in and Create an account. No credentials or API requests to a real service were used. These are targeted visual observations, not a full accessibility or regression pass.

The browser tool rendered screenshots for inspection, but they were not saved to the repository. The attempted Impeccable `shot` run at all four dimensions exited 1: Chromium's local DevTools connection was rejected by socket permissions. PowerShell's direct HTTP request also failed on loopback. Thus archived captures and protected Student/TA/Admin fixture-state visual baseline remain **pending**; no historical screenshot or mockup substitutes for current evidence. The server was stopped after inspection and the build-only generated tracked `next-env.d.ts` change was restored to its original content.

## Role journey and route/state verification matrix

All rows are planned acceptance coverage, not claimed test passes. Guest (G), Student (S), assigned TA (T), Administrator (A), separately authorized read-only operations observer (O). Access is always conditional on the incumbent server-side authorization/resource scope. Other roles, wrong class and absent sessions must see the incumbent denial or safe recovery experience. Roles never confer extra capabilities simply because a redesign makes a screen more discoverable.

| Module / route | Role and primary task | States and content to exercise | Existing evidence or regression target |
| --- | --- | --- | --- |
| `app/page.tsx` `/` | G/S/T/A: understand product and enter existing workflows | Public CTA, labelled demo, narrow layout, existing navigation | `ui-pages.test.mjs` |
| `/labs` | G/S/T/A: browse only available catalog and permitted links | Populated, empty, loading, unavailable, class role | `lab-catalog.test.ts`, `ui-pages.test.mjs` |
| `/live` | G: sign in; S/T/A: account/session entry | Invalid credentials, pending, signed-in, session expiry | `ui-pages.test.mjs`, onboarding/browser fixtures |
| `/onboarding/register` | G: submit existing registration flow | Neutral accepted result, invalid email, error/retry | `onboarding.test.mjs` |
| `/onboarding/verify` | G: verify account via the existing flow | Valid preview, invalid/missing fragment, reload recovery, failure; token not displayed | `onboarding.test.mjs` |
| `/invitations/accept` | G/S: invited sign-in and explicit Join | Incomplete/expired/wrong-account invitation, accepted, retry; view alone never enrolls | `onboarding.test.mjs` |
| `/live/dashboard` | S: open labs/draft; T: assigned work; A: read-only overview and teaching access | No classes, selected class, pending query, retry, long names, role change | `ui-pages.test.mjs`, `live-views.test.ts` |
| `/live/classes` | S: enrolled classes; T: assigned classes; A: authorized overview | Empty, pagination, failure/retry, role boundary | `ui-pages.test.mjs` |
| `/live/classes/[classId]` | S: permitted labs; T: class workflow; A: read-only assessment context | Populated/empty class, pagination, invalid/cross-class, read-only vs action | `ui-pages.test.mjs`, `live-views.test.ts` |
| `/live/classes/[classId]/labs/new` | T: assigned lab setup only | Initial/valid form, invalid and repeated import, retained valid preview, pending/error, wrong role | `constraint-file.test.ts`, `test-file.test.ts`, `ui-pages.test.mjs` |
| `/live/classes/[classId]/invitations` | T: assigned class invitation management, A: permitted read-only list | Mail state, create/revoke only when authorized, pagination/state/error | `onboarding.test.mjs` |
| `/live/labs/[labId]` | S: problem, samples, draft/editor, submit; T/A: permitted staff preview only | Draft conflicts and unavailable storage, source limit, sample-only visibility, expired deadline, wrong role | `student-lab.test.mjs`, `guardrails.test.ts` |
| `/live/submissions/[submissionId]` | S: own judge verdict; A: permitted read-only judge projection; T: role recovery, reviews accessed through the assigned review workflow | Queued/processing/final, reconnect, refresh, denied cross-student, wrong role; no pre-publish findings | `student-lab.test.mjs`, `submission-recovery.test.ts`, `ui-pages.test.mjs` |
| `/live/labs/[labId]/reviews` | T: assigned findings, evidence and decisions; A: permitted read-only reviews | Pending/processed, deterministic vs semantic, unsure, stale revision, blocked publish, A cannot mutate | `ta-publish.test.mjs`, `review-scope.test.ts`, `saved-ta-decision.test.ts` |
| `/live/labs/[labId]/result` | S: own released grade, confirmed deductions and eligible appeals; A: read-only explanation; T: role recovery | Unpublished/released/adjusted, eligible/expired/repeated appeal, owner loss, conflicting and pending decision feedback | `published-result.test.mjs`, `appeals.test.mjs` |
| `/publication` | T: eligible deliberate release; A: readiness read-only; S: own result link for available lab | Deadline/pending/processing/readiness failure, refresh, confirmation/cancel, uncertain retry, published; no automatic publish | `ta-publish.test.mjs`, `release-results.test.mjs` |
| `/admin/classes` | A: manage verified TA assignments | Empty class, existing TA/provenance, assign/remove/refusal, wrong role, loading | `onboarding.test.mjs` |
| `/live/operations` | O only: read-only metrics, SLO, authorized trace | No-data/unknown vs zero, open cost holds, time/filter, valid/missing/denied trace, lost observer eligibility | `operations.test.mjs`, `operations.test.ts` |
| `/live/not-found` | S/T/A and invalid protected route context: recover safely | Generic recovery action, no protected identifiers or existence leak, keyboard navigation | `ui-pages.test.mjs` |
| `app/not-found.tsx` (unknown public route) | G/S/T/A: recover safely | Unknown route, return navigation, narrow layout | `ui-pages.test.mjs` |

The TA path does not acquire direct Student submission-status or private result permissions. TA source/evidence inspection remains inside the existing class-scoped review workflow. The Administrator may manage teaching access and see allowed read-only assessment views, but not private grades or TA release/decision mutation. Operations remains a separate entitlement evaluated by the server.

## Discovery gates and follow-up

- 1.1: scope, branch, base SHA, working-tree distinction, 20-module route inventory and protected invariants recorded.
- 1.2: current production build and exact version verified; landing at four viewport widths and Sign in visually inspected. Archived screenshot capture and role-conditioned synthetic states remain pending due to the local DevTools socket restriction.
- 1.3: role/route/state and existing test traceability matrix recorded; live route assertions remain to be executed in the implementation phases.
- 1.4: The owner opted out of telemetry and supplied the direction roll (reference `seed:7cc6178fba666c98`). A decision page was served with three proposals: Exhibit Wall, Study Workbook and The usual. The three generated image previews misrepresented publication authority, so they were rejected as implementation references; the decision page used self-contained HTML sketches with accurate assessment wording instead. The owner selected **The usual** on 2027-01-01, confirmed by the collected Impeccable answer: `{"optionId":"canon","steer":"","html":".impeccable/mocks/decision/canon.html","buildPath":"code","buildPathFlipped":false}`. This locks the chosen HTML sketch as the direction and composition reference for the code-led decision round; the other sketches remain unapproved. It is not implementation or evidence of a running product.
- 1.5-1.6: The owner confirmed GitHub Classroom, CodeGrade and Gradescope as the canon quality bar. The locked truthful HTML sketch is the approved landing composition, using the decision round's code-led fallback rather than an image comp. The directional `DESIGN.md`, accepted-reference rationale and implementation acceptance criteria are recorded in `phase-01-visual-direction.md`; the verified Impeccable surface brief is `apps/web/.impeccable/surfaces/app-page-tsx.md`. The global landing/showcase comp preference is unchanged and final token-bearing documentation is owed after implementation. No product UI has been changed.
