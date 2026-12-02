# Workspace-wide UI polish

## Scope

Updated the shared current UI without replacing its red/black/white Swiss
identity or changing API, authorization, privacy, onboarding, publication,
submission, review or model behavior.

- Increased undersized controls/metadata to readable type; aligned common
  spacing and control heights across route styles.
- Added a responsive account-guidance frame to sign-in, registration,
  verification and invitation pages.
- Improved class rows and small-screen catalog tables while retaining labels,
  navigation and role destinations.
- Added Create lab's four-section index and moved its submit actions back into
  normal flow so they cannot cover form fields.
- Added whole-lab review status summaries, stacked labelled admin/invitation/
  result tables, a themed root 404 and clearer signed-in guidance.
- Preserved read-only administrator boundaries and owner-only grade projection.

## Verification

The test fixtures are synthetic and local; the pages were inspected at 320px,
768px and 1440px widths. The browser audit checks overflow, visible controls
below 44px, control text below 14px, exactly one main heading, browser
exceptions and accidental mutations on every representative route.

- Web unit tests: **48/48 passed**.
- Combined browser tests: **61/61 passed**, covering release results, editor,
  onboarding, publication/result privacy and 21 responsive route states.
- Web typecheck, ESLint and production build passed.
- Prettier and `git diff --check` passed.
- No real submissions, decisions, publications, messages or model calls were
  made for the UI inspection.

The first responsive audit caught catalog controls under 44px, 10–12px control
text, clipped admin email addresses, a sticky Create lab action obscuring form
content, and overflow from visually hidden file inputs. Those were corrected.
