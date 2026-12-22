# grading-and-appeals Specification

## Purpose

Defines private student feedback, owned deduction appeals and accountable corrections to published grades, while preserving the product-owner FAQ and existing PA#5 API contracts.

## Requirements

### Requirement: Automatically updated private judge results

The student page SHALL update from queued through the final judge result without a manual reload. Before publication it SHALL expose only the student's own judge status and safe test verdicts, without hidden test inputs/outputs, checker findings, provisional grades or deductions.

#### Scenario: A queued submission finishes before publication

- **WHEN** an authenticated student watches their queued submission until judging finishes
- **THEN** the page updates automatically to the final judge verdict and still conceals constraint-checking and grade information

#### Scenario: Another student requests submission details

- **WHEN** a student requests another student's submission or result
- **THEN** the API denies the read under the existing ownership contract without disclosing its protected contents

### Requirement: Published deduction feedback

After whole-lab publication the student SHALL see their own current grade and effective confirmed deductions, including constraint, amount, reason and TA-confirmed original evidence lines. Rejected proposals, unsure verdicts and sampling membership SHALL remain private. The model SHALL NOT decide deduction amounts or marks.

#### Scenario: A student opens a published result

- **WHEN** a student reads their counted submission's published result
- **THEN** the result shows their grade and confirmed evidence against their frozen source without exposing internal checker proposals or other students' data

#### Scenario: The owner follows an evidence line

- **WHEN** a current student opens the source of their published counted submission
- **THEN** the returned plain text matches the original submission and the one-based evidence lines refer to that version

#### Scenario: A historical deduction lacks verifiable evidence

- **WHEN** an older published deduction cannot be matched to its original decision and source
- **THEN** the detail returns an empty `evidenceLines` array and the normal ownership and appeal window rules still apply

### Requirement: One owned appeal within the publication window

A student SHALL appeal each owned published deduction at most once with a nonempty explanation, while server time is in `[publishedAt, publishedAt + 7 days)`. Judge verdicts and manually entered grades SHALL NOT be appealable through this flow. Corrections SHALL NOT restart the window.

#### Scenario: Early or cross-student appeal

- **WHEN** a student posts a valid-shaped appeal against a synthetic deduction ID before Publish or another student's deduction after Publish
- **THEN** the API returns `404 https://leetkob.example/problems/deduction-not-found` and stores neither an appeal nor a successful replay record

#### Scenario: Expired or repeated appeal

- **WHEN** an otherwise eligible student posts at the exact window end or uses a new key for an already appealed deduction
- **THEN** the request fails with the existing `appeal-window-closed` or `appeal-already-exists` problem respectively, without mutation

### Requirement: Durable authorized appeal replay

Appeal writes SHALL verify current session, membership, ownership, Origin and CSRF before mutation or replay. An exact accepted request replay SHALL return its stored response even after resolution or expiry; reusing its key with different content SHALL return the documented conflict. Replay state SHALL survive reconnects and restarts.

#### Scenario: The original appeal is retried after resolution

- **WHEN** the same currently authorized student retries the original key and explanation
- **THEN** the original response is returned without creating a second appeal or changing the recorded decision

#### Scenario: The original caller loses class access

- **WHEN** the caller retries an earlier appeal after losing the required membership
- **THEN** current authorization prevents protected response disclosure even if a stored replay exists

#### Scenario: A student retries after the appeal window closes

- **WHEN** the authorized owner retries an existing appeal after expiry
- **THEN** the original key and explanation replay the original creation response, changing the explanation under that key returns `409 idempotency-key-reused`, and a new key returns `409 appeal-already-exists` before the expiry check

### Requirement: Atomic reasoned appeal decisions

An assigned TA SHALL accept or reject a pending appeal with a nonempty reason and expected revision. Rejection SHALL retain the deduction; acceptance SHALL remove it and atomically append the recalculated grade version. Both outcomes SHALL retain actor, time and reason visible to the owner. A resolved appeal SHALL NOT reopen.

#### Scenario: Rejection and acceptance are demonstrated independently

- **WHEN** the TA rejects one deduction's appeal and accepts a second deduction's appeal
- **THEN** the student sees each reason, actor and time, and acceptance updates the current grade with complete history

#### Scenario: A resolved appeal is submitted for another decision

- **WHEN** a TA attempts a second decision on the same appeal
- **THEN** the API returns `409 https://leetkob.example/problems/appeal-already-resolved` without changing grade or history

#### Scenario: A grade write fails during acceptance

- **WHEN** storing a recalculated grade fails
- **THEN** the appeal decision, deduction change and grade version all roll back

### Requirement: Audited grade corrections preserve the formula

Counted Accepted work SHALL score `max(0, 10 - sum(active confirmed deductions))`, once per constraint. A reasoned TA correction SHALL store the difference from that formula, retain old versions and clamp the resulting grade to 0–10. Later appeal acceptance SHALL preserve that adjustment and the original publication time.

#### Scenario: A corrected score is followed by accepted appeal

- **WHEN** the TA has adjusted a grade and later accepts an owned deduction appeal
- **THEN** the remaining-deduction formula is recomputed with the same adjustment, a new audited grade version is stored and other students' marks stay unchanged

#### Scenario: Concurrent corrections use the same expected version

- **WHEN** two TA writes race against the same grade version
- **THEN** at most one succeeds and the stale write receives the documented revision conflict without losing the winning history
