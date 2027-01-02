---
version: 1
slug: "app-onboarding-verify-page-tsx"
primary_target: "app/onboarding/verify/page.tsx"
related_targets: ["components/live/verification-view.tsx"]
---

# Email verification surface brief

- Target: /onboarding/verify; mode: Operate. Audience: prospective student with a one-use verification email link.
- Task: open link, enter display name and password, finish account or recover from an unavailable link. Preserve fragment stripping, POST token only in body, session acceptance and redirect to /live/classes.
- Priority: focused bounded form in existing workspace shell; consistent controls and password guidance, safe feedback, hidden credential during requests, clear attempted password, retain display name for correction. Missing or rejected link must not render editable credential fields; safe registration recovery and sign-in for already-completed accounts.
- Responsive: preserve existing navigation and account context, wrap long names and actions, no horizontal page overflow.

## Direction contract

**THESIS:** Complete the verified account with clarity and no leaks of the one-use token or credentials.

**OWN-WORLD:** Approved The usual; cool background, white task panel, indigo action, navy type and tokenized semantic feedback.

**STORY:** Open link, complete identity and password, explicit submit, recover safely from missing/invalid/rejected links. No invented steps or capability.

**FIRST VIEWPORT:** Existing workspace shell, task heading and short guidance, labelled fields and action; or bounded link recovery with a real destination.

**FORM:** Pinned approved world, existing role/session boundaries and one-use contract; no new direction roll.

**FINISH:** Verify missing, malformed, reload, expired, rejected and successful cases, keyboard and small screens; distinguish component checks from integrated evidence.
