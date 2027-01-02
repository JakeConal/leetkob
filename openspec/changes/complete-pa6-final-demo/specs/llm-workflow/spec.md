# Spec Delta

## Purpose

Make the team's use of an assistant auditable in four minutes using repository evidence for the 40 workflow points.

## ADDED Requirements

### Requirement: W1 Trace one real change

The team SHALL show one feature or fix with its original goal, file and test boundaries and completion criteria (W1.1), pre-handoff commit and isolated diff (W1.2), post-change check and result (W1.3), human revision or rejection with rationale and commit (W1.4), and matching Changed or Rejected entry (W1.5).

#### Scenario: An examiner follows the change

- **WHEN** a member opens the recorded brief, compares revisions and shows the check
- **THEN** the examiner can distinguish assistant output, human decisions and the final implementation from retained evidence

#### Scenario: The team reviews the SonarCloud remediation

- **WHEN** the team opens the [brief committed before the patch](../../../../../docs/evidence/pa6-workflow/w1/sonar-brief.md)
- **THEN** it can identify the agreed file boundaries, protected tests, baseline failure and intended outcome
- **AND** the record distinguishes the assistant patch from the owner's review and reports the actual main rating separately from PR checks

#### Scenario: A temporary workflow evaluates the fix

- **WHEN** the team shows the [W1 trials](../../../../../docs/evidence/pa6-workflow/w1/README.md#w13)
- **THEN** each job is linked to the source it ran and its recorded scoring result
- **AND** the team can reproduce both scores from saved predictions without calling a provider
- **AND** the presentation separates the request for rework from implementation choices and identifies any missing file boundaries

#### Scenario: The original brief is unavailable

- **WHEN** the team has only a reconstruction or a parent commit without evidence of the handoff
- **THEN** the corresponding limitation is disclosed and reconstructed material is never presented as a historical record

### Requirement: W2 Demonstrate checks that catch mistakes

The team SHALL show test results for the demonstrated commit and explain failures (W2.1), a real check that failed due to an assistant mistake together with its fix commit (W2.2), and how the team detects or prevents edits that only make tests pass (W2.3).

#### Scenario: A pull request and its checkout have different revisions

- **WHEN** a Test job reports the demo commit as its head but checks out a temporary merge
- **THEN** the team identifies both revisions and obtains a run or saved test log for the actual demo commit before claiming an exact match
- **AND** it reports separate analysis failures and skipped jobs independently of the test result

#### Scenario: The reviewer compares a red and green run

- **WHEN** a member presents the failing check and the repair
- **THEN** evidence connects the failure to the assistant's change and explains what the check verifies and how tests, contracts and expected labels were protected

#### Scenario: The examiner asks how the team detects changes to expected answers

- **WHEN** the team shows the [offline check](../../../../../docs/evidence/pa6-workflow/w2/README.md#w23) on a copy with modified label file bytes
- **THEN** the verifier rejects that copy and accepts the pinned originals
- **AND** the team shows the actual fix diff and explains which tests and verification files require separate review

### Requirement: W3 Show the evolution of instructions

The team SHALL show project-specific instructions (W3.1), a committed amendment prompted by an incident (W3.2) and an identifiable line that prevented a later error (W3.3).

#### Scenario: An examiner asks why a rule exists

- **WHEN** the member opens the rule and its history
- **THEN** they distinguish the original incident, the change to instructions and the later case where the rule mattered

#### Scenario: A new instruction changes how the team reports a check

- **WHEN** the team follows [the checkout rule](../../../../../AGENTS.md#review-and-evidence) after discovering a discrepancy in an earlier job
- **THEN** the evidence identifies the incident, the instruction commit and the later check that exposed a different checkout
- **AND** the team attributes the CI result to that checkout and shows how it verified the intended revision separately

### Requirement: W4 Show decisions reserved for people

The team SHALL connect real Changed or Rejected entries to commits (W4.1), identify a decision reserved for people and its approver (W4.2), and explain a genuine task intentionally performed without the assistant and recorded as `Tool: none` (W4.3).

#### Scenario: A manual step is part of an assisted workflow

- **WHEN** a member presents [the W4 evidence](../../../../../docs/evidence/pa6-workflow/w4/README.md)
- **THEN** the member can identify the role that approved the F7 scope and show the recorded decision and matching contract
- **AND** the member distinguishes the owner's unaided action and reason from the assisted diagnosis, retest and documentation
- **AND** the presentation exposes no credentials and distinguishes the action date from the confirmation date

#### Scenario: A claim relies on a template

- **WHEN** an example entry is the only evidence of an unaided task
- **THEN** the team records a gap until it can show a real task and the reason for handling it manually

### Requirement: Evidence presentation

The team SHALL present from the repository at the demo revision using files, commits, tests, logs and CI without slides or a running assistant.

#### Scenario: The examiner selects a different change

- **WHEN** an examiner follows up on another commit during the demo or presentation
- **THEN** the answering member can navigate its history and explain what was kept, changed and checked
