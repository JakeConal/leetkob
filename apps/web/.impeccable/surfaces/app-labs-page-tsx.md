---
version: 1
slug: "app-labs-page-tsx"
primary_target: "app/labs/page.tsx"
related_targets:
  [
    "components/lab-browser.tsx",
    "components/home-intro.tsx",
    "components/lab-catalog-view.tsx",
    "app/labs/lab-routes.module.css",
  ]
---

# Labs catalog surface brief

- Target: app/labs/page.tsx, components/lab-browser.tsx, components/home-intro.tsx, components/lab-catalog-view.tsx, app/labs/lab-routes.module.css; mode: Operate.
- Audience: an enrolled Student finding a task, a TA opening assigned work or creating a lab, a read-only Administrator browsing authorized classes, or a guest entering sign-in.
- Task: choose the class, search already loaded records or change availability, open the real lab; preserve the existing class/list API, cursor and role boundaries.
- Priority: compact role context, class-first filter toolbar, explicit loaded-result summary, native table with real status/deadline/revision; no fabricated totals, examples or grades.
- Failure: show named loading/recovery; deny access without old controls or records; preserve loaded records only on transient failures; distinguish empty page with a continuation cursor from empty class.

## Direction contract

**THESIS:** Open the right class lab without scanning an oversized introduction or disconnected filters.

**OWN-WORLD:** Approved The usual, cool neutral surfaces, indigo selections, existing native controls, light working table and restrained semantic status cues.

**STORY:** Identify the legitimate role action, choose class, filter loaded results, open a lab or deliberately load another page; recover from empty or unavailable data.

**FIRST VIEWPORT:** Compact heading and role actions then class/search controls, availability group, loaded summary and record table. Stack controls and preserve labelled record fields as space contracts.

**FORM:** Existing approved world and catalog structure; seed: none (pinned), owner confirmed full apps/web redesign preserving existing API and business rules.

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
