# Design

## Context

See [proposal.md](proposal.md) for the motivation and [the change specs](specs/) for the presentation contracts. The current Next.js App Router frontend uses `app/globals.css`, `app/live/live.css`, `app/live/practice.css`, CSS modules and shared shell components, with React Query client boundaries under `components/live` and transport/projection helpers under `lib/live`. `app/live/theme.css` holds an earlier theme, documented as not the active assessment theme. The incumbent Swiss Minimalist design is documented in `docs/design/theme.md` and is baseline evidence, not a mandatory visual direction for the replacement.

Impeccable 4.13.22 has successfully resolved `apps/web` as the only UI workspace. The product record is at `apps/web/PRODUCT.md`; `apps/web/.impeccable/config.json` records the user's chosen `comp` build path for landing/showcase surfaces. The owner selected **The usual** in the visual decision round, which used an HTML sketch because the generated image mockups misrepresented publication authority. The approved direction reference is `apps/web/.impeccable/mocks/decision/canon.html`, with the code-led selection locked for this landing. See `phase-01-visual-direction.md`, `landing-brief.md` and the directional `apps/web/DESIGN.md` seed. These are planning records, not evidence that the UI has been audited or built.

## Goals / Non-Goals

**Goals:**

- Provide one coherent product experience, with distinct task hierarchy and suitable information density for all three primary roles.
- Keep the same URLs, request/response types, data scopes, query invalidations, exact existing mutation semantics and accessible recovery paths.
- Establish reusable presentation primitives and eliminate redundant CSS or presentation logic only after all dependent routes are migrated and regression-tested.
- Finish with documented visual approval and reproducible offline quality evidence rather than line-count or screenshot-only acceptance.

**Non-Goals:**

- No architecture migration to a new frontend framework, backend, database, API schema, model provider or sandbox. No runtime dependency without explicit approval.
- No new route-dependent backend feature, bulk assessment decision, grade formula, permissions, publication shortcut, or operations mutation.
- No deployment to the marking environment, paid model call or fabricated evidence; no change to existing official evaluation content or expected labels.

## Decisions

### D1. Design authority before code

Use the confirmed `PRODUCT.md`, actual route data and incumbent UI as product evidence. Start with Impeccable `shape`/`new-work`: obtain the current design direction selection using its decision flow; record approved world and behavior-level design system in `apps/web/DESIGN.md` and, where produced, the shared `.impeccable` surface and design files. The landing page is **Persuade** mode, with the global comp-first preference retained. Its actual decision round locked the truthful code-led HTML sketch fallback, because the image comps misstated publication authority. Dashboards, editor, review, publication and operations screens are **Operate** mode and code-first after the shared world is approved. Reading-heavy error/help content prioritizes clarity. The approved visual reference is a target for the landing only, not permission to transplant decorative treatment into data-intensive tasks.

The user selected the actual look and landing composition; test the design language on the other screen families. Preserve the existing product name and factual content. The chosen sketch establishes a cool light foundation, deep navy ink, indigo actions and conventional layout; exact shared tokens and component geometry remain subject to implementation and measurement. Do not represent a missing baseline as completed. Before UI edits, read Impeccable `reference/craft-floor.md`; at finish use `critique`, `audit`, `harden`, `adapt` and `polish` as applicable. Alternative: immediate restyling against arbitrary inspiration is rejected because it makes cross-surface coherence and review difficult.

### D2. Reuse the existing product/data architecture; migrate the presentation layer in place

Keep server components and route loaders where present; client components remain small boundaries around existing interactive tasks and React Query. Retain existing API helpers, query keys/scopes, CSRF, exact response handling, source/data projections and `LiveShell` lifecycle. Extract pure presentation derivations into testable UI helpers only where duplication exists; do not alter pipeline decisions or domain logic. `RoleGate` is presentation, not security. The alternative of rewriting the app or replacing the API client would unnecessarily increase the regression surface and threaten grading invariants.

### D3. Shared tokens and progressively adopted UI primitives

Begin with a documented shared token layer for type, color, spacing, focus, sizes and semantic status; then a small component family for buttons, forms, filters, navigation, cards/panels, tables, dialogs, tabs, pagination and common feedback. Keep native semantics for forms, buttons, links and tables. Reuse existing primitives where appropriate, avoid generic card-over-card layouts and decorative text, and design density for coding/checking tasks. Keep CSS modules for screen-specific needs. Introduce no CSS framework, icon package, chart library or editor library as a default; assess the existing stack first and ask before adding a runtime dependency.

Migrate route families in stages, preserving a functioning shell and avoiding a second permanent complete theme. Compare active rule usage before removing legacy CSS and never delete a style solely to meet a line target. Alternative: changing all shared styles at once is rejected until compatible route-by-route checks exist.

### D4. Derive UI states from existing authoritative responses

Reuse the existing loaders, status values, successful replies, RFC 9457 problem mapping, query lifecycle and validated inputs. Never replace authoritative data with inferred `ready`, `published`, cost or result state. Keep disabled/loading controls and deliberate commitment, prevent unsupported or duplicate requests, and preserve exact session/idempotency boundary behavior. Distinguish absence, access denial, stale data, unknown measurements and zero as different UI states. Synthetic mockup and browser fixtures must be labelled and must not appear as real data.

### D5. Route ownership and implementation map

The 20 page and error files observed in `apps/web/app` are mapped here. Shared role-dependent routes must be exercised in each relevant role instead of cloning separate pages. `app/version/route.ts` is not a visual surface and stays unchanged.

| Surface family | Existing routes / modules | Main UI boundaries and intended outcome |
| --- | --- | --- |
| Public entry | `/`, `/labs` | `home-intro`, `lab-browser`, public shell; compelling product story and discoverable existing lab catalog |
| Identity | `/live`, `/onboarding/register`, `/onboarding/verify`, `/invitations/accept` | `sign-in-form`, `auth-card`, `onboarding`, account frame; predictable validation, recovery and explicit verified actions |
| Shared workspace | `/live/dashboard`, `/live/classes`, `/live/classes/[classId]` | `app-shell`, `workspace-navigation`, `live-shell`, `dashboard`, `class-screens`; role-aware context and clear next steps |
| TA authoring | `/live/classes/[classId]/invitations`, `/live/classes/[classId]/labs/new` | `class-screens`, `create-lab-form`, file hooks/parsers; clear form progression and honest imports |
| Lab and coding | `/live/labs/[labId]` | `student-lab`, `code-editor`, syntax spans, staff read-only lab summary; readable problem and bounded editing area |
| Submission details | `/live/submissions/[submissionId]` | submission screens/status/history; Student own or Administrator permitted read-only judge projection, with TA evidence remaining in its separate review workflow |
| TA review | `/live/labs/[labId]/reviews` | `review-queue`, `review-scope`, `saved-ta-decision`, publish control/appeals; navigable evidence and deliberate decisions |
| Results and appeals | `/live/labs/[labId]/result` | `published-result`, `published-result-view`, student appeals, TA appeals/grade adjustments where existing route places them; clear finalized feedback |
| Release | `/publication` | `release-results`, `publish-control`; authoritative readiness and deliberate finalization |
| Administration | `/admin/classes` | administration class and enrollment screens; explicit verified TA assignment and read-only assessment context |
| Operations | `/live/operations` | `operations-dashboard`, metrics, values and trace; authorized observer scope, measurement clarity and safe no-data handling |
| Recovery | `app/not-found.tsx`, `/live/not-found` | recovery panels, shared feedback; useful safe next actions without leaking a resource's existence |

### D6. Explicit visual verification and quality gates

Capture a reproducible baseline from the exact checkout using a local disposable/synthetic setup; if unavailable, record the blocked step rather than pretending a visual baseline was observed. Establish representative viewports 320, 768, 1024 and 1440 CSS px, long real-shaped fixture content, and 200% text zoom/keyboard review. For each of the 20 page/error files record desktop/mobile checks and each allowed role/state; shared routes require role-conditioned tests. Include a narrow code/evidence region, mobile controls, and accessible status labels, not screenshot similarity alone. Use the approved comps as visual reference with actual screenshots of the running build; never claim a mockup is implementation evidence.

Regression suite targets: `scripts/browser/ui-pages.test.mjs`, `onboarding.test.mjs`, `student-lab.test.mjs`, `ta-publish.test.mjs`, `release-results.test.mjs`, `published-result.test.mjs`, `appeals.test.mjs`, `operations.test.mjs`; related `apps/web/test/` suites for imports, guardrails, live views, role scope, submission recovery, health and result states. Extend tests when a new interaction is intentional, preserving old requirements rather than updating assertions for convenience. Add or update contract tests before any externally visible API behavior change; such change is outside scope and requires approval.

Run `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run security`, `npm run test:browser` and the offline `npm run test:pa6` where prerequisites are met. Use `node scripts/evaluation/sources.mjs verify evaluation/official` and inspect protected test/contract/workflow/eval diffs separately. Local integration testing must use a disposable database and the qualified sandbox, never deployment. Record executed, failed and skipped checks independently and identify exact SHA/build version for each real run.

## Risks / Trade-offs

- **[Visual churn before agreement]** → Require approved direction and landing comp before UI edits; let the design guide separate operation-first and persuasion-first surfaces.
- **[Style cascade across routes]** → Migrate coherent UI families incrementally; retain old rules until their last dependent route is verified, then remove dead CSS with evidence.
- **[Permission or publication regression]** → Keep data/query and mutation logic authoritative; test denied/read-only roles, unpublished/blocked states and existing confirmation/retry flows.
- **[Dense workflows on small screens]** → Allow bounded scrolling for source code or intrinsically wide data, stack regions in meaningful reading order and retain keyboard access.
- **[Operations graph misinterpretation]** → Keep real units, denominator and time scope; no fake values or unsupported metrics. Use existing data visualization primitives unless a new dependency is approved.
- **[Conflicts with PA#6 delivery]** → Keep the assessed release stable; use an isolated feature branch and avoid deployment until user approval and normal PR gates. Do not change other active OpenSpec proposals.
- **[Artificial churn from contribution metrics]** → Treat commits and diff counts as estimates (not quotas), commit coherent deliverable units after review/tests, and preserve readable code rather than maximizing line count.

## Migration Plan

1. Complete the Impeccable direction/comp gate on a dedicated branch; retain the baseline and version identity.
2. Implement shared tokens and primitives, then join the shell/navigation and each route family through the task order in `tasks.md`. Each family must remain usable at the end of its work package.
3. Run targeted regression for each package and continue to the next only when the package preserves existing behavior; run combined verification at the end.
4. Remove only obsolete styles/presentation code, document actual `DESIGN.md` and `docs/design/theme.md`, and record the route/state verification matrix with screenshots/output and SHA.
5. Use normal review and protected-branch rules. No deploy or marking release is authorized by this proposal. Roll back the frontend change by reverting the reviewed feature commits/PR to the known previous UI revision; no schema or backend rollback is planned.

## Open Questions

- The visual world and landing reference are locked as The usual; the quality bar is GitHub Classroom (historic), CodeGrade and Gradescope. Precise shared tokens, typography and complete role-conditioned baseline capture remain open. The approved direction is independent of the behavioral specs.
