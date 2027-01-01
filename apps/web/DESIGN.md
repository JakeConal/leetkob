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
---

<!-- Phase 2.1: foundational tokens now reflect app/design-tokens.css. This is a staged implementation, not the final system audit. Component documentation and the Impeccable sidecar are due after shared component migration. -->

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
