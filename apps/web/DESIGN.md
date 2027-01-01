---
name: LeeTKOB
description: An approachable, precise programming-lab assessment workspace.
colors:
  canvas: "#fafbfc"
  surface: "#ffffff"
  surface-subtle: "#eaeff7"
  surface-code: "#f2f5fa"
  ink: "#162039"
  muted: "#56637a"
  rule: "#dce3ec"
  control-border: "#718198"
  primary: "#3658cf"
  primary-hover: "#2c49b1"
  primary-pressed: "#233b93"
  primary-soft: "#e8eefc"
  on-primary: "#ffffff"
  focus: "#3658cf"
  selection: "#dce6ff"
  success: "#166534"
  success-soft: "#e8f5ec"
  warning: "#8a4a05"
  warning-soft: "#fff3dc"
  info: "#1e4f8a"
  info-soft: "#eaf3ff"
  danger: "#a32936"
  danger-soft: "#fcecef"
  neutral: "#4b5563"
  neutral-soft: "#eff2f5"
typography:
  body:
    fontFamily: '"LeeTKOB Host", Arial, sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontSize: "0.75rem"
  metadata:
    fontSize: "0.875rem"
  lead:
    fontSize: "1.0625rem"
  title:
    fontSize: "1.5rem"
    fontWeight: 700
    letterSpacing: "-0.015em"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
rounded:
  small: "6px"
  control: "8px"
  panel: "14px"
spacing:
  step-1: "4px"
  step-2: "8px"
  step-3: "12px"
  step-4: "16px"
  step-5: "24px"
  step-6: "32px"
  step-7: "48px"
  step-8: "64px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.metadata}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-primary-active:
    backgroundColor: "{colors.primary-pressed}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.metadata}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
  field-control:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  status-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    typography: "{typography.metadata}"
    rounded: "{rounded.small}"
    padding: "4px 8px"
  navigation-active:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-pressed}"
    typography: "{typography.metadata}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  feedback-error:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
  confirmation:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "16px"
  recovery-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "32px"
---

<!-- Phase 2.7: token and component documentation reflects the shared implementation, with the Impeccable design sidecar generated from it. The complete route-family and final whole-product audit remain due later. -->

# Design System: LeeTKOB

## Overview

**Creative North Star: "The usual" — clear academic workspace.**

Students use the platform in classrooms and on their own laptops, while TAs and administrators may spend extended sessions reading code, evidence and dense records. Prefer a bright, cool-neutral working surface with restrained indigo for meaningful actions. The familiar conventions should feel deliberate: labels are concrete, controls are unmistakable, and work can continue without switching visual vocabulary between roles.

The approved visual reference is `.impeccable/mocks/decision/canon.html` (byte-identical archived copy: `openspec/changes/redesign-web-experience/landing-reference.html`, relative to the repository root). GitHub Classroom (historic), CodeGrade and Gradescope set the owner's craft bar for course organization, code/evidence clarity and assessment workflows; LeeTKOB retains its own layout and behavior. No third-party interface is to be copied.

**Key Characteristics:**

- Cool white and pale neutral surfaces, high-contrast dark text and a focused indigo accent.
- Typography leads hierarchy; spacing and rules group related content before decoration.
- A readable, task-specific code/evidence workspace; a familiar navigation model for role-specific screens.
- Status text remains explicit, including processing, unknown, review, blocked and released states.

## Colors

Use a restrained color strategy. The approved sketch's six colors now drive `app/design-tokens.css`. White is a working surface, the cool canvas separates the page from a panel, and the pale structural surface groups secondary content. The distinct control-border meets non-text contrast on those backgrounds; the lighter rule is a decorative separator, not the sole boundary of an input.

The state pairs retain their established text values and backgrounds. Numeric contrast checks cover the primary text/actions, state pairs, source syntax on the light code surfaces, and focus/control boundaries. These checks are not a complete rendered accessibility audit.

**The Action Rule.** Indigo marks primary actions and the active destination, not every panel or label. Reserve semantic hues for genuine states; pair them with text and, where useful, an icon. A passed sample does not mean an assignment has a released grade.

## Typography

Use the bundled Host Grotesk variable font, registered as `LeeTKOB Host`; it is already licensed and hosted by the project. Maintain a readable system fallback and a separate monospace stack. Body, lead, metadata, labels and titles use the implemented rem-based roles from the token sheet. Display sizes remain responsive and route-specific. Verify at narrow widths and 200% zoom during the route and accessibility migrations.

Display typography is limited to persuasive public entry. Authenticated workspace headings lead with the task, followed by short section headings and consistent body/label styles. Keep source code, test input/output and trace identifiers aligned in monospace, with restrained syntax highlighting.

## Layout

Use a predictable navigation and content grid with a purposeful distinction between primary workspace, supporting context and page actions. Public landing follows the selected split composition; operational surfaces prioritize stable task regions, readable data tables and the smallest useful number of panels.

Student: make assignment, code, sample and submission outcome accessible without hiding requirements.

TA: connect review findings, source evidence, decision and release readiness; keep the most consequential action distinguishable from ordinary review.

Administrator: prioritize authorized class context, teaching access and read-only oversight; operator metrics preserve their units, time window and unknown values.

Narrow viewports stack companion regions in task order, preserve all controls, and confine horizontal scrolling to intrinsically wide code or tables when necessary. Verify at 320, 768, 1024 and 1440 CSS px.

## Elevation & Depth

Use tonal separation and thin structural rules for most regions. Use low, quiet elevation only when overlap or focus context justifies it; dialogs and menus should be distinguishable from the background. Avoid ornamental shadows in dense workspaces.

## Shapes

Use consistent modest rounding and ordinary, recognizable interactive shapes. The shared control radius is 8px and the representative landing/account panel radius is 14px. Control heights are 44px minimum and 48px comfortable. The existing landing preview border interaction and Student editor submission/summary colors remain explicitly transitional until their route-specific migrations can update the legacy visual assertions. Do not treat these exceptions as new primitives. Use borders and readable state labels, not color alone.

## Components

### Native controls

`app/controls.css` provides the shared interactive treatment; the familiar `.live-button`, `.live-field`, `.primary-action` and `.secondary-action` styles are compatibility aliases, not additional palettes. The base button and field sizes are 44px and 48px respectively. Compact actions reduce inline padding, not target height. Use the tokenized focus outline, primary hover/pressed colors, and neutral disabled surface. Place real actions in natural keyboard order; do not add `tabIndex` to native controls.

| Component       | Import path (relative to `apps/web`) | Use                                                                                                                                                                                                                                                                                |
| --------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ActionButton`  | `components/ui/actions.tsx`          | Native button, `type="button"` by default. Set `type="submit"` for deliberate form submission. `variant="secondary"`, `compact`, `block` and `pending` are supported. Pending disables the action and sets `aria-busy`; caller owns the request, guard and truthful visible label. |
| `ActionLink`    | `components/ui/actions.tsx`          | Next.js link with the same visual variants. Use a link only for navigation and keep its actual `href`, including internal transitions.                                                                                                                                             |
| `InputField`    | `components/ui/fields.tsx`           | Native typed input with explicit `id` and `label`. Pass the existing name, type, inputMode, autocomplete, constraints, value and handler as native props.                                                                                                                          |
| `SelectField`   | `components/ui/fields.tsx`           | Native select with actual option children, including disabled and required states. Keep the browser's keyboard and type-ahead behavior.                                                                                                                                            |
| `TextareaField` | `components/ui/fields.tsx`           | Native multiline prose input with rows, value, maxLength and vertical resize. Do not use this for the highlighted code editor.                                                                                                                                                     |

Each field supports optional `description`, `error` and `fieldClassName`. Descriptions and errors live outside the label and are related through `aria-describedby`; errors set `aria-invalid` and render an alert. Existing form-level error IDs are retained and deduplicated. Do not repeat an already-announced error as a second alert or invent field-specific failure information when a response is form-level. Use required, disabled and readonly as native attributes. The native review-filter checkbox uses the shared `.lk-checkbox` label: a 44px-high input and clickable wrapping label preserve native keyboard selection and focus. Password segments, file imports, review choice groups, source editors, navigation and publication confirmations retain their specialized semantics; their layout or workflow redesign belongs to subsequent phases.

### Data surfaces

`app/data-surfaces.css` is the shared data presentation layer. Existing `.live-panel`, `.live-status`, `.live-table`, `.live-rows` and `.problem-tabs` classes remain compatibility aliases. Prefer contextual headings, full text and native lists/tables to a grid of decorative cards.

| Component                    | Import path (relative to `apps/web`) | Use                                                                                                                                                                                                                            |
| ---------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Panel`                      | `components/ui/surfaces.tsx`         | Tokenized working surface, `section` by default. Set `as="article"`, `as="aside"` or `as="div"` to retain the content's meaning. Supply the existing heading and label.                                                        |
| `RecordList`                 | `components/ui/surfaces.tsx`         | Native list with full record text and existing links or controls inside `li` elements. Keep the list's task-specific row arrangement.                                                                                          |
| `StatusCue`                  | `components/ui/surfaces.tsx`         | Label plus semantic tone: neutral, ok, bad, warn, info. Use `role="status"` only for an actual announcement, not every table cell. Preserve existing outcome labels; the component never infers a verdict.                     |
| `EmptyState`, `LoadingState` | `components/ui/surfaces.tsx`         | Actual data absence and in-progress reads are different messages. Loading announces the caller's label; empty state should explain the absence and provide existing next steps where appropriate.                              |
| `DataRegion`                 | `components/ui/data-region.tsx`      | Named, keyboard-focusable scroll container; `panel` adds the shared surface and `bounded` limits block size to 20rem.                                                                                                          |
| `DataTable`                  | `components/ui/data-region.tsx`      | Native table with caption/header scopes; default stack layout uses meaningful `data-label` values on mobile. `layout="wide"` keeps the grid for imports and other intrinsically wide data (36rem minimum inside `DataRegion`). |
| `CodeRegion`                 | `components/ui/data-region.tsx`      | Native preformatted, escaped and independently scrollable code or sample I/O. Supply a meaningful accessible label. Never use for editing.                                                                                     |
| `LoadMore`                   | `components/ui/pagination.tsx`       | Secondary native action for caller-owned cursors; use actual pending and idle labels. Preserve the caller's existing request and disable guards.                                                                               |
| `TabList`, `TabPanel`        | `components/ui/tabs.tsx`             | Controlled tabs with linked IDs, selected state, roving tab index, Arrow Left/Right, Home/End and one visible panel. Caller supplies the allowed tabs and owns data loading or lazy mount rules.                               |

Stack records without dropping fields; keep only wide table/source content in scroll regions. The tab panel must have a zero minimum inline size to prevent long source content from widening surrounding grid tracks. Import tables retain the full data, including text states and byte counts. The static development preview (`node --import tsx apps/web/scripts/preview-data-surfaces.tsx` from the repository root) renders these real components at `http://127.0.0.1:31064/` without a user session or API. It verifies presentation only; it is not a replacement for the existing authenticated browser tests.

### Feedback and confirmation

`app/feedback.css` pairs the existing semantic foregrounds with their light surfaces, a full border, the shared 8px radius and 16px body text. Long messages wrap without clipping. Feedback stays beside the action or data that produced it rather than disappearing in a global toast. Do not infer success from a ready state, an HTTP connection, a queued receipt or a model finding.

| Component            | Import path (relative to `apps/web`)    | Use                                                                                                                                                                                                                                                                                                                    |
| -------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Feedback`           | `components/ui/feedback.tsx`            | Persistent message, paragraph by default or `as="div"` for structured content. Select `neutral`, `info`, `success`, `warning` or `error` from the actual outcome. Announcement is independent: `none` for existing context, `polite` for progress or confirmed success, `assertive` for a failure requiring attention. |
| `InlineConfirmation` | `components/ui/inline-confirmation.tsx` | Non-modal, named and described group for a consequential action. Cancel receives focus first, confirmation follows in native Tab order. Escape cancels only while idle; both actions disable while pending and the wait message receives focus. At narrow widths the actions stack with 44px minimum height.           |

Keep field errors connected to their input and do not announce the same message twice. Keep record statuses in `StatusCue`, data loading in `LoadingState` and specialized draft/editor state in its task region. For a confirmation, the caller restores focus to the original enabled control on cancellation, the blocking explanation if it becomes unavailable, or the actual completion status after a confirmed result. If a fresh readiness read fails, omit every publication action and stale readiness fact until a successful read. A failed confirmation retains the established “Publication not completed” region; the explicit “Publication not confirmed” warning distinguishes an unknown server outcome from a definitive refusal. The caller is responsible for authorization, request guards, idempotency, retries, and truthful messages; neither primitive sends a request. Phase 2.4 keeps the existing inline publication flow rather than adding a modal or timed toast. A future modal, if actually needed, must use native dialog semantics and define initial and returned focus.

### Workspace navigation and account

`app/workspace-shell.css` owns the responsive chrome instead of mixing navigation rules into the catalog and editor styles. `WorkspaceFrame` in `components/app-shell.tsx` defines the single reading order: skip link, masthead, navigation, main task, optional context rail, footer. The masthead remains sticky; desktop navigation stays below it with its own bounded scroll when necessary. The rail is 224px at full desktop width and 176px at narrower desktops. Below 700px the links form a wrapping grid, and the wide lab workspace uses the full content width below 1050px. At 375px and smaller, an odd final item spans both navigation columns to avoid an orphaned, cramped destination.

`lib/live/workspace-navigation.ts` retains the permitted destinations and determines whether the current URL is the destination page or a nested location. `WorkspaceNavView` renders one native list of links, with at most one `aria-current`. The selected indigo border and tint carry across ordinary and lab routes; the existing editor-specific red accent remains confined to its own practice content. Selection does not change the font metrics. Direct links still depend on the route's server authorization, not the rail.

`AccountControls` uses an inline account group rather than a hidden popup. The dashboard identity link displays the name, role and a decorative initial; the full name remains in the link and its title for long names. Sign out remains a separate, visible 44px native button; a recognized account without CSRF proof instead gets Sign in again. A pending/closing or failed identity read cannot display an obsolete signed-in role. The client adapter uses the same session-scoped current-user query key as protected routes and calls the existing session logout; no API contract changes. This does not confer access or introduce observer navigation.

### Route loading and recovery

Use `RecoveryPanel` in `components/ui/recovery.tsx` for a whole-page or named inline recovery region. It supplies one real heading, an optional short state label, the explanation, and native recovery actions. Full route failures use an `h1`; existing page sections choose an `h2` or `h3`. The tokenized `app/recovery.css` keeps the panel at a readable width, wraps long detail text, and stacks 44px-minimum actions at narrow sizes. No generic full-page modal or decorative error illustration is needed.

`PageLoading` exposes one polite status followed by a static, accessibility-hidden skeleton. It does not invent an identity, record, score or action. Small in-place waits retain `LoadingState`. Loading must not hide an uncaught mutation failure or replace real populated content during a normal background read.

`LiveReadError`, `SignInRecovery`, `NotFoundRecovery` and `RolePanel` compose the primitive with real route destinations. A failed identity read or 401/403/concealed 404 must not render previously visible protected content or private problem detail. An ordinary transport failure on a later page can retain previously authorized records with a retry. A retry is opt-in and only re-reads data; mutation confirmation, idempotency, publication readiness, token handling and server authorization remain with their existing owners. Missing verification/invitation links provide only their safe recovery actions, without exposing a token or a form.

## Do's and Don'ts

### Do:

- **Do** retain the selected familiar academic visual language and the LeeTKOB identity.
- **Do** give each role its legitimate next task, preserve keyboard focus, and keep the source/evidence context close to its interaction.
- **Do** test contrast, error recovery, long content, responsive stacking and reduced motion with real-shaped synthetic data.
- **Do** distinguish sample verdicts, checker findings, TA decisions and published grades.

### Don't:

- **Don't** copy an existing product's proprietary screen arrangement, branding or custom artwork.
- **Don't** replace meaningful evidence or blocked/no-data states with decoration or fabricated metrics.
- **Don't** introduce a new service capability, change authorization or expose private evidence through a presentation redesign.
- **Don't** imply publishing is automatic or a Student action; keep the assigned-TA publication gate intact.
