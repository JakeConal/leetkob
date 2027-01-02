# Spec Delta

## Purpose

Define the team's report, supervised presentation and individual explanation requirements for the PA#6 oral.

## ADDED Requirements

### Requirement: One report for the PA5 team

The same team of up to three SHALL use the PA#6 assignment template, export `SELF_ASSESSMENT_REPORT.pdf` at the repository root, commit it and post that commit link on the assignment by 5 January 2027 at 22:00 Vietnam time. The report SHALL cover contributions with commits or PRs, F1–F11 claims, W1.1–W4.3 claims and remaining limitations.

#### Scenario: The team verifies contributions

- **WHEN** members review section one
- **THEN** shares total 100%, each person can trace their work to evidence and any unresolved disagreement is reported to the lecturer before the deadline

#### Scenario: The build changes after the report

- **WHEN** the demonstrated release differs from the reported state
- **THEN** the team identifies the affected rows at the start of the slot and can demonstrate the updated claims

### Requirement: Supervised participation

Each member SHALL join the assigned Meet at least 15 minutes before the expected slot, with their own computer at the same commit, camera and microphone on and student ID ready. The presenter SHALL share the entire screen. During individual questioning the assistant stays closed and teammates remain silent on camera.

#### Scenario: A member needs to investigate

- **WHEN** the examiner asks about code, a design choice, a test or the incident
- **THEN** the member can inspect repository files, Git history, checks and dashboards and explain the answer independently without writing code from memory

#### Scenario: The examiner supplies an Accepted C++ solution

- **WHEN** the member receives the submission and constraints
- **THEN** the member predicts hard rules, model dispatch, evidence, guardrails, review and publication, runs the isolated checker once as directed and explains differences without exposing credentials

### Requirement: Individual score interpretation

The team SHALL distinguish the adjusted team mark from each member's result. For team size n and declared percentage c within five percentage points of 100/n, the contribution factor is 1, otherwise it is n × c / 100. The final factor SHALL be the minimum of that value, 1.2 and the oral cap (A 1.2, B 1, C 0.75, D 0.5, E 0). The result is capped at 100.

#### Scenario: Members have different explanations

- **WHEN** two equally contributing members receive levels B and C with an adjusted team mark of 80
- **THEN** their results are 80 and 60 respectively and their explanations do not change the team's PA#2–PA#6 scores

### Requirement: Failure and absence handling

The team SHALL prepare another member's computer and the PA#5 walkthrough as fallbacks. If the deployment does not answer within three minutes, the workflow and oral continue and the team gets one retry at session end.

#### Scenario: The retry also fails

- **WHEN** the deployment or a member's local build still cannot run
- **THEN** the PA#5 recording earns at most half weight per visible feature and zero for missing features, while workflow evidence remains assessed from the repository

#### Scenario: A member is absent

- **WHEN** a member misses the slot without an accepted reason
- **THEN** level E applies unless a documented reason is accepted before or within two working days after the slot, in which case the member receives one replacement oral using the original team score
