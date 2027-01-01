---
version: 1
slug: "app-page-tsx"
primary_target: "app/page.tsx"
related_targets: ["app/landing.module.css"]
---

# Landing surface brief

- Target: `apps/web/app/page.tsx` and `apps/web/app/landing.module.css`; mode: Persuade.
- Audience and job: an applicant or enrolled user needs to understand this programming-lab platform and enter sign-in; existing lab navigation remains discoverable.
- Proof: the existing labelled example task and C++17 solution, sample input 2 3, sample output 5, and a concise explanation of the actual post-publication TA-reviewed feedback workflow.
- Boundaries: do not change API, authorization, publication semantics, existing sign-in/account routes, or product claims. No third-party UI copied; the approved sketch is a concept, not a rendered production page.
- Responsive states: two-column composition when comfortable; stacked primary action before the specimen on narrow screens; preserve keyboard focus, bounded code scrolling and reduced-motion alternatives. Adapt the existing account-card view transition to the new system.
- Quality bar: GitHub Classroom (historic), CodeGrade and Gradescope; see `phase-01-visual-direction.md` for the approved reference interpretation.

## Direction contract

**THESIS:** Make the programming-lab offer and its evidence immediately intelligible. Prefer the deliberately familiar category standard over ornamental metaphors and generic, unverifiable product claims.

**OWN-WORLD:** Cool white and pale neutral canvas, navy ink, restrained indigo actions, precise type hierarchy, modest corners, ordinary controls with legible state text, and an inset monospace source preview.

**STORY:** Read the offer, see the existing example task with a sample verdict, understand that final feedback follows assigned-TA review and publication, and sign in.

**FIRST VIEWPORT:** Follow the selected `.impeccable/mocks/decision/canon.html` 1440 × 900 sketch: slim branded nav with sign-in, left-aligned large headline and primary action, right-hand task/solution/sample preview, then the three-step workflow. At narrow widths stack logically; use the existing account-card transition as the signature action with reduced-motion fallback.

**FORM:** The usual (category-standard exit, selected instead of the ordered grounded list), `seed:7cc6178fba666c98`. Decision round code-led, locked HTML sketch; persistent comp-first preference unchanged.

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
