---
version: 1
slug: "app-onboarding-register-page-tsx"
primary_target: "app/onboarding/register/page.tsx"
related_targets: ["components/live/registration-view.tsx"]
---

# Registration surface brief

- Target: /onboarding/register; mode: Operate. Audience: prospective verified students; TA access remains assigned by administrators.
- Task: enter an email, request a verification link, check inbox, explicitly resend or use another email. Preserve the neutral 202 response and the named account-card transition to sign-in. No new authentication or mail capability.
- Priority: a single consistent entry card; truthful accepted-request guidance, explicit next steps, no confirmation that an account exists or mail was delivered. Native controls, 44px targets, safe errors, stable email during pending, no duplicate requests.
- Responsive: compact centered card on wide screens, start-aligned on narrow and short screens, natural wrapping and visible focus.

## Direction contract

**THESIS:** Request a verified student account without uncertainty about what to do next or revealing account existence.

**OWN-WORLD:** Approved The usual: cool canvas, white card, indigo action, navy readable typography and existing semantic feedback.

**STORY:** Email entry, accepted-request inbox guidance, deliberate resend or corrected address, existing sign-in link.

**FIRST VIEWPORT:** Brand, task title, concise verified-student/TA explanation, native email input and request action or neutral inbox instructions and recovery actions.

**FORM:** Pinned approved world and existing account-card transition; no new direction roll. No API or business changes.

**FINISH:** Verify all states, narrow widths, focus, rejected and duplicate actions, and neutral response against existing sign-in and registration tests.
