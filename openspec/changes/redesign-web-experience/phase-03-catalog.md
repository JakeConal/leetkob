# Phase 3.2 — class lab catalog

## Scope and design

Branch: `codex/redesign-web-experience`, beginning at `c0a2edf545feb6833a173a0c185c7348109bdffd`, with the owner's reported 90/90 Phase 2 browser pass and pending Phase 3.1 changes. The approved **The usual** system remains pinned. Impeccable mode: **Operate**. The route brief is `apps/web/.impeccable/surfaces/app-labs-page-tsx.md`. The existing shared tokens and DESIGN.md contract remain unchanged; `docs/design/theme.md` explains the route-specific composition.

- Compact role-aware introduction and genuine role actions; TA creation links to the selected class; Student and Administrator retain their existing read-only catalog navigation. No authoring or catalog data for guests, no invented role or records for accounts without classes.
- Class before Search, with native controls, a named filter group, consistent `aria-pressed` availability controls, and clear-filter focus restoration. The selected class name and result count are explicit. Filtering remains local to loaded records, not a server-wide search.
- Real four-column table on wide content; each row stacks with its field labels when the content container is narrow. Titles wrap, deadline and revision are not hidden, status hues retain their existing semantics, and controls retain 44px minimum targets.
- `LabBrowser` retains the session-scoped current-user and infinite-query boundaries, class ID, opaque cursor, time-based availability, retry policy and API methods. `LabCatalogView` handles presentation. Access denial replaces old private records and controls; transient page/refresh failures retain authorized records and expose retry. A zero-row page with a continuation shows “No labs loaded yet” rather than claiming a class is empty.
- No new dependencies, endpoint, mutation, assessment behavior, real model calls, or shared token/sidecar changes. The incumbent shared design already specifies operational headings, narrow-table stacking, roles and feedback; no new raster or third-party assets were introduced.

## Recorded verification

| Check | Result |
| --- | --- |
| Web unit tests | 129/129 pass (123 existing, six new view tests): loaded summary, filters, cursor vs empty class, role/guest/no-class, initial loading/error, transient recovery. |
| TypeScript and ESLint | Pass for web workspace and new browser test. |
| Build | Pass: isolated-source Next production build using a non-live API origin; owner `.next` not modified. |
| Impeccable layout | Independent source assessment before edits; layout detector returned `[]` before and after. No mechanical findings are not proof of visual quality. |
| Component browser verification | 12/12 hydrated Chromium scenarios using the actual `LabCatalogView` and shared shell with synthetic props, actual compiled route CSS, and bundled font. Covered 1440/1024/768/390/320 CSS px, 320px with 200% root font size (text scale, not full browser zoom), forced colors, reduced motion, long class/lab titles, clear-filter focus, keyboard order, stable availability font metrics, zero-page continuation, no class, guest, and transient/read error states. Inspected desktop and narrow screenshots; temporary local artifacts are not deployment or live-route evidence. |
| Direct Impeccable capture | `shot` could not connect to the Chromium loopback websocket: Windows socket permission error 10013. |
| Integrated browser | Added `scripts/browser/lab-catalog.test.mjs` (real `/labs` route, zero first page, opaque cursor, keyboard order, long title, all data fields, class switch and TA action, zero writes). Attempt stopped at `page.goto` with `ERR_NETWORK_ACCESS_DENIED`; no integrated assertions executed. Expected suite size 92, including pending Phase 3.1 browser case. |
| Official evaluation | 128 pinned files verified; no change to existing browser assertions, official inputs, API contract, Go/Nest backend or CI workflow. |

Finish disposition: **fix / verification pending**. Component layout and behavior are reviewed, with no material defect in the inspected desktop and mobile captures. Integrated session/query behavior and accessibility across actual routes still require the owner's fresh production build and browser run; component fixtures do not establish those results. Keep 3.2 open pending those checks. Task 3.1 and the historical 1.2 baseline remain separately open.

## Owner commit handoff

Three meaningful catalog groups: implementation (CSS, query adapter and presentation), new tests, documentation and route brief. Since Phase 3.1 remains uncommitted and shares the checklist, theme and AI log, commit its landing implementation and browser test separately before the catalog groups, then commit the remaining shared documentation in the third catalog group. Do not stage `apps/web/next-env.d.ts`, `red-team-code/`, or private `.local-dev/` CI/fixture artifacts. No actual commit, push, PR, paid model request or deployment was created during this work.
