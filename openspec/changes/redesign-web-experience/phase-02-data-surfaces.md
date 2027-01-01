# Phase 2.3 — Shared data surfaces

2027-01-01 · `codex/redesign-web-experience` · base `0bc3d982fa3f13adf9eb703618cf85caf1716521`

## Scope and design

OpenSpec `redesign-web-experience` uses the local spec-driven checklist by the owner's earlier decision. The selected visual language remains **The usual**. Impeccable context, `extract`, `operate` and the craft floor guide this extraction: restrained surfaces, consistent hierarchy, actual assessment labels and bounded content rather than decorative dashboard cards. The relevant requirements are consistent visual language, responsive reading/control order, accessible interaction and honest reusable feedback in `web-design-system`.

- `app/data-surfaces.css` replaces duplicated live/practice panel, table, status, loading and tab rules with existing design tokens and legacy aliases. Stacked tables preserve data labels; wide import tables have named keyboard-scrollable regions, a 36rem minimum table width and a 20rem maximum bounded region height. No page-level overflow hiding is used. Source remains preformatted and scrollable. Reduced motion stops the loading animation, and forced colors retain selected-tab and status boundaries.
- `surfaces.tsx`: `Panel`, `RecordList`, `StatusCue`, `EmptyState`, `LoadingState`. Native structure, caller-owned content, status tone, and announcement semantics. `data-region.tsx`: `DataRegion`, `DataTable`, `CodeRegion`; real table headers/captions, raw values, named scroll containers. `pagination.tsx`: `LoadMore` keeps the caller's existing cursor, retry guards and labels. `tabs.tsx`: controlled `TabList` and `TabPanel` keep role-scoped tabs, connected IDs, roving focus, Arrow Left/Right, Home/End and hidden inactive panels.
- Applied to the public catalog, class list/labs, student and staff dashboards, invitation and TA assignment tables, constraints/tests import previews, finding review/source, problem tabs, submission history, judge status, published results, appeals/adjustments, release selectors and system status. Specialized editors, confirmation controls, role navigation and full route layouts remain in their respective later packages.
- Existing data, query keys, cursor logic, role checks, submission scope, publication authority and displayed status text remain controlled by their original screens. No added endpoint, model call, runtime dependency, database, role or grade rule. No imported test content is added to student views.

## Test design and observed results

| Risk | Independent expectation / evidence |
| --- | --- |
| Presentation wrappers discard or alter records | Render an unusually long lab ID/title, zero deduction, unknown usage, sample text and code special characters. New static tests assert native table/list/link structure and exact values, not formatted substitutes. |
| Color is relied on for status or empty/loading states are conflated | Test all five semantic tones with their actual text; distinguish empty from announced loading. Status cues do not automatically announce successes. |
| Load-more triggers a parent form, or remains enabled while pending | Tests require native non-submit buttons, caller-supplied pending text, disabled and busy state; a separate external disabled condition remains honored. |
| Tabs break role boundaries, focus or panel links | Static tests require one selected tab, one tabbable tab, matched panel IDs, hidden inactive panels, and no invented staff destination. Pure key-navigation tests verify wrap, Home, End, ordinary Tab and a single tab. Actual hydration and role-conditioned focus remain browser-gate work. |
| Long code/import tables widen the whole page | The real shared React components and route CSS are statically rendered through `apps/web/scripts/preview-data-surfaces.tsx` with synthetic records. Measure document and region scroll dimensions in Chromium at 1440 and 320 CSS px. |

### Render measurements (static component preview, not an authenticated route)

Run `node --import tsx apps/web/scripts/preview-data-surfaces.tsx` from the repository root, then open `http://127.0.0.1:31064/`. The local-only preview has no authenticated data, mutation or hydrated tab behavior. The browser's 15px vertical scrollbar accounts for the difference between the configured width and document client width.

| Measurement | 1440 × 900 | 320 × 800 |
| --- | ---: | ---: |
| Document client width / scroll width (px) | 1425 / 1425 | 305 / 305 |
| Stacked class records width / scroll width (px) | 1013 / 1013 | 238 / 238 |
| Sample code width / scroll width (px) | 1014 / 2009 | 239 / 2009 |
| Import region width / scroll width (px) | 999 / 999 | 224 / 576 |
| Import region height / content height (px) | 320 / 825 | 305 / 825 |
| Tab heights (px) | 44 each | 44 each |

All 14 import records remained in the table; the Sample and Hidden cues each measured about 28px tall on mobile and remained single-line. The class record retained the timestamp, `Not open yet`, revision `42` and Review action. The preview showed the distinct empty and loading text, the disabled pending action and the selected Sample tests tab. All five tones used their corresponding shared palette. Desktop/mobile screenshots were inspected, not archived.

The first render exposed a material long-content defect: page scroll width reached 2214px at desktop and 2042px at 320px because code's intrinsic width expanded its parent grid. The new zero-minimum `lk-tab-panel` and bounded regions resolved that. The second mobile render exposed the old 14% import Kind column wrapping individual letters; the revised wide minimum and column ratios resolved it while keeping horizontal scroll inside the import. Rechecked both widths after the fixes.

## Verification status and limits

- Eight new unit tests in `apps/web/test/shared-data.test.ts`, full web unit suite (95), frontend typecheck, ESLint, production build, changed-file formatting and OpenSpec strict validation. Official evaluation integrity checked against all 128 pinned inputs. The working tree, not a committed/deployed revision, is the verification scope.
- The Impeccable screenshot command could not connect to its Chromium DevTools loopback socket. A read-only synthetic local API and production Next app were started on ports 31063 and 31062; the actual Next route failed to proxy `/v2/auth/me` (`connect EACCES`, HTTP 500). No authenticated workflow or user session was verified by that attempt. The static component preview is deliberately separate, and successfully rendered actual React markup and CSS rather than a mock image. All local preview processes were stopped after inspection.
- `ui-pages`, `student-lab`, `onboarding` and `published-result` browser modules stopped on import because the repository's pinned `playwright` dependency is absent locally. No assertions from those suites ran. They were not altered or skipped to claim a pass. Complete integrated role, cursor, tab keyboard and responsive browser checks with the documented local setup before closing 2.3, along with the still-open 1.2, 2.1 and 2.2 checks.
- This is implementation and component-level verification, not final route acceptance. The next shared task is 2.4 (confirmation, inline feedback and status behavior).

## Suggested focused local commit sequence

Stage only the paths belonging to each group; do not include the unrelated `red-team-code/` directory or build-generated `next-env.d.ts`. The owner can run these from the repository root. The agent cannot write `.git`, so the list is a handoff, not a claim of new commits.

| Commit subject | Files (relative to the repository root) |
| --- | --- |
| `feat(web): introduce shared data presentation primitives` | `apps/web/components/ui/surfaces.tsx`, `data-region.tsx`, `pagination.tsx`, `tabs.tsx`; `apps/web/test/shared-data.test.ts` |
| `style(web): unify data surfaces and responsive table treatments` | `apps/web/app/data-surfaces.css`, `layout.tsx`, `globals.css`, `live/live.css`, `live/practice.css` |
| `refactor(web): reuse catalog and class record controls` | `apps/web/components/lab-browser.tsx`, `live/class-screens.tsx`, `live/dashboard.tsx` |
| `refactor(web): reuse enrollment and teaching access tables` | `apps/web/components/live/onboarding.tsx` |
| `refactor(web): share import tables and bounded review source` | `apps/web/components/live/create-lab-form.tsx`, `review-queue.tsx` |
| `refactor(web): extract controlled problem tabs and submission history` | `apps/web/components/live/student-lab.tsx`, `submission-history.tsx` |
| `refactor(web): reuse result and appeal data components` | `apps/web/components/live/student-submission-status.tsx`, `published-result-view.tsx`, `appeal-details.tsx`, `ta-appeals.tsx`, `ta-grade-adjustments.tsx` |
| `refactor(web): align release and system status presentation` | `apps/web/components/live/release-results.tsx`, `apps/web/components/system-status.tsx` |
| `test(web): add a local shared data component preview` | `apps/web/scripts/preview-data-surfaces.tsx` |
| `docs(web): document shared data surfaces and verification` | `apps/web/DESIGN.md`, `docs/design/theme.md`, this file and `openspec/changes/redesign-web-experience/tasks.md` |

`AI-LOG.md` has the prior uncommitted redesign record and the Phase 2.3 session; stage it separately if it has not yet been committed.
