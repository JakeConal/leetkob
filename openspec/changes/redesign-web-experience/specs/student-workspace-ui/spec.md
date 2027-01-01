# Spec Delta

## Purpose

Help students complete programming labs, safely recover their editing work, understand their own submission states and review authorized final feedback.

## ADDED Requirements

### Requirement: Task-focused lab reading and coding

The student lab workspace SHALL make the description, constraints, sample tests, source editing and permitted submission actions easy to find during the same task. The code workspace SHALL preserve the supported language, source limits, submission rules and sample-only view.

#### Scenario: A student reads and solves a lab

- **WHEN** an enrolled student opens a current lab
- **THEN** the problem statement, constraints and sample tests are readable, the C++17 editor is usable, and only the student's existing permitted execution and submission actions appear

### Requirement: Draft continuity

The redesigned editor SHALL retain the existing local draft behavior, storage failure feedback and conflict resolution. Layout changes and navigation SHALL NOT silently discard a draft or overwrite a different tab's saved version.

#### Scenario: Another tab has changed a saved draft

- **WHEN** the existing draft conflict mechanism detects differing versions
- **THEN** the student can distinguish the conflict, chooses the version to keep and is not shown a false saved state

### Requirement: Understandable submission progress

Submission history and detail SHALL distinguish queued, processing, final and unavailable states with visible labels and accessible feedback. They SHALL preserve existing polling and paginated history, verdict meanings and safe judge projections, including during retries.

#### Scenario: A queued submission finishes

- **WHEN** a student has an owned submission that transitions to a final judge verdict
- **THEN** the interface reflects the updated verdict without requiring manual reload and does not reveal hidden tests, provisional grades, checker evidence or other students' data

### Requirement: Clear published feedback and appeals

The result view SHALL distinguish unpublished, released, adjusted and unavailable states; released grades and evidence SHALL come only from the existing owner-scoped projection. Deduction, version and appeal controls SHALL remain traceable to the authorized source and existing appeal rules.

#### Scenario: Publication and subsequent appeal feedback

- **WHEN** an enrolled student opens their own released result and later receives a decision on an eligible appeal
- **THEN** the visible grade, effective deductions, confirmed evidence and appeal status remain understandable and their current server-confirmed values are displayed without exposing internal review proposals

#### Scenario: The lab is not yet published

- **WHEN** a student opens their result before publication
- **THEN** the interface explains that final feedback is not yet available without showing a provisional grade or an appeal control
