# Phase 2.7 - Shared layer verification and design reference

## Scope

- Branch: `codex/redesign-web-experience`; observed starting revision `88e7e79050116dd4ffa4fb1bf0f451628c510c25` after the owner's eleven Phase 2.6 commits. The checks here apply to the Phase 2.7 working tree, not a GitHub run or a deployed revision.
- Impeccable: retain the approved **The usual** direction, Operate guidance and the documented shared visual system. Use its Document workflow for the canonical design and companion reference; the formal whole-product audit remains in Phase 8.
- OpenSpec: task 2.7 verifies the shared layer without migrating the next route family or changing the API, authorization rules, evaluation inputs, publication behavior or runtime dependencies.

## Findings and changes

| Finding | Resolution |
| --- | --- |
| Current-user reads in the shared chrome, catalog, classes, role presentation and sign-in did not consistently carry the session scope already used by other protected routes. | Use `currentUserKey(cacheScope)` with the existing scoped tuple. Include the scope in catalog pagination keys. |
| Query libraries can retain a prior successful identity after a failed refetch. | `visibleSessionUser` requires a ready, open session and a successful identity read. The public catalog introduction, navigation, account and sign-in no longer display the older identity on failure. Existing route access checks remain authoritative. |
| Browsers may throw when accessing or modifying `sessionStorage`. | Guard access, reads, writes and removal; cache clearing must still occur. The in-memory CSRF value remains available for the current tab if persistence fails. No mutation bypasses the existing proof. |
| The approved design seed needed the full component section and an associated design reference. | Normalize `DESIGN.md` to the canonical eight sections; add normative component tokens and record the shared behavior. Generate ten self-contained HTML/CSS specimens from actual shared React markup and CSS, 25 canonical color entries with eight-step ramps, typography metadata, breakpoints, motion and narrative. The installed Impeccable tool stamps the final design fingerprint; `design-lookup ActionButton` locates both action specimens. |

The color ramps are design-reference metadata, not extra application tokens. The specimens contain synthetic copy; their markup represents component states, not live accounts, real publication, or a complete route. The application keeps its existing palette, licensed bundled font, navigation, and component behavior. Future shared design changes must refresh the reference and fingerprint together.

## Verification on the implementation working tree

| Check | Recorded result |
| --- | --- |
| Web unit suite | **123/123 pass**: 116 existing tests plus five session-identity checks and two design-reference checks. New tests cover storage denial, CSRF-key isolation, failed refetch retaining stale data, cache eviction and a late prior session read, canonical tokens, metadata, self-contained snippets and actual fingerprint equality. |
| TypeScript / ESLint | Passed after fixing strict optional index handling and regex formatting in the new design-reference test. Web-wide ESLint includes the new browser module. |
| Production build | Passed in an isolated copy with Next 16.4.6 and a non-functional local API origin. No changes to the owner's local `.next` or generated next-env file were required. |
| Shell and recovery visual checks | **40/40** shell role/layout/viewport combinations and **60/60** recovery viewport combinations passed using actual component markup and styles, including sticky navigation, visible anchors, 44px targets, native keyboard sequence, forced colors and reduced motion. These are component fixtures, not authenticated routes. |
| Design-reference rendering | **30/30** combinations: 10 shadow-root specimens at 320, 768 and 1440 CSS px; no document overflow, native control targets at least 44px and visible keyboard focus. Inspected the combined desktop preview; bundled font used in the fixture. |
| Hydrated keyboard fixture | **3/3** actual tab and confirmation component scenarios: desktop, 320 CSS px, and 320 CSS px with 200% root font-size. ArrowLeft/Right, Home/End, panel selection, Cancel-first focus, Escape cancellation, deliberate confirmation, disabled pending action and wait-status focus passed. This is text scaling, not a complete browser-zoom or authenticated publication test. |
| Integrated regression | Attempted new `session-chrome.test.mjs` against a fresh isolated production server on port 31069; **0/1 passed** because Chromium stopped at `page.goto` with `ERR_NETWORK_ACCESS_DENIED`. No cross-tab assertion ran. Earlier integrated Phase 2.5/2.6 attempts encountered the same restriction. The existing tests have not been weakened or bypassed. |
| Official inputs | `node scripts/evaluation/sources.mjs verify evaluation/official` verified all 128 pinned files. |
| Change integrity | Changed-file Prettier, `git diff --check` and local OpenSpec strict validation passed. No tracked change in API/backend, contracts, evaluation inputs/verifier, package scripts or CI workflows. |

## Acceptance gate for the owner

The owner confirmed 88/88 browser tests before Phase 2.5. Phase 2.6 added a denied-pagination browser case and Phase 2.7 adds a cross-tab identity case; a fresh suite is expected to contain 90 cases. Stop any stale production server, rebuild the current revision and run the whole browser suite on the owner's machine, following `scripts/LOCAL.md`. Record the actual tested SHA and browser outcome. Tasks 2.5, 2.6 and 2.7 remain open until the owner-run integration gate passes. The incumbent baseline in 1.2 remains unavailable; new-build component previews cannot stand in for it.

The full seven-stage offline CI rehearsal remains an owner-only pre-PR reminder after Phase 8. The private helper, isolated builds, fixture scripts and screenshots stay local and ignored; no CI or deployment result is claimed.

### Follow-up: owner-confirmed integration pass (2027-01-02)

The owner reported that all **90/90 browser tests passed** on their machine after the Phase 2.7 handoff. The observed feature-branch checkout is `c0a2edf545feb6833a173a0c185c7348109bdffd`, containing all ten proposed Phase 2.7 commits. The owner did not supply a server `/version` receipt or full test log identifying the exact tested SHA; no independent revision match or CI result is claimed. This confirmation, together with the recorded implementation and local checks, closes OpenSpec tasks 2.5-2.7 and the shared-phase gate. Historical baseline 1.2 remains open, and later route-family changes require their own fresh regressions. No production model call or deployment was performed.

## Suggested commit boundaries (owner stages/commits)

1. `fix(web): tolerate restricted session storage and preserve cache eviction` - session helpers and LiveShell.
2. `fix(web): scope workspace and catalog identity reads` - shared navigation, catalog and introduction.
3. `fix(web): scope class and sign-in identity presentation` - class screens, role gate and sign-in form.
4. `test(web): verify scoped identity and session eviction` - unit tests.
5. `test(browser): cover cross-tab workspace identity changes` - new browser module.
6. `docs(web): finalize and stamp the shared design reference` - canonical design and companion sidecar together.
7. `test(web): guard design reference consistency` - sidecar parity test.
8. `docs(web): document shared reference and session conventions` - theme guide.
9. `docs(openspec): record shared-layer verification and owner gates` - this evidence and checklist.
10. `docs(ai-log): record phase 2.7 checks and limitations` - AI log.

Do not stage the unrelated modified `apps/web/next-env.d.ts`, untracked `red-team-code/`, or the ignored local rehearsal/preview directory. No new commit or push has been created by the agent.
