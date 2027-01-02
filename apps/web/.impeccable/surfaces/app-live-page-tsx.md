---
version: 1
slug: "app-live-page-tsx"
primary_target: "app/live/page.tsx"
related_targets:
  [
    "components/live/auth-card.tsx",
    "components/live/sign-in-form.tsx",
    "components/live/sign-in-view.tsx",
    "components/live/auth.module.css",
  ]
---

# Sign-in and account surface brief

- Target: app/live/page.tsx, components/live/auth-card.tsx, components/live/sign-in-form.tsx, components/live/sign-in-view.tsx, components/live/auth.module.css; mode: Operate.
- Audience: Student, assigned TA, Administrator, either entering with a verified email address or continuing an already recognized session.
- Task: confirm session safely, sign in, continue to the dashboard or explicitly switch account. Keep the existing verified account, cookie, CSRF, login redirect and native input semantics; preserve the shared account-card transition and registration route.
- Priority: one precise account card with clear heading, readable fields and decisive action, name and role when confirmed, visible recovery and registration. No new SSO, password-reset capability or records.
- Failure: announce safe generic login/session errors without rendering API-supplied detail, guard duplicate requests, conceal password on submit and clear after an attempt, restore useful keyboard focus. Never display stale identity or credential fields during the initial session check or logout. Keep a deliberate retry or sign-in path for transient session-check failures.

## Direction contract

**THESIS:** Get into the correct academic workspace through one clear, predictable account flow.

**OWN-WORLD:** Approved The usual with cool canvas, white card, navy text, primary indigo, semantic feedback and the existing bundled typeface.

**STORY:** Identify the entry state, enter credentials or continue as the recognized user, acknowledge errors locally and choose the legitimate next action. No decoration or fabricated data.

**FIRST VIEWPORT:** LeeTKOB home link, task heading, short useful context; then native fields and action, or truthful checking/recovery or confirmed identity and account actions. Compact spacing, natural wrapping and usable touch targets.

**FORM:** Existing approved world and named shared account-card transition; seed: none (pinned), owner confirmed full apps/web redesign without changing API or business rules.

**FINISH:** Review actual rendered states and document the verdict against DESIGN.md, retaining the existing shared palette and component vocabulary.
