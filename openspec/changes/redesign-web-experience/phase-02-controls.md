# Phase 2.2 — Accessible native controls

2027-01-01 · `codex/redesign-web-experience` · base `813940de9ab6e0518fa8c942f95cfef9eb417018`

## Impeccable / OpenSpec implementation

The branch contains the eight prior planning and foundation commits. Using Impeccable context, `extract`, `operate` and the craft floor, reuse the approved **The usual** direction rather than selecting a new look. Repeated native actions and labeled fields from public entry, account flows, class browsing, lab authoring, appeals, review and operations are the extraction candidates. Preserve the existing CSS aliases for feature-specific class selectors. OpenSpec `web-design-system` requirements for accessible interaction states, existing form error recovery and responsive reading order remain the acceptance contract.

- The root imports `app/controls.css`. Shared button, link, label and native field rules replace duplicated public/live/practice rules. Indicate hover, pressed, keyboard focus, invalid, disabled, readonly and placeholder states with existing semantic tokens. Compact actions retain their target height. Native select, checkbox and radio semantics are preserved; the file import target and source editor retain their dedicated implementations.
- `components/ui/actions.tsx`: `ActionButton` renders a real button, defaults to non-submit, and accepts visual variants. Pending requests remain disabled and expose `aria-busy`, using the caller's existing label. `ActionLink` remains a Next.js link with its original href. Neither component changes role gates or issues API calls.
- `components/ui/fields.tsx`: `InputField`, `SelectField` and `TextareaField` render explicitly associated labels and native properties including refs, required, name, autocomplete, options and length constraints. Optional help/error messages use descriptive IDs, merge existing `aria-describedby` values and expose invalid messages without including them in the label. The existing submission-lookup validation now points to the affected control; its validator and query behavior are unchanged.
- 89 explicit wrapper usages: 47 `ActionButton`, 19 `ActionLink`, 15 `InputField`, 4 `SelectField`, 4 `TextareaField`. Migrated sign-in/onboarding, dashboard/classes, authoring, review/appeals, grade adjustments, release selectors and operations. Catalog controls inherit the shared CSS aliases. Not every route-specific control has migrated to a wrapper; groups with special layout, code editing, file drop, navigation and publication confirmation remain owned by their later phases. No new dependency, API, domain or permission change.
- Documented component paths and usage in `apps/web/DESIGN.md` and `docs/design/theme.md`. Full component sidecar and finish review remain due after the broader migration.

## Verification of the working tree

| Check | Result |
| --- | --- |
| New component tests | 6/6 passed. Tests assert real link/button elements, explicit submit, pending/disabled, native input constraints, label and helper/error associations, selected/disabled option and recovery text/textarea constraints. |
| Full web unit suite | 87/87 passed, including 81 incumbent tests. |
| Web TypeScript and web-wide ESLint | Passed, no warnings. |
| Web production build | Passed twice; second build includes mobile password segment fix. |
| Changed-file Prettier, `git diff --check`, local OpenSpec strict validation | Passed. Impeccable `design-lookup ActionButton` resolves the newly documented component path and usage. |
| Public sign-in, 1440 and 320 CSS px | No horizontal overflow. Email, password, toggle and submit all measured 48px after the fix. Tab moved from email to password to Show/Hide to Sign in, the focused action showed an indigo outline, and Space switched the native password type and accessible name in both directions. A non-email value produced a native type mismatch; password's required attribute remained present. No credential was submitted. |
| Public registration, 320 CSS px | Followed the Create an account link; actual named email input and submit action rendered with no horizontal overflow. No registration request sent. |
| Role-conditioned browser regression | Attempted 6 existing modules (`ui-pages`, `onboarding`, `student-lab`, `appeals`, `release-results`, `operations`). All stopped during module import with `ERR_MODULE_NOT_FOUND` for the already-declared Playwright dependency; no browser assertions executed. npm cache enumeration was also refused by filesystem permissions. No tests changed or skipped to obtain a pass. |
| Official evaluation inputs | 128 pinned files verified; no changes to existing tests, contracts, official inputs, verifier or CI. |

Visual inspection found the Show/Hide label wrapping in the fixed-width password segment at 320px. Retained unbroken short segment labels and adjusted ordinary action wrapping before the second render. Preview used an unused local API origin and port 31061; `/version` returned `{"commit":null}` (uncommitted working tree), not a deployed revision. Screenshots were inspected in the browser, not archived. The local server was stopped, and the build-only tracked Next environment declaration was restored.

## Acceptance and review boundaries

Tasks 2.1 and 2.2 remain open for authenticated fixture verification. Do not infer protected states from the public preview or fill this gate with mock evidence. With the pinned repository dependencies and Chromium installed locally, run the documented synthetic browser suites against a local production Next server (`scripts/LOCAL.md` and `scripts/browser/fixture.mjs`). Backend and real credentials are not needed for synthetic fixtures. Do not run against a deployment.

The code is ready for review as small meaningful commits: shared CSS, native primitives/tests, account forms, class/dashboard actions, lab/review forms, appeals/grade controls, release selectors, operations controls/errors, and documentation. The agent cannot write `.git`, so no new commit is claimed. The next package is 2.3 (panels, lists, tables and tabs); no additional surface work started here.
