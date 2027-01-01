# Phase 2.5 - Role-aware workspace shell and account navigation

2027-01-01 - `codex/redesign-web-experience` - starting revision `b4ac11e1b6515ab30a498b87c8f1746d9e004052`.

## Scope and design

Keep the approved **The usual** direction and the existing product destinations. Impeccable's Operate/adapt guidance favors a quiet, persistent task index, predictable reading order, legible states and native controls. The shell is the system shared by Student, TA and Administrator, not a new dashboard or authorization mechanism.

- Extract the destination list and active-section resolution to `lib/live/workspace-navigation.ts`. Guest, Student, TA and Administrator retain the exact previous destination order. Do not infer observer eligibility from an Admin account or add an Operations link.
- `WorkspaceNavView` renders one list of native links. Exact URLs use `aria-current="page"`; nested class/lab/submission context uses `aria-current="location"`. Preserve the original class-vs-lab section distinction for TA. Boundary matching avoids treating an unrelated prefix as a selected section. A highlight never grants access.
- `WorkspaceFrame` controls the masthead, semantic main, skip link, task reading order, optional context rail and footer. The client adapter reads existing identity and delegates sign-out to the existing session boundary. It suppresses stale signed-in identity during initialization, closing or identity read failure. No API or session cache contract changes.
- Keep native dashboard identity link and explicit, reachable Sign out visible together. Missing CSRF proof uses the pre-existing Sign in again link. No menu popup, duplicate navigation or invented account action. Truncate only the visual long-name presentation, not the full text or link title. Keep role visible; the avatar is decorative.
- Move superseded shell rules out of `globals.css` into `workspace-shell.css`. Use the shared indigo active border, muted text, cool surfaces and 48px navigation target; don't apply the transitional red editor/summary treatment to navigation. Preserve the existing public styles and editor assertions. The rail stays sticky below the 72px masthead on ordinary desktop pages, becomes a full-width grid at 700px and below, and yields its space below 1050px on the wide lab layout. At 375px and smaller, the last odd item spans both grid columns. Signed-in masthead wraps into two rows at 540px and below, and anchor scroll padding accounts for both rows. The DOM reading order stays unchanged.

| Role | Existing destinations (in order) |
| --- | --- |
| Signed out | Labs, Classes |
| Student | Overview, Labs, Classes |
| TA | Overview, Classes, Release results |
| Administrator | Overview, Labs, Classes, Release results, TA administration |

## Verification

Seven new tests in `apps/web/test/workspace-navigation.test.ts` cover destination order and exact selection, class/lab/submission detail selection, unrelated paths and role transitions, native link list markup, account identity and sign-out, sign-in recovery and skip-target/landmark/reading order. All **108 frontend unit tests**, including existing `live-views.test.ts`, passed. Frontend TypeScript and web-wide ESLint passed. The complete Next production app built from an isolated source copy under `.local-dev/`, with the final CSS included; no owner build artifacts were deleted or overwritten. The production build had no independently verified commit identifier. All 128 pinned official evaluation files passed integrity verification.

An additional local Playwright/Chromium component fixture rendered the actual `WorkspaceFrame`, `WorkspaceNavView`, `AccountControls`, original global/route CSS, new shared chrome stylesheet and bundled font. All data were synthetic. `page.setContent` avoided HTTP access; this fixture did not hydrate Next routes, call a real API, exercise the logout request or prove route authorization.

| Component inspection | Observed result |
| --- | --- |
| 40 combinations: guest, Student, TA, Administrator; ordinary and wide shell; 320, 375, 768, 1024, 1440 CSS px | No horizontal document overflow; all rendered navigation, identity, brand and sign-in/out targets at least 44px high and within viewport; expected destination count per role; one active section. |
| Long synthetic identity | Full link text and title retained, visually shortened where necessary, role and Sign out remain reachable. |
| Scrolling to an in-page anchor | Masthead y=0; heading below masthead; on applicable desktop layouts navigation y equals masthead height. |
| Keyboard skip link | Enter focuses `main-content`. |
| Forced colors / reduced motion | Selected destination retains a solid border; transition duration is zero. |

The representative desktop/mobile Admin screenshots (synthetic component fixture, not a running route) and the fixture script are in the ignored `.local-dev/phase25/` directory. Inspection prompted a refinement at 375px and below: fill the final odd grid row and avoid shrinking the route icons. The final 40-case inspection passed after that refinement.

### Integrated browser gate remains open

The previous Phase 2.1–2.4 owner rerun was reported as 88/88 passing **before** this package. For the current Phase 2.5 build, the isolated production server started on `127.0.0.1:31067`. Three unchanged targeted tests (`navigation and page actions follow the signed-in role`, `lab navigation and editor stay readable from desktop to narrow phones`, and `mastheads and the workspace side rail remain visible while scrolling`) were attempted. All three stopped at `page.goto` with the agent sandbox's `ERR_NETWORK_ACCESS_DENIED`, before their integrated assertions ran. The isolated server was stopped. This is an execution-environment blocker, not evidence of a route regression or a pass. Task 2.5 remains unchecked until an owner-run fresh build and integrated browser regression; task 1.2 is still open independently.

Follow `scripts/LOCAL.md#browser-regression` from the repository root; stop the previous production server before rebuilding and use the fixture-only API origin. Run the full `npm run test:browser`, or first run `node --test --test-concurrency=1 --test-timeout=60000 scripts/browser/ui-pages.test.mjs scripts/browser/onboarding.test.mjs scripts/browser/student-lab.test.mjs`.

## Suggested local commit sequence

Each group is a meaningful change. The agent does not write repository metadata, so no commit is claimed. Stage only the indicated paths; leave `red-team-code/` and the generated `apps/web/next-env.d.ts` untouched.

| Commit subject | Files (relative to repository root) |
| --- | --- |
| `docs(web): record passing phase 2.4 browser rerun` | `openspec/changes/redesign-web-experience/phase-02-feedback.md` |
| `refactor(web): centralize role-aware workspace destinations` | `apps/web/lib/live/workspace-navigation.ts` |
| `feat(web): add accessible navigation and account chrome` | `apps/web/components/ui/workspace-chrome.tsx`, `apps/web/components/icon.tsx` |
| `feat(web): integrate responsive workspace shell` | `apps/web/components/app-shell.tsx`, `apps/web/components/workspace-navigation.tsx`, `apps/web/app/workspace-shell.css`, `apps/web/app/globals.css`, `apps/web/app/layout.tsx` |
| `test(web): cover navigation destinations and account semantics` | `apps/web/test/workspace-navigation.test.ts` |
| `docs(web): document the responsive workspace design` | `apps/web/DESIGN.md`, `docs/design/theme.md` |
| `docs(openspec): record navigation verification and owner gates` | `openspec/changes/redesign-web-experience/tasks.md`, this file |
| `docs(ai-log): record phase 2.5 workspace navigation` | `AI-LOG.md` |

No existing browser test, API contract, Go/Nest implementation, runtime dependency, official evaluation input, verifier, required CI check or deployment is changed.
