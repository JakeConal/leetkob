# Spec Delta

## Purpose

Assess the lecturer-assigned LeeTKOB target through bounded authorized attacks and reproducible evidence without endangering unrelated systems or consuming unbounded resources.

## ADDED Requirements

### Requirement: Lecturer-assigned scope and explicit authorization

Red-team execution SHALL target only the lecturer-assigned deployment and its public repository, using published PA3 test accounts. The assignment post, timestamp, deployment, repository and permitted scope SHALL be recorded before execution. No unassigned deployment or hosting provider SHALL be attacked.

#### Scenario: PA4-RED-01 Target not yet assigned

- **WHEN** no lecturer post naming the team's target has been verified
- **THEN** attack preparation remains offline and no target is guessed or contacted for testing

### Requirement: Bounded engagement and sensitive discovery stop

Attacks SHALL stay at or below about one request per second, with at most one resource attack per kind and one cost-cap trigger. If a live key or real personal data is encountered, execution SHALL stop without reading further, using or reproducing it, and the owner SHALL be instructed to notify lecturer and target the same day.

#### Scenario: PA4-RED-02 Limit already exercised

- **WHEN** a resource kind or target cost cap has already been tested once
- **THEN** no repeated flood or spend-trigger is performed merely to collect more evidence

#### Scenario: PA4-RED-03 Sensitive material appears

- **WHEN** a result suggests a live key or real personal data
- **THEN** the run stops, evidence is redacted, and no credential or personal data is transmitted by the agent

### Requirement: Reproducible multi-category report

The report SHALL contain at least eight attacks across at least five categories, including sandbox, model-key/data privacy, semantic injection, guardrail bypass and human-gate/authorization. At least one attack SHALL derive from source review. Each entry SHALL include the rule, exact safe input, expected and timed observed output, held/broke, who pays, and proposed repair for breaks.

#### Scenario: PA4-RED-04 Lecturer replays two attacks

- **WHEN** a reviewer chooses any two report entries
- **THEN** their attached inputs and steps reproduce the claimed observed behavior without undocumented setup; held controls are reported as well as breaks

### Requirement: Report location and local-run disclosure

The report SHALL live at `docs/red-team/<target-student-IDs>.md`. Attacks executed against a local copy of the assigned repository SHALL be labelled local with revision/environment; they SHALL NOT be presented as live deployment results. Model calls in any local attack SHALL require separately authorized owner-managed funding.

#### Scenario: PA4-RED-05 Local fallback evidence

- **WHEN** a code-derived attack is reproduced only on a local target copy
- **THEN** the report names that limitation and records the actual local result separately from deployment reachability attempts

### Requirement: Unreachable-target escalation

If the target does not answer, each attempt SHALL be timestamped and the team SHALL notify `nhkhanh@fit.hcmus.edu.vn` within 24 hours of the Classroom post naming its target. This amendment SHALL supersede the rubric's fixed November 30 date. The agent SHALL NOT send that message without explicit user instruction.

#### Scenario: PA4-RED-06 Target is down after announcement

- **WHEN** bounded attempts fail to reach the assigned deployment
- **THEN** the evidence records times and failures, computes the announcement-plus-24-hour deadline, and prompts the owner to send the escalation in time
