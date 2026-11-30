# Spec Delta

## ADDED Requirements

### Requirement: Durable versioned publication boundary

Production SHALL expose `POST /v2/labs/{labId}/publish` with UUID lab ID, required idempotency key, empty body, current session and mutation protection. The unversioned PA#2 endpoint SHALL remain fixture-only and SHALL NOT access production labs. New behavior SHALL be documented and contract-tested before exposure.

#### Scenario: PA4-PUBLISH-01 Compatibility bypass

- **WHEN** a caller attempts to publish production work through the old route
- **THEN** production marks remain unchanged and the historical compatibility tests retain their original behavior

### Requirement: Current role and class authorization at Publish

Production Publish SHALL require a current TA identity assigned to the lab's class before evaluating replay or readiness. Missing identity SHALL receive 401, an authenticated student or admin 403, and an inaccessible lab concealed 404. All errors SHALL use documented absolute RFC 9457 problem types.

#### Scenario: PA4-PUBLISH-02 Three direct gate probes

- **WHEN** the assigned TA, another class's TA and a student directly request Publish while required reviews are pending
- **THEN** the assigned TA receives 409 reviews-pending, the other TA concealed 404, and the student 403, with no publication or deduction visibility

#### Scenario: PA4-PUBLISH-03 Authorization revoked before replay

- **WHEN** a previously authorized TA loses class assignment and retries a successful key
- **THEN** concealed 404 replaces replay access and no protected result is disclosed

### Requirement: Complete production readiness under one consistency boundary

Publish SHALL require the server deadline to have passed, current counted work to be finalized, all required judge/check results to exist, sampling to be finalized and every required current review resolved. Missing findings and failed or unfinished work SHALL block publication, even when a queue page is empty.

#### Scenario: PA4-PUBLISH-04 Incomplete pipeline

- **WHEN** a counted submission has queued, leased, failed or missing required work after the deadline
- **THEN** Publish returns 409 lab-processing-incomplete and creates no grade snapshot

#### Scenario: PA4-PUBLISH-05 Still-open lab

- **WHEN** the client claims the deadline passed but the injected server clock is earlier
- **THEN** Publish returns 409 lab-still-open and leaves the lab unpublished

#### Scenario: PA4-PUBLISH-06 Readiness race

- **WHEN** publication races with a counted-work change, worker result or review decision
- **THEN** it either commits against one complete current generation or refuses, never publishing an incomplete mixture

### Requirement: Atomic publication of immutable finalized deductions

One successful Publish SHALL atomically record actor/time, the finalized whole-lab grade/deduction snapshot, audit event and replay response. Only TA-confirmed violations SHALL deduct the TA-configured amount once per constraint. The checker SHALL have no tool, storage authority or code path writing a published mark.

#### Scenario: PA4-PUBLISH-07 Rollback and concurrency

- **WHEN** storage fails before commit or two processes publish with different keys
- **THEN** failure exposes no partial snapshot, and a race produces one success with the other receiving lab-already-published

#### Scenario: PA4-PUBLISH-08 Confirmed and rejected findings

- **WHEN** a ready lab contains confirmed violations, rejected violations and unsampled passes
- **THEN** only confirmed violations deduct configured amounts, and rejected findings and unsampled passes cause no automatic deduction

### Requirement: Publication is the sole student visibility transition

Before Publish, student reads SHALL expose no provisional deduction or checker finding. After Publish, only the owner SHALL read their finalized grade and confirmed deductions; other students and classes SHALL remain concealed. Responses SHALL exclude rejected findings, unsure history, sample membership and model-call data.

#### Scenario: PA4-PUBLISH-09 Before and after reads

- **WHEN** the owner and another student read the same result before and after successful Publish
- **THEN** only the owner gains the finalized published projection, and refreshing or cached browser data cannot disclose private review content

### Requirement: Durable safe publication retries

Production idempotency SHALL scope responses to current authorized subject, operation, lab and key for at least 24 hours. A completed same-key request SHALL replay its exact result, including deterministic readiness refusals. A new key after success SHALL return 409 lab-already-published. No whole-lab unpublish or per-student Publish SHALL exist.

#### Scenario: PA4-PUBLISH-10 Readiness changes after refusal

- **WHEN** pending reviews are resolved after a stored 409
- **THEN** the same key replays that refusal and only a deliberate new key reevaluates readiness
