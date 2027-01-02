---
version: 1
slug: "app-invitations-accept-page-tsx"
primary_target: "app/invitations/accept/page.tsx"
related_targets: ["components/live/invitation-view.tsx"]
---

# Invitation acceptance surface brief

- Target: /invitations/accept; mode: Operate. Audience: invited students; staff arriving via an incompatible account.
- Task: open invitation, authenticate the invited account, explicitly join, then navigate to classes. Opening a link or signing in never enrols.
- First viewport: existing workspace shell and bounded account task panel; label sign-in and joining as separate actions, show the currently confirmed student identity, provide one primary action and truthful account-switch recovery.
- States: opening link, missing/malformed link, account check, sign-in failure, wrong role, ready, joining, generic unavailable invitation, capacity/rate refusal, unknown outcome with same-key retry, confirmed and already-enrolled receipt.
- Responsive: 320px through desktop, long display and class names, keyboard, reduced motion and forced colors. No credential, token or raw API error in feedback.

## Direction contract

**THESIS:** Make a consequential class membership action explicit, attributable to the correct account and recoverable.

**OWN-WORLD:** Approved The usual, cool background, white task panel, indigo action, navy typography, shared account controls and semantic feedback.

**STORY:** Sign in if needed, confirm identity, deliberately join, see server-confirmed membership or a recovery action.

**FIRST VIEWPORT:** A single focused panel with one primary action and clear account context; no placeholder class or invented invitation details.

**FORM:** Pinned approved direction; preserve API role, CSRF, fragment and idempotency contracts.

**FINISH:** Verify long content, safe feedback, session changes, same-key retry, keyboard and narrow widths; separate synthetic component evidence from integrated regression.
