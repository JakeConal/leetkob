# Tasks

This local checklist replaces GitHub Issue tracking for this change by explicit user request. All work remains unstarted until the design review and apply request. Each item is an independently reviewable work package, not a mandatory commit quota; combine or split commits when the actual work merits it. Proposed aggregate diff estimate: roughly +32,000/-5,000 lines across source, tests and documentation, not an acceptance criterion or an instruction to pad the repository.

## 1. Product discovery and design foundation (6 tasks)

- [x] 1.1 Record the confirmed product brief, scoped branch/base SHA, route and role inventory and protected invariants; verify all 20 page/error modules in `design.md` match the checkout and `apps/web/PRODUCT.md` reflects user-confirmed scope. Evidence: `phase-01-discovery.md`.
- [ ] 1.2 Capture the incumbent visual/interaction baseline using synthetic browser fixtures or disposable local demo; verify screenshots and review notes identify the actual checkout and viewports, and report any unavailable baseline rather than fabricating one.
- [x] 1.3 Trace Student, TA and Administrator journeys and observer eligibility, including empty/error/loading/denied/conflict states; verify the role/state/route matrix covers every existing route and primary user task against the new and incumbent specs. Evidence: `phase-01-discovery.md` (planned coverage, not execution).
- [x] 1.4 Run the Impeccable `shape`/`new-work` direction-selection flow for the replacement visual world; verify the user's approved visual choice is recorded, rather than choosing it implicitly or implementing before approval. Evidence: the `canon` answer and accepted HTML sketch recorded in `phase-01-discovery.md`.
- [x] 1.5 Create the truthful landing reference using that approved world, review it with the user, and establish application-mode composition principles. The Impeccable decision locked a code-led HTML sketch (actual fallback for this surface, not a change to the global comp-first preference). Evidence: `canon.html`, `phase-01-visual-direction.md`; the mockup is not a deployed screen.
- [x] 1.6 Write the approved-direction seed `apps/web/DESIGN.md`, applicable Impeccable surface record, and acceptance criteria; verify OpenSpec strict validation and the direction/brief/design acceptance gate before UI implementation. The implemented token-bearing design document/sidecar is due in Phase 2 and refreshed at finish, not claimed by this seed. Evidence: `phase-01-visual-direction.md` and `landing-brief.md`.

## 2. Shared design system and navigation (7 tasks)

- [x] 2.1 Establish shared visual tokens and typography with approved assets or existing font stack, documenting roles of palette/type/spacing/state tokens; verify contrast, baseline layouts and token usage on a representative public and authenticated surface. Implementation, contrast tests and representative component/layout checks completed; owner reports 88/88 existing browser tests passing after the Phase 2.4 corrections. Evidence: `phase-02-foundations.md` and `phase-02-feedback.md` (owner rerun; no independently verified tested SHA/CI).
- [x] 2.2 Introduce or adapt reusable native-semantics buttons, links, labels, inputs, selects and validation controls; verify keyboard operation, accessible names, disabled/error states and existing form behavior with targeted component/browser tests. Implementation, six component tests and public keyboard/mobile checks completed; the review checkbox touch-target regression was fixed and checked with native keyboard and pointer input. Owner reports 88/88 existing browser tests passing after corrections. Evidence: `phase-02-controls.md` and `phase-02-feedback.md` (owner rerun; no independently verified tested SHA/CI).
- [x] 2.3 Establish reusable panels, lists, table treatments, tabs, status cues, pagination and bounded data regions; verify empty, loading and long-content states are readable at desktop and 320 CSS px without replacing real values. Implementation, eight unit tests and static component rendering at 1440/320 completed; owner reports 88/88 existing browser tests passing after corrections. Evidence: `phase-02-data-surfaces.md` and `phase-02-feedback.md` (owner rerun; no independently verified tested SHA/CI).
- [x] 2.4 Align dialog, confirmation, inline feedback and toast/status behavior to the shared system; verify safe focus entry/return, Escape, disabled/pending/retry and truthful success behavior, including existing publication confirmation tests. Implementation, six component tests, synthetic interactive focus/responsive checks and four integrated regression corrections completed. Owner reports all 88 existing browser tests passing on rerun. Evidence: `phase-02-feedback.md` (owner rerun; no independently verified tested SHA/CI).
- [ ] 2.5 Redesign the shell, role-aware navigation and account menu while retaining permitted destinations; verify role-specific navigation and direct/deep links with `ui-pages.test.mjs` and existing view rules tests. Implementation, seven new navigation tests, all 108 web unit tests (including existing view rules), and 40 responsive role/component checks completed. The three targeted unchanged integrated browser tests stopped at navigation with `ERR_NETWORK_ACCESS_DENIED`; a fresh owner-run regression on this package remains required. Evidence: `phase-02-navigation.md`.
- [ ] 2.6 Integrate shared loading, not-found, denied and error recovery patterns across public and protected layouts, including both recovery modules; verify failure and wrong-role states never render protected content and existing recovery tests remain meaningful. Implementation and eight new component tests completed; integrated browser recovery and access-revocation regression still require an owner-run check. Evidence: `phase-02-recovery.md`.
- [ ] 2.7 Verify the shared layer with cross-tab/logout/session-cache, keyboard and responsive regression; document the new UI component conventions, normalize the canonical DESIGN.md component sections, generate and verify the Impeccable `.impeccable/design.json` sidecar and stamp its final DESIGN.md fingerprint with the installed tool. Run frontend lint/typecheck and closest tests before moving to the next route family. Obtain a fresh owner-run browser regression for tasks 2.5–2.6 (including the extended recovery test); if the historical/protected baseline in 1.2 remains unavailable, retain its explicit outstanding status and do not substitute a new-build screenshot.

## 3. Public pages and authentication (5 tasks)

- [ ] 3.1 Implement `/` against the approved comp, using the existing truthful LeeTKOB product story, synthetic preview labels and real navigation; compare rendered desktop and mobile captures with the comp and test the sign-in/catalog links.
- [ ] 3.2 Redesign `/labs` and its catalog browsing states with existing role-aware visibility and navigation; verify no-data, error, long titles and existing catalog tests.
- [ ] 3.3 Redesign `/live` sign-in and account-facing panel using existing session and validation behavior; verify credentials never enter UI logs or mockup data, incorrect sign-in, loading and valid redirect states.
- [ ] 3.4 Redesign `/onboarding/register` and `/onboarding/verify`; verify neutral registration acceptance, token fragment stripping, invalid/reload recovery and relevant `onboarding` tests.
- [ ] 3.5 Redesign `/invitations/accept` with explicit sign-in and Join steps; verify view-only GET does not enroll, expired/wrong account states and the complete onboarding browser regression. Document public/account surface decisions and responsive evidence for this phase.

## 4. Student workspace (8 tasks)

- [ ] 4.1 Redesign the Student variant of `/live/dashboard`, emphasizing existing open labs, deadlines and latest draft; test role-specific empty/error and populated states with accurate data.
- [ ] 4.2 Redesign the Student variants of `/live/classes` and `/live/classes/[classId]`, including permitted lab navigation; test ownership/access denial and class context through direct links and history.
- [ ] 4.3 Redesign `/live/labs/[labId]` problem description, constraints and sample-test regions with a readable adaptive workspace; verify long prompt content, sample-only visibility and staff read-only distinction in relevant browser tests.
- [ ] 4.4 Adapt the existing C++17 code editor, line numbers/highlighting, source limit and submission control to the approved system, using the existing editor implementation; verify keyboard editing, text overflow, source size and legitimate send behavior.
- [ ] 4.5 Improve draft save/restore/conflict feedback and code-workspace transitions; verify storage unavailable, changed-in-another-tab and restored draft scenarios without silent data loss.
- [ ] 4.6 Redesign submission history, paginated records, status detail and `/live/submissions/[submissionId]` Student view; verify pending-to-final polling, own source/result context and safe judge projections.
- [ ] 4.7 Redesign `/live/labs/[labId]/result` with clear unpublished/published/adjusted state, formula grade, confirmed deductions and evidence navigation; verify ownership, unpublished privacy and result-refresh tests.
- [ ] 4.8 Redesign Student deduction appeals and decision feedback where already supported; verify eligible/ineligible/repeated/expired/conflicting flows and ownership in `appeals.test.mjs`, `student-lab.test.mjs` and `published-result.test.mjs`; document the full Student journey with accurate screenshots.

## 5. TA workspace (8 tasks)

- [ ] 5.1 Redesign the TA overview, class list and detail variants, balancing lab tasks, workload and release readiness; verify class scoping, legitimate links, honest counts and observer/read-only distinctions.
- [ ] 5.2 Redesign `/live/classes/[classId]/invitations` with clear status and issue/revoke actions; verify current role, explicit server response, pending/retry and truthful mail state with onboarding regression.
- [ ] 5.3 Rework the existing create-lab form arrangement at `/live/classes/[classId]/labs/new`, including JSON constraints/tests imports, previews and validation; run file parser tests and demonstrate failed import retains previous good data.
- [ ] 5.4 Redesign staff lab read-only preview and `/live/labs/[labId]/reviews` queue organization, existing filtering/grouping and blockers; verify relevant counts and no unauthorized student grade or unsupported bulk approval control.
- [ ] 5.5 Redesign authorized staff submission detail within the existing review workflow, source/evidence layout and individual finding interaction; verify narrow viewport bounded code scrolling, hard-rule/semantic distinctions, visible keyboard decision and stale-evidence handling. The separate Student/admin judge-status route retains its existing role gate.
- [ ] 5.6 Improve saved proposal/review decision feedback and explicit unsure handling; verify existing `saved-ta-decision` and review-scope tests and preserve concurrency/refusal behavior.
- [ ] 5.7 Redesign `/publication`, review readiness, deliberate publish confirmation and released/blocked/error states; run `ta-publish.test.mjs`, `release-results.test.mjs` and existing publication contract checks without skipping deadlines, pending-review or counted-work gates.
- [ ] 5.8 Redesign TA appeals and grade adjustments within existing surfaces, retaining required reasons, current grades and version history; run authorized appeal/adjustment tests and conflicts, and document the full TA route/decision review acceptance evidence.

## 6. Administrator and observer operations (5 tasks)

- [ ] 6.1 Redesign the Administrator dashboard and permitted class/lab/review read-only counterparts; verify no prohibited Student or TA mutation, publish or private Student result action appears.
- [ ] 6.2 Redesign `/admin/classes` with class context, TA assignments, provenance, assign/remove and existing errors; verify permitted administration actions, accessible table/form design and class-access regression.
- [ ] 6.3 Redesign `/live/operations` scope/filter and access-denial layout, retaining observer-specific authorization; verify non-observer, changed eligibility and no-data/loading states with operations regression.
- [ ] 6.4 Improve the existing metrics/SLO/alert presentation, including request/error rates, queue age, scope, known/unknown usage and cost holds; verify original units, interval and denominators with relevant operations tests and synthetic fixture screenshots.
- [ ] 6.5 Redesign authorized submission trace inspection and missing/error feedback; verify lineage/timing displays and telemetry privacy, run `operations.test.mjs` and document actual supported Admin/observer workflow states, without asserting all Admins are observers.

## 7. Adaptive UI, accessibility and hardening (5 tasks)

- [ ] 7.1 Perform Impeccable `adapt` across the 20-page/error inventory at 320/768/1024/1440 CSS px; verify no unintended horizontal page overflow, comprehensible stacked regions and usable responsive navigation, documenting bounded exceptions.
- [ ] 7.2 Audit keyboard navigation, accessible labels, focus visibility, contrast, non-color status and 200% text zoom; verify the critical identity, code, review and publish interactions and fix findings with regression checks.
- [ ] 7.3 Harden long content, empty lists, error, stale, permission, conflict, retry and pending states using existing fixture behavior; verify user input/drafts survive where supported and no false success, protected leak or new backend request is introduced.
- [ ] 7.4 Inspect rendered bundle/layout performance, motion and loading behaviors against the baseline; record measured or unavailable results, address regressions, and ensure reduced-motion and essential reading/task stability.
- [ ] 7.5 Remove only verified obsolete theme rules and presentation duplication after every dependent route passes checks, update styling documentation and run frontend lint/format/typecheck/targeted regressions; document the actual deletions rather than targeting a fixed count.

## 8. Integrated verification and final polish (6 tasks)

- [ ] 8.1 Run Impeccable critique on all route families against `PRODUCT.md`, approved design and role tasks; record actionable observations from the actual running build, fix confirmed issues and retest affected routes.
- [ ] 8.2 Run Impeccable audit and polish plus visual comparison on representative screens; verify screenshots in the route/state matrix are actual rendered output, and separately identify synthetic mockups or skipped viewports.
- [ ] 8.3 Run all existing browser regression suites and any new UI interaction tests; verify the protected role/session, onboarding, student lab/result, TA publish, appeals and operations guarantees are still covered with honest results.
- [ ] 8.4 Review protected test, contract, workflow and evaluation diffs; verify `node scripts/evaluation/sources.mjs verify evaluation/official` and existing local lint, format, typecheck, tests, production builds and security checks, without weakening any required check.
- [ ] 8.5 Run offline PA#6 end-to-end on a disposable Compose project when prerequisites allow; verify role-isolated full workflows without external model requests and record exact checkout/version and any failure or skip separately.
- [ ] 8.6 Finalize the actual design system documentation, delta specs, local evidence matrix, component/route list, measured line diff and PR-ready review notes; verify scope, OpenSpec strict validation and truthful check/SHA attribution without claiming a deployment or submitting coursework.

## Workflow follow-up

- Review and approve the completed redesign on its feature branch through the project's protected PR process. Do not publish or deploy as part of this plan without explicit authorization.
- Before the owner creates the PR at the end of Phase 8, remind them to run their local-only seven-stage non-model CI rehearsal on the final clean committed checkout, in addition to browser and PA#6 verification. The private helper is not part of this change. Record actual outcomes rather than treating a local rehearsal as a GitHub check.
- Archive this OpenSpec change only after its actual acceptance requirements and review are fulfilled; do not mark tasks done from document creation alone.
