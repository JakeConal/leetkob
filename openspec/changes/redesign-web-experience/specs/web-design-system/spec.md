# Spec Delta

## Purpose

Provide a consistent and accessible visual and interaction system across LeeTKOB's public and authenticated web interfaces, while preserving the hierarchy required for each workflow.

## ADDED Requirements

### Requirement: Consistent visual language

The web application SHALL apply the approved redesign's shared typography, spacing, colors, control treatments and status vocabulary across its public and authenticated screens. Role-specific and task-specific layouts SHALL retain appropriate information density and distinguish legitimate actions from read-only information.

#### Scenario: A user moves between workspace sections

- **WHEN** a user navigates between a dashboard, list, form and assessment detail
- **THEN** familiar navigation, controls and state treatments remain consistent while each page emphasizes its own primary task

### Requirement: Accessible interaction states

Interactive controls SHALL expose accessible labels and visible keyboard focus; validation, loading, disabled, error, success and permission states SHALL be understandable without relying solely on color. Critical confirmations SHALL preserve established focus entry, cancellation and return behavior.

#### Scenario: Keyboard confirmation and cancellation

- **WHEN** an eligible TA reaches and opens the existing publication confirmation using a keyboard
- **THEN** focus enters the confirmation safely, Escape or Cancel returns focus to the triggering control, and the final action remains separately deliberate

#### Scenario: A form submission fails

- **WHEN** the existing server or client validation reports a failure
- **THEN** the affected controls and message remain identifiable by keyboard and assistive technology, valid recoverable input remains available, and no success is displayed

### Requirement: Responsive reading and control order

The interface SHALL support narrow mobile and desktop viewports without losing required information or actions. At 320 CSS pixels and at increased text zoom, required controls SHALL remain reachable, with only intrinsically wide data or source code scrolling inside their own bounded regions.

#### Scenario: A narrow review or code workspace

- **WHEN** a user opens a multi-pane assessment surface at a width too small for its desktop arrangement
- **THEN** problem text, evidence, code and actions follow a coherent reading order, the page has no unintended horizontal overflow, and the code region can scroll independently

### Requirement: Honest reusable feedback

Shared feedback patterns SHALL distinguish loading, empty, stale, unavailable, denied and successfully completed states. They SHALL never represent unconfirmed server responses, protected information or fabricated measurements as successful evidence.

#### Scenario: Data refresh is unsuccessful

- **WHEN** a previously visible query fails to revalidate
- **THEN** the interface marks its data as stale or unavailable, provides the existing recovery action where supported and does not imply a newly confirmed state
