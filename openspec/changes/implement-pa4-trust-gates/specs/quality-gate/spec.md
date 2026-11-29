# Spec Delta

## ADDED Requirements

### Requirement: Required fresh real-model eval check

Every pull request to main and the submitted pa4 tag SHALL receive an eval result that generates fresh real-model predictions and fails on any nonzero scorer exit. Main SHALL require that result in addition to existing checks. Committed predictions, ignored exits and continue-on-error SHALL NOT satisfy the gate.

#### Scenario: PA4-GATE-01 Unsafe checker pull request

- **WHEN** fresh predictions contain a wrongful deduction or recall below 90%
- **THEN** the required eval check fails and GitHub blocks merge without changing protected settings

### Requirement: Fork-safe secret policy

Fork pull requests SHALL receive no model credentials or privileged secret-bearing execution of fork code. Their assessment eval SHALL remain non-successful until the exact reviewed revision is evaluated through an owner-authorized trusted branch flow. Unit and contract checks SHALL remain credential-free.

#### Scenario: PA4-GATE-02 Fork cannot self-authorize model access

- **WHEN** an untrusted fork modifies workflow or checker code
- **THEN** no repository secret is supplied to it and a skipped real evaluation is not reported as a successful required gate

### Requirement: Evidence that evaluation actually blocks merge

PA4.md SHALL link a real pull request blocked by red evaluation and the subsequent checker repair commit. Official and team inputs/labels SHALL remain unchanged by the repair. Protected checks and human review SHALL NOT be weakened to create a green result.

#### Scenario: PA4-GATE-03 Red-to-green audit

- **WHEN** a reviewer follows the blocked PR, check run and repair references
- **THEN** the history shows a genuine blocked merge followed by a checker fix, not a data edit, reused prediction file or bypass

### Requirement: Offline ordinary checks and genuine incremental history

README commands for ordinary checks and fake-model guardrail tests SHALL run after dependency installation with network cut within the marker's 15-minute bound. Real-model evaluation SHALL be a separate explicitly funded job. Guardrail/tests and regression-case history SHALL be genuine, never retroactively split to simulate compliance.

#### Scenario: PA4-GATE-04 Marker runs without a model key

- **WHEN** ordinary checks run in the prepared offline container
- **THEN** they need no real provider call and the output does not falsely claim that held-out or real-model evaluation ran

### Requirement: PA4 evidence index and calibrated self-assessment

PA4.md SHALL include tag CI, blocked PR/fix, three same-revision dev runs, measured CI cost, model host and a Where we stop it section using actual numbers. AI-LOG.md SHALL record tools by task and real Changed / Rejected decisions. Self-assessment SHALL contain six evidence-linked rubric rows and what was not completed.

#### Scenario: PA4-GATE-05 Human-gate rationale is read

- **WHEN** a reviewer reads Where we stop it
- **THEN** it answers who pays, how errors are measured and where they are stopped, quantifies unsampled-pass risks, and explains Publish rather than every verdict as the irreversible boundary

### Requirement: Secret-free PA4 release and manual hand-in

The submitted revision SHALL have a pushed pa4 tag, public repository and reachable deployment. The ascending-student-ID/total ZIP SHALL include .git, PA4.md, AI-LOG.md, self-assessment and red-team report, but no marking.env or live secret. The owner SHALL prepare and attach marking.env separately through their student account and revoke its key after marking.

#### Scenario: PA4-GATE-06 Archive inspection

- **WHEN** the owner inspects the extracted release archive
- **THEN** its files and total match the tagged evidence, no local configuration secrets are included, and marking.env remains outside Git and ZIP

#### Scenario: PA4-GATE-07 Agent prepares release documentation

- **WHEN** the agent assists with the release
- **THEN** it provides variable names and manual instructions only, never reads/transmits a live credential or submits coursework without explicit instruction
