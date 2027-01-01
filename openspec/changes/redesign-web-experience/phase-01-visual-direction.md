# Phase 1 - Accepted visual direction and handoff

## Decision record

- User selection: **The usual**, confirmed on the Impeccable decision page on 2027-01-01.
- Seed reference: `seed:7cc6178fba666c98`; selected the category-standard exit rather than the assigned concept or Impeccable pick.
- Selected sketch: `apps/web/.impeccable/mocks/decision/canon.html`; fixed 1440 × 900 concept viewport, not a screenshot of the running app. The byte-identical [archival copy](landing-reference.html) is stored with the OpenSpec change because Impeccable ignores its runtime mocks directory in Git. Verified both files have SHA-256 `5232dcac3f6882c23ff67d268292d7e3e7b26da1517d02d856f58a195c8f105d`.
- The decision round locked the code-led sketch; the persistent landing/showcase comp default is unchanged. The user selected the truthful visual composition here; rejected AI images are not approved comps. No implementation uses them.
- Product commitments: `apps/web/PRODUCT.md`. Directional design seed (not measured from implementation): `apps/web/DESIGN.md`.

## Canon quality bar

The user chose these references; their own design or functionality is not the redesign specification.

| Reference | Transferable quality | LeeTKOB-specific interpretation |
| --- | --- | --- |
| [GitHub Classroom](https://docs.github.com/en/education/manage-coursework-with-github-classroom) | Familiar coursework organization and clear assignment navigation | Recognizable course and lab context with existing role-scoped routes and invitation behavior. The official documentation reports Classroom closed on 2026-08-28; treat this as a historical reference, not a claim of current availability or a dependency. |
| [CodeGrade](https://help.codegrade.com/setup-assignment/grade-your-assignment/give-a-grade) | Legible code-assessment evidence, explicit automatic/manual contributions and released feedback | Keep the judge verdict distinct from checker findings and assigned-TA decisions. Explain only the existing grade calculation and published data. |
| [Gradescope](https://guides.gradescope.com/hc/en-us/articles/22249389005709-Grading-submissions-with-rubrics) | Focused grading task, nearby submission evidence and clear actions | Connect authorized source/evidence and individual TA decisions; preserve stale/conflict handling and deliberate publication, rather than adding a foreign rubric or changing permissions. |

## Surface strategies

| Route family | Mode | Primary composition and interaction |
| --- | --- | --- |
| Home | Persuade | Selected two-column landing: clear offer/sign-in on the left, genuine C++ example and labelled sample on the right, concise three-step workflow below. Retain existing meaningful navigation. |
| Catalog, auth and onboarding | Operate | One clear decision or form task per region; retain explicit acceptance, error, recovery and pending states. |
| Student | Operate | Task-first class/lab overview; adaptive problem/code workspace; distinguish judge status from own published result and appeal. |
| Assigned TA | Operate | Queue/readiness prioritized; adjacent authorized source and finding decision; a separate deliberate publishing confirmation. |
| Administrator and eligible operations observer | Operate | Clear role-scoped read-only inspection and permitted access-management actions; metrics retain scope and units. |
| Help and recovery | Read | Calm text hierarchy, concise explanation and permitted recovery action. |

## Landing direction brief

The public visitor must understand the existing product offer and be able to enter sign-in. Show the existing `Add two integers` C++17 demonstration and its sample input/output, explicitly a sample rather than a current or released grade. Keep human review and publication sequencing accurate: assigned staff review required findings and may release eligible grades; students do not publish.

Use the chosen cool-neutral/indigo reference without copying its exact hard-coded size or desktop-only geometry into production. Preserve the two-column composition at comfortable width, stack the action then lab preview on narrow displays, and keep code scrolling bounded. The signature interaction is the existing account-card sign-in transition, adapted to the new visual system; offer stable focus and reduced-motion behavior.

## Acceptance gates

- Validate the visual direction and new design seed against the exact chosen sketch and confirmed product scope; no production source edit is part of this document.
- Shared tokens, semantic state colors, component geometry and typography are verified and documented from actual code in Phase 2 and refreshed at final review; a seed alone is not evidence they passed.
- For the landing, compare the chosen sketch with actual rendered desktop/mobile screens at the appropriate implementation stage. The code-led selection is an observed fallback from the comp-led preference, not approval of the inaccurate generated images.
- Keep the incumbent baseline capture and required regression evidence open until obtained from a running build tied to the checkout.
- Keep all Student, TA, Admin and observer role bounds, API contracts, publication gates and existing controls unchanged.
