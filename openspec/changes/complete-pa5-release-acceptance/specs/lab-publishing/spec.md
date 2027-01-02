# Spec Delta

## ADDED Requirements

### Requirement: Production publication remains isolated from compatibility data

Production whole-lab publication SHALL use `POST /v2/labs/{labId}/publish` with durable state, current session and assigned-TA authorization, Origin/CSRF checks and an idempotency key. The unversioned PA#2 endpoint SHALL retain its existing behavior and SHALL NOT publish production state.

#### Scenario: A compatibility request is sent during marking

- **WHEN** a caller invokes the historical unversioned publication route
- **THEN** it cannot change the production lab, roster, grades or appeal history

#### Scenario: A student or unrelated TA attempts production publication

- **WHEN** that caller posts directly to the production route
- **THEN** the server refuses the operation using the documented role or concealed-ownership error, irrespective of UI controls

#### Scenario: A previously authorized TA retries after reassignment

- **WHEN** a TA who no longer belongs to the class sends the original successful production Publish key
- **THEN** current authorization conceals the lab before any stored response is returned

### Requirement: Production publication requires finalized admissions and reviews

Production publication SHALL wait for the server deadline, finalized admissions, terminal current judge/check work and all required TA decisions, including violation, unsure and rounded-up random 10% pass-pair reviews. No model output or automatic retry SHALL bypass these conditions.

#### Scenario: Processing or a required review remains pending

- **WHEN** an assigned TA attempts Publish after the deadline while one current job or required review is unfinished
- **THEN** the documented readiness conflict is returned and no publication or student-grade snapshot commits

#### Scenario: Admissions race with publication

- **WHEN** a request received before the deadline is finalizing while a TA attempts Publish
- **THEN** publication does not omit the eligible accepted submission or expose a partial grade set

#### Scenario: Only superseded work remains queued

- **WHEN** the deadline has passed, admissions are final, every counted submission is ready and only an older superseded submission is still queued
- **THEN** the old job neither blocks publication nor contributes a grade or deduction to the published roster

### Requirement: Durable publication freezes the student feedback boundary

A successful production Publish SHALL atomically freeze the counted roster, grade versions and confirmed deduction evidence with actor and UTC time. Students SHALL see only their own published projection. Retrying the same successful key SHALL replay the original publication response without resetting the appeal window or recalculating marks.

#### Scenario: Publication fails midway

- **WHEN** any write in the publication transaction fails
- **THEN** the lab remains unpublished and no partial student grades, evidence snapshots or audit effects become visible

#### Scenario: Publication is retried after a process restart

- **WHEN** the same currently authorized TA retries a completed publication with the original key
- **THEN** the original publication metadata is returned exactly once, with unchanged publication time and initial grade history

#### Scenario: Two publication keys race

- **WHEN** two authorized requests with different keys concurrently publish the same ready lab
- **THEN** one creates the snapshot and the other returns `409 lab-already-published` without creating another grade version
