# Proposal

## Why

LeeTKOB already supports the complete assessment lifecycle, but the UI spans public, authenticated, assessment and operational screens with separate styling layers and interaction patterns. A coordinated redesign can make those existing workflows easier to understand and operate for Students, TAs and Administrators while preserving the trusted assessment boundaries and PA#6 evidence.

## What Changes

- Redesign all 20 existing page/error modules in `apps/web/app`, including the public landing/catalog, authentication/onboarding, role-specific dashboard, classes, lab authoring, student coding/submission/results, TA reviews/publication/appeals, administration, operations and recovery screens. Preserve their existing route URLs, data contracts and legitimate actions.
- Establish a coherent cross-route visual system, components, navigation, page hierarchy, layout density and interaction states. Select the replacement direction through Impeccable before UI implementation; approve a truthful landing reference (the locked HTML sketch fallback for this round), then use code-first application screens with the approved system. Keep the global comp-first preference for other eligible surfaces.
- Improve the three role journeys with more discoverable actions, legible evidence, reliable feedback, robust forms, keyboard usability and responsive layouts using only currently available API capabilities. Operational access continues to require its separate server-authorized observer eligibility, not an Admin or TA role alone.
- Introduce a local UX acceptance matrix, route-by-route regression and visual review evidence with real measured results. Preserve meaningful existing checks, tests, security restrictions and official evaluation data.
- Maintain the PA#2 compatibility UI and all PA#3–PA#6 workflows. Stage the work behind reviewable changes on a feature branch; do not replace the final-demo deployment or grading release without approval.

**Out of scope:** new API endpoints or changed payloads, domain/grade or publication rule changes, role changes, new databases or migrations, new runtime dependencies without approval, live model calls, external deployment, invented metrics or functionality, and GitHub Issue creation. The work is governed by the local checklist for this change, as requested.

## Capabilities

### New Capabilities

- `web-design-system`: coherent tokens, controls, layouts, responsive and accessible state presentation shared across the web experience.
- `web-public-experience`: public product/catalog experience and recovery paths, with consistent authentication and verification interactions.
- `web-workspace-navigation`: role-aware navigation, session context and reliable protected-screen transitions using existing permission boundaries.
- `student-workspace-ui`: task-focused lab reading, coding, submission-status, published-result and appeal interactions.
- `ta-workspace-ui`: class/lab authoring, review evidence, decisions, readiness, publication and appeal interactions without new assessment rules.
- `admin-observer-ui`: administration and authorized, read-only operational views that preserve distinct access and measurement semantics.

### Modified Capabilities

None. The existing `review-dashboard`, `lab-publishing`, `grading-and-appeals`, `service-operations` and `quality-gate` requirements remain in force, as do the in-flight product-workflow and PA#6 specifications. The added capabilities cover presentation and interaction, not replacement domain contracts.

## Impact

- **Frontend:** `apps/web/app`, `apps/web/components`, presentation helpers in `apps/web/lib`, and relevant existing assets; `apps/web/PRODUCT.md` and the approved Impeccable design/surface documents.
- **Tests and evidence:** `apps/web/test`, `scripts/browser`, applicable contract and PA#6 checks, `docs/design/theme.md`, and a local visual/UX verification record. Existing test intent remains authoritative.
- **Backend and integrations:** no planned API, schema, data, worker, checker, model, authorization or deployment changes. Existing Go, NestJS compatibility and PostgreSQL behavior is an explicit acceptance boundary.
- **Delivery:** prospective eight-phase plan; 50 independently reviewable work packages, with effort and diff estimates for planning only. No changes are implemented by this proposal.
