# Spec Delta

## Purpose

Turn private checker findings into deliberate revision-bound TA review, including an auditable random sample of passes before irreversible publication.

## ADDED Requirements

### Requirement: Complete mandatory review population

Every current counted Accepted violation and unsure SHALL require an explicit TA decision. The server SHALL also select a random ceil(10%) of current pass pairs, not the first arrivals. Sampling SHALL be persisted and finalized before Publish, with no redraw for an unchanged population.

#### Scenario: PA4-REVIEW-01 Fixed-seed sample

- **WHEN** a test supplies a fixed server seed and at least eleven pass pairs in several arrival orders
- **THEN** the expected two randomly ranked pairs require review, ordering does not choose the sample, and every violation and unsure remains required

#### Scenario: PA4-REVIEW-02 Refresh and changed work

- **WHEN** the queue is refreshed unchanged or new current findings change its population
- **THEN** unchanged sampling stays stable, changed work is reconciled before readiness, and superseded findings cannot satisfy current obligations

### Requirement: Private queue and deliberate decisions

Only the currently assigned TA SHALL access findings, evidence, unsure causes and configured deductions. Decisions SHALL explicitly select pass or violation with reason, current revision and exact original-line evidence for violation. Decisions SHALL be audited separately from checker provenance; unsure SHALL have no default approval.

#### Scenario: PA4-REVIEW-03 Budget unsure is reviewed

- **WHEN** an assigned TA opens an exhausted-budget finding
- **THEN** the cause and original source are available for an explicit decision, while students and other-class TAs cannot read the queue

#### Scenario: PA4-REVIEW-04 Stale decision races

- **WHEN** a decision targets superseded work or two decisions race on the same expected revision
- **THEN** stale work cannot resolve the current obligation and at most one matching revision update commits

### Requirement: Review decisions do not publish deductions

Recording a finding, generating a pass sample, or confirming a TA decision SHALL NOT make a deduction visible to any student. Only successful whole-lab Publish SHALL release the authorized student's finalized result.

#### Scenario: PA4-REVIEW-05 Reviewed but unpublished

- **WHEN** all TA decisions have been recorded but Publish has not committed
- **THEN** student API responses and browser state contain judge results only, without provisional deductions, model verdicts or review evidence
