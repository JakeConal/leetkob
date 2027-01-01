# Spec Delta

## Purpose

Help assigned teaching assistants author labs, review evidence and deliberately finalize assessment workflows, without changing the authority or semantics of any decision.

## ADDED Requirements

### Requirement: Discoverable class and lab authoring

Assigned TA views SHALL organize existing class context, invitations, lab creation, constraints and test imports into a comprehensible flow. Import previews SHALL distinguish sample and hidden tests, preserve the last valid file when a replacement fails and display the existing parser errors.

#### Scenario: A TA imports invalid content after a valid import

- **WHEN** an assigned TA replaces a previously accepted test or constraint file with content rejected by the existing parser
- **THEN** the previous valid preview remains intact, the invalid file is identified, and the form does not silently submit rejected data

### Requirement: Readable review evidence and decisions

Review queues and submission review SHALL preserve existing source and constraint grouping, authorized evidence, decision affordances and pending/count semantics. They SHALL distinguish deterministic and semantic findings without introducing prohibited bulk approval or obscuring the ambiguity of unsure findings.

#### Scenario: A TA inspects a finding

- **WHEN** an assigned TA opens an authorized review finding
- **THEN** the submitted source, referenced evidence, constraint and allowed decision are legible and connected; a proposed finding is not represented as a released deduction

#### Scenario: A finding becomes stale

- **WHEN** the existing API rejects a decision because its evidence or revision is superseded
- **THEN** the interface identifies the stale decision, provides the current refresh path and does not imply that the decision succeeded

### Requirement: Deliberate readiness and release interaction

Publication views SHALL present the deadline, counted-work processing, unresolved review blockers and existing authoritative readiness state distinctly. Unavailable readiness SHALL block the UI action. Eligible publication SHALL retain deliberate confirmation, idempotent transport retries and existing ownership and server authority.

#### Scenario: Zero pending reviews but unfinished work

- **WHEN** a lab has zero displayed pending reviews but judging, checking, sampling or other required processing is not ready
- **THEN** the interface presents the remaining blocker and prevents a premature publish action

#### Scenario: A publication response is uncertain

- **WHEN** a currently authorized TA makes an eligible deliberate publication request and the transport result is uncertain
- **THEN** any supported retry uses the existing attempt key, a definitive refusal requires a new deliberate attempt, and success is only shown from the authoritative result

### Requirement: Accountable appeal and adjustment interaction

TA appeal and grade-adjustment surfaces SHALL distinguish pending, resolved, adjusted and conflicting states. Existing reason, expected-revision, ownership and audit-history requirements SHALL remain visible and enforced; no interface action SHALL bypass them.

#### Scenario: An appeal decision conflicts with a concurrent change

- **WHEN** the current assigned TA submits a decision with a stale revision
- **THEN** the existing conflict is explained, the current authorized data can be refreshed, and the page does not overwrite the winning decision or imply an uncommitted grade change
