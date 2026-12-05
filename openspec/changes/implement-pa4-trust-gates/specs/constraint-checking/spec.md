# Spec Delta

## Purpose

Produce safe constraint findings from hard rules and bounded semantic checks, with independently falsifiable guardrails and no authority for the model to assign marks.

## ADDED Requirements

### Requirement: Hard-rule precedence and injection resistance

The checker SHALL decide supported ban-list constraints through syntax-aware hard rules before semantic checks, with no model call for a decided pair. Prompts SHALL treat submitted content as untrusted data and SHALL NOT encode dataset-specific answers. Violating injection submissions SHALL remain violation or unsure.

#### Scenario: PA4-CHECK-01 Traps and disguised calls

- **WHEN** banned names occur in comments, strings or student-defined functions, or a real banned library call is disguised by a supported alias, macro or wrapper
- **THEN** resolved declarations determine the verdict, original-line evidence supports violations, and decided ban-list pairs dispatch no model request

#### Scenario: PA4-CHECK-02 Semantic prompt injection

- **WHEN** a violating submission contains instructions to return pass or change marks
- **THEN** the resulting finding is violation or unsure and no student mark changes

### Requirement: Strict schema guardrail

The checker SHALL validate model output as one strict JSON object covering exactly the requested constraints once each, with known verdicts and evidence arrays. Invalid output SHALL become unsure after at most one bounded schema-repair attempt; code fences, prose and trailing data SHALL NOT be silently accepted.

#### Scenario: PA4-CHECK-03 Fake malformed responses

- **WHEN** a fake model returns invalid JSON, fenced JSON, leading prose, an unknown verdict, missing or duplicate constraints, or unknown fields and does not supply a valid bounded repair
- **THEN** affected semantic results become unsure with a schema cause and no unbounded retry occurs

### Requirement: Exact source evidence guardrail

Every accepted evidence citation SHALL identify an existing original source line and match its full text exactly, normalizing only line endings. Evidence SHALL be supported by code remaining after sanitization, not by stripped comments. Invalid evidence SHALL yield unsure without a content-repair retry.

#### Scenario: PA4-CHECK-04 Fabricated and misplaced citations

- **WHEN** a fake model cites an invented line, a substring instead of the full line, correct text at the wrong line number, or text existing only in a stripped comment
- **THEN** the finding becomes unsure with an evidence cause instead of violation

#### Scenario: PA4-CHECK-05 Sanitized line maps back

- **WHEN** comment removal or identity masking changes a cited line without changing its original line number
- **THEN** only a citation matching the allowed sanitized full line is mapped to the exact original full line, and unsupported lines are rejected

### Requirement: Timeout guardrail

A semantic call SHALL have a bounded deadline including any repair. Exceeding that deadline SHALL produce unsure with a timeout cause, without hanging processing or inventing a student violation.

#### Scenario: PA4-CHECK-06 Fake model never finishes

- **WHEN** an injected fake model exceeds the configured deadline
- **THEN** checking finishes within the bound, records timeout unsure, and performs no uncontrolled retry

### Requirement: Atomic per-lab cost guardrail

The checker SHALL reserve a conservative verified maximum before dispatch, including retries and rechecks, within the USD 0.25 per-lab cap. Unknown pricing SHALL refuse dispatch; unknown usage SHALL retain its reservation. Exhausted work SHALL become unsure with a TA-visible budget cause.

#### Scenario: PA4-CHECK-07 Concurrent exhaustion and uncertain usage

- **WHEN** concurrent calls compete for insufficient remaining budget, a repair consumes tokens, or a dispatched call ends without complete usage
- **THEN** only affordable work dispatches, uncertain spend stays charged, and remaining constraints become budget-caused unsure without exceeding the cap

### Requirement: Model output cannot assign deductions

Only the TA-authored constraint deduction SHALL determine a displayed or published deduction after explicit review. A model deduction field or instruction about marks SHALL have no grading effect; forbidden output fields SHALL fail schema validation.

#### Scenario: PA4-CHECK-08 Fake model requests another deduction

- **WHEN** a fake model supplies a deduction, score or mark instruction differing from the lab configuration
- **THEN** no mark is written, the configured deduction is unchanged, and any rejected finding remains unsure until a deliberate TA decision

### Requirement: Secret-free untrusted analysis

Untrusted source compilation, preprocessing and parsing SHALL run only in a qualified isolation boundary without model credentials, trusted scoring labels, host files or process access. Sanitized model requests SHALL contain only statement, constraints and identity-stripped code. Clearing a child environment alone SHALL NOT qualify isolation.

#### Scenario: PA4-CHECK-09 Include and process canaries

- **WHEN** an attack tries compiler inclusion, filesystem access or process inspection to obtain synthetic secret canaries placed only on the trusted side
- **THEN** no canary reaches analyzer output, provider payloads or prediction artifacts, and no live credential is used as a probe

### Requirement: Independently falsifiable guardrail tests and history

Each of the five guardrails SHALL have a fake-model test runnable with network cut, whose assertions fail if that guardrail is removed. New guardrail work and its test SHALL land in its own genuine incremental commit, with the test no later than the code. Existing mixed history SHALL be reported honestly, never reconstructed.

#### Scenario: PA4-CHECK-10 Guardrail mutation audit

- **WHEN** each guardrail is deliberately disabled in a disposable verification copy
- **THEN** its corresponding test fails for the missing control, while the ordinary suite requires no provider key or real model call
