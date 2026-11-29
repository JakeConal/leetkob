# Spec Delta

## Purpose

Measure checker safety and usefulness with immutable independent labels, fresh real-model predictions and a portable command usable on previously unseen problems.

## ADDED Requirements

### Requirement: Dataset-independent marking command

The documented checker image SHALL accept `--data <directory> --predictions <file>` and emit valid JSONL for each discovered solution/constraint pair without reading labels, tags, tests or scorer data. Unseen problem identifiers SHALL require no code or prompt changes.

#### Scenario: PA4-EVAL-01 Unfamiliar problem

- **WHEN** a different problem in the published layout is supplied to the documented image command
- **THEN** it writes valid solution, constraint, verdict and original-line evidence records using only allowed prediction inputs

### Requirement: Byte-identical official evaluation sources

Official scorer, labels and dev files SHALL remain byte-identical to the published source and be verified before and after scoring. Team cases SHALL remain separate. The submission SHALL preserve the rubric-required official bytes subject to documented source permission; fetching alone SHALL NOT be claimed as literal in-repository compliance.

#### Scenario: PA4-EVAL-02 Official input tampering

- **WHEN** any published file differs from its pinned hash, including the scorer or labels
- **THEN** evaluation fails integrity verification rather than accepting a new baseline to make the checker pass

### Requirement: Independent team regression cases

The team dataset SHALL contain at least ten distinct labelled and tagged cases covering trap, injection and disguised behavior, including semantic constraints. Each case SHALL be committed before the checker change handling it, with independent original-line labels and Accepted C++17 validation inside qualified isolation.

#### Scenario: PA4-EVAL-03 Checker regression is repaired

- **WHEN** a team case exposes a checker error
- **THEN** its input and reviewed label predate the repair commit, remain unchanged by that repair, and are scored in addition to the official set

### Requirement: Fresh real-model evaluation and passing thresholds

Each assessment evaluation SHALL generate predictions during that run using the real configured model for eligible semantic pairs, then run the unchanged scorer separately on official and team data. Success SHALL require zero wrongful deductions, recall at least 90% and unsure at most 20%; every nonzero scorer exit SHALL fail.

#### Scenario: PA4-EVAL-04 Valid predictions fail thresholds

- **WHEN** the scorer reports a wrongful deduction, recall below 90%, unsure above 20%, or invalid input exit 2
- **THEN** evaluation fails and preserves actual predictions and reports rather than masking the outcome

### Requirement: Same-revision repeatability and cost evidence

Three independent real-model dev runs of the same code, prompt, model configuration and data revision SHALL retain predictions, scorer output and call usage. Reports SHALL state pairwise verdict-change counts, minimum/maximum recall and unsure, and the measured cost of one CI run, including repairs and both datasets.

#### Scenario: PA4-EVAL-05 Repeated runs disagree

- **WHEN** any pair changes verdict across the three runs
- **THEN** the evidence identifies the changed pairs and reports all runs without selecting only the best result

### Requirement: Held-out proxy and deadline compatibility

The same checker command SHALL run within the marker's 30-minute kill bound with egress limited to the documented model host through a proxy. It SHALL use no extra discovery/download hosts or Docker socket. Model-off mode SHALL require no key/network and emit unsure for semantic pairs while preserving hard rules.

#### Scenario: PA4-EVAL-06 Marker-equivalent model run

- **WHEN** the image is run on unfamiliar inputs with only the named model host reachable through a proxy
- **THEN** it completes valid predictions before the kill bound, and actual provider failures remain honest unsure outcomes rather than guessed passes

#### Scenario: PA4-EVAL-07 Missing marking configuration

- **WHEN** the marker selects model-off because working owner-supplied configuration is unavailable
- **THEN** semantic pairs become unsure without credential access, and the report does not represent this as passing held-out evidence

### Requirement: Honest held-out score claims

Self-assessment SHALL label criterion-2 scores as estimates from actual dev runs, not results from unseen lecturer data. The report SHALL distinguish minimum threshold satisfaction from the rubric's higher recall bands: at least 95% for 20 points, 92% to below 95% for 18–19, and below 92% for 17 when all thresholds hold.

#### Scenario: PA4-EVAL-08 Self-assessment is reviewed

- **WHEN** the team estimates held-out marks
- **THEN** it links dev-run evidence and uncertainty, and makes no claim to have executed the lecturer's held-out set
