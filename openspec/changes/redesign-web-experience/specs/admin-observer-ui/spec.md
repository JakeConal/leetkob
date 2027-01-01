# Spec Delta

## Purpose

Provide understandable administrative supervision and authorized read-only service monitoring without conflating the Administrator role with the separate operational observer eligibility.

## ADDED Requirements

### Requirement: Bounded teaching-access administration

The Administrator class-management surface SHALL make current class context, verified and operator TA assignments, and existing assign/remove actions understandable. It SHALL NOT expose Student submission, TA decision, private grade or publication mutation controls.

#### Scenario: An Administrator inspects and manages teaching access

- **WHEN** an Administrator opens the class administration page and uses an existing assignment action
- **THEN** the affected class, TA and verification provenance remain clear, and the outcome is shown only after the authorized server response

### Requirement: Separate operational observer eligibility

Operational UI access SHALL use the existing server-authorized observer eligibility and privacy-safe data, not an inference from a Student, TA or Administrator role. The denied or newly ineligible state SHALL not retain or expose previously loaded telemetry.

#### Scenario: An ordinary user probes operations

- **WHEN** a user without current configured observer eligibility opens or refreshes the operations route
- **THEN** the application shows the existing authorized-denial state without metrics, traces, or any operational mutation control

### Requirement: Readable operational measurements

Authorized operations views SHALL preserve the existing metrics scope, time window, units, denominators, queue-age semantics, SLO and alert status. The layout SHALL distinguish unknown and no-data values, open holds and settled cost, provider failures and prevented dispatches without inventing estimates.

#### Scenario: An observer inspects incomplete usage data

- **WHEN** the current operational response includes an unknown value, an open budget hold or zero findings
- **THEN** these values remain explicitly distinguishable from zero, settled usage and known measurements in the redesigned view

### Requirement: Trace inspection and safe recovery

The existing submission trace lookup SHALL present authorized stage relationships, timing, outcome and available model usage legibly. Loading, missing and denied traces SHALL remain distinct, and credentials, raw provider payload, source and hidden tests SHALL not be rendered as telemetry.

#### Scenario: An authorized observer searches for a missing trace

- **WHEN** the existing trace endpoint reports no trace for a valid submission identifier
- **THEN** the interface shows the absence of trace evidence without fabricating a timeline or disclosing submission contents
