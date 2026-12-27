# Spec Delta

## Purpose

Define what examiners can verify on the integrated PA#6 release and how each feature earns its share of 60 points.

## ADDED Requirements

### Requirement: Demonstration identity and scoring

The team SHALL keep the public PA#5 revision through 30 December 2026 at 22:00 UTC+7, then use that revision or a later pushed commit. The deployment and all members' checkouts SHALL identify the demonstrated SHA. The team SHALL disclose any rows changed since the report.

#### Scenario: The examiner checks a claim

- **WHEN** the examiner checks the version, network traffic and state after a reload
- **THEN** full credit requires the real backend and durable state in each signed-in role, half credit applies to incomplete, retry-only, recording-only or UI-only enforcement, and missing or simulated behavior earns zero

#### Scenario: Prepare the six sessions without staging assessed work

- **WHEN** the team prepares the local rehearsal
- **THEN** six independent logins SHALL see the expected classes for the administrator, assigned TA, two distinct students, other-class TA and classless observer
- **AND** only the observer SHALL read operations metrics, and the disposable database SHALL contain two classes, four active memberships, zero labs and zero submissions
- **AND** the exported inputs SHALL contain only public examples, separate from synthetic login material
- **AND** deployed sessions require an independent check before screen sharing and the assessed lab and submissions SHALL be created live

#### Scenario: Check denials from the signed-in demo sessions

- **WHEN** an operator selects T1, A1, H2, H3 or A2 for the new demonstration lab
- **THEN** the runner SHALL use the expected synthetic identity, class and current lab, and verify both HTTP status and problem type
- **AND** it SHALL refuse an unconfirmed H2, unfinished processing, a lab still open for submissions or an empty mandatory queue before the assigned TA attempts Publish
- **AND** H3 SHALL distinguish a bad CSRF proof from a student role denial, and A2 SHALL use a real deduction belonging to the second student
- **AND** the runner SHALL report an unexpected result without displaying credentials or retrying the mutation

#### Scenario: Inspect the worker and model from the signed-in sessions

- **WHEN** the operator selects a student after an accepted submission in the latest TA lab
- **THEN** the runner SHALL bind the student result and observer trace to the observed receipt, distinguish related HTTP reads from the worker chain and report missing or conflicting evidence
- **AND** only the disposable offline project SHALL allow worker control and Q1 database checks, including an observation before restart and a repeat after recovery
- **AND** a DeepSeek check SHALL require successful named calls with measured usage and cost, while the low-cap check SHALL require a rejected first reservation with no model call
- **AND** the checks SHALL use read-only API requests, distinguish lab metrics from the global SLO and keep source, credentials and provider payloads out of terminal output

#### Scenario: Release only after verifying recovery

- **WHEN** an operator prepares to replace the protected PA#5 release
- **THEN** the release SHALL wait for the marking window to end, explicit authorization, a reviewed pushed revision, compatible configuration, stopped writers and a drained queue
- **AND** a private backup SHALL pass checksum verification and restore into a separate empty database with matching migration versions, public table counts and worker permissions before cutover

#### Scenario: Application rollback keeps new data

- **WHEN** the release fails health, version, isolation or role checks and both versions are compatible with the stored data
- **THEN** the operator SHALL retain the original database and restore the previous application images, worker dependencies and overlays, then verify health and the PA#5 SHA
- **AND** database recovery requires separate authorization and reconciliation of writes since the backup

#### Scenario: Preflight before the live demo

- **WHEN** each member runs the demo preflight after refreshing origin refs
- **THEN** a dirty checkout, HEAD missing from origin branches, an absent or different deployed SHA, a wrong page or an unexpected anonymous API response fails the check
- **AND** the separate PA#5 check verifies the published tag without certifying the demo checkout
- **AND** the report distinguishes skipped host and live checks from failures and successes without printing credentials or response bodies

#### Scenario: Local cross-feature regression

- **WHEN** the team runs `npm run test:pa6` on an isolated Compose project
- **THEN** two signed-in student pages SHALL submit while the worker is stopped and update after restart without a reload, with one sandbox judge execution per submission
- **AND** a classless administrator attempting to submit during the open window SHALL receive a concealed 404 and the TA SHALL see only the two student receipts
- **AND** the API SHALL enforce read-only administrator access, class isolation, review and publication gates, and appeal ownership
- **AND** both published results SHALL survive reload after appeal resolution and the observer SHALL find the submission logs and trace with zero provider calls
- **AND** this local result SHALL remain separate from live model and deployment evidence

#### Scenario: Six signed-in windows complete a real local lab

- **WHEN** the assigned TA, another TA, administrator, two students and observer each sign in through a separate browser context
- **THEN** the assigned TA SHALL create the lab with test and constraint uploads and see its private budget after reload
- **AND** the other TA SHALL see Not found on the lab and queue while the administrator can inspect the findings and judge status without write controls
- **AND** the assigned TA SHALL save decisions including evidence for violations and confirm Publish only after the deadline and final mandatory review
- **AND** the second student SHALL file two appeals through the result page and see the TA's reasons and resulting grade after reload
- **AND** the observer SHALL filter metrics by the new lab and find the second student's trace, structured logs, SLO and alert history
- **AND** the test SHALL use real API responses and reuse the browser's request keys to check replay without new records

#### Scenario: Repeatable browser and integration checks

- **WHEN** the team runs `npm run test:browser` against the local production web server
- **THEN** the browser suites SHALL use the pinned Playwright installation and reject a non-loopback origin
- **AND** the results SHALL identify simulated API coverage separately from the integrated run
- **WHEN** the PostgreSQL lab authoring test runs without an input override
- **THEN** it SHALL load the repository's official sort-merge inputs and fail on missing or mismatched bytes

### Requirement: F1 Accounts roles and classes

The application SHALL support admin, TA and student accounts with role-specific screens, class membership and class-bound labs.

#### Scenario: T1 Another TA requests a lab

- **WHEN** an unrelated TA requests the lab and its review queue directly
- **THEN** neither endpoint discloses the protected resource

#### Scenario: T1 Membership changes with an active session

- **WHEN** a TA loses membership after reading a lab and its populated review queue
- **THEN** the same session no longer lists the class and both reads return the same no-store 404 problem as unknown resources except for the request path
- **AND** a student in the class can read the open lab but cannot inspect reviews, while an administrator retains read-only access to both

#### Scenario: Administrator inspects submissions without acting for a student

- **WHEN** a classless administrator inspects a lab with two judged submissions
- **THEN** the list SHALL match the assigned TA's list and each status SHALL match the owner's safe judge projection
- **AND** neither response SHALL include source, hidden input, expected output, actual output, findings or grades
- **AND** the other student SHALL receive 404 on a peer's submission and the administrator SHALL receive 404 on the standalone source download after publication

#### Scenario: Direct class links and account changes

- **WHEN** a TA opens the lab creation or invitation URL for an unassigned class
- **THEN** neither form is available and the browser does not fetch that class's invitations
- **WHEN** a different account signs in through another tab
- **THEN** the previous account's draft and private grade details disappear even if the next account also has access to the same class

### Requirement: F2 Lab setup

An assigned TA SHALL create a fresh lab in their class with a statement, tests, a hard ban and a semantic constraint, each constraint carrying a TA-selected deduction.

#### Scenario: The lab is created on screen

- **WHEN** the team starts with seeded accounts and classes
- **THEN** the demo lab, its submissions and all subsequent actions are created live and survive reload

#### Scenario: Editable deductions and private tests

- **WHEN** the TA imports sample and hidden tests and sets distinct fractional deductions for a hard rule and a semantic constraint
- **THEN** the lab retains both kinds of tests and exact hundredths for each rule
- **AND** after reload the TA and enrolled students see the statement, schedule, model notice, constraints, deductions and samples without hidden inputs or expected outputs

#### Scenario: Invalid drafts and replacement files

- **WHEN** a file replacement is pending or invalid, or a slower file finishes after a newer choice
- **THEN** the form SHALL prevent submission of stale data and use only the latest valid selection
- **WHEN** the API receives an invalid schedule, duplicate test ID, quoted, oversized or over-precise deduction
- **THEN** it SHALL return a 400 problem and persist no partial lab

#### Scenario: The creation response is lost

- **WHEN** the TA retries unchanged content in the same mounted form
- **THEN** the request reuses the key and the server returns the original lab ID without duplicate rows
- **AND** a changed request uses a fresh key, a mismatched receipt cannot confirm success and a conflicting replay is rejected

### Requirement: F3 Queued C++ judging

The service SHALL enqueue each accepted submission and judge it in a separate worker against the TA's tests. Each student's page SHALL progress from queued to a final result without manual refresh.

#### Scenario: Q1 Worker interruption

- **WHEN** a student submits while the worker is stopped and the worker resumes
- **THEN** the submission is judged exactly once and the page reflects the stored result

#### Scenario: A committed receipt is lost in transit

- **WHEN** the student retries unchanged code in the same open lab after losing the acceptance response
- **THEN** the client reuses the request key and receives the original submission ID without another judge job
- **AND** an edited submission or a new submission after confirmation uses a fresh key

#### Scenario: Two students follow their results

- **WHEN** the worker resumes and judges two queued programs against sample and hidden TA tests
- **THEN** each open result and submission history reaches its own stored verdict without a reload or a second submission
- **AND** a transient read failure can recover automatically and a mismatched lab or inconsistent verdict is rejected

### Requirement: F4 Sandbox qualification

Compilation and execution SHALL remain isolated. The repository SHALL retain and run an attack submission in CI for each of M1 network denial, M2 CPU time, M3 wall-clock termination, M4 memory including swap, M5 process count, M6 output size, M7 non-root execution, M8 no host mounts or Docker socket and M9 no secrets.

#### Scenario: A control is inspected

- **WHEN** an examiner chooses a minimum and its corresponding repository case
- **THEN** the isolated run enforces the limit and the team can identify actual CI coverage for that control

#### Scenario: CI certifies the inspected revision

- **WHEN** a pull request targets main, main is built or the pa3 tag is tested
- **THEN** Sandbox attacks SHALL run the uncached package with Docker and without model credentials, verify isolated compilation and execution plus M1–M9, and retain a control-by-control report tied to the checked SHA and run attempt
- **AND** the report SHALL exclude raw program output and synthetic canaries

#### Scenario: A case is missing or skipped

- **WHEN** Docker is unavailable, any sandbox test fails or skips, or the expected run and pass events are missing, duplicated or incomplete
- **THEN** the sandbox job SHALL fail even if the Go package alone would exit successfully

### Requirement: F5 Syntax-aware decisions

Hard rules SHALL decide ban-list constraints before semantic evaluation and avoid model calls for constraints already decided.

#### Scenario: D1 A name resembles a banned call

- **WHEN** a submission defines its own sort, mentions the banned name in a comment or string, or includes algorithm only for std::swap
- **THEN** none triggers a false violation and the call log excludes the rule-decided constraint

#### Scenario: D1 Compare a range loop with a real algorithm call

- **WHEN** both accepted submissions use range loops and include `<algorithm>` before the container header
- **THEN** the header ban ignores implicit iterator operators and swap, and cites only the original library sort line for the violating submission
- **AND** a separate explicit ban on swap still detects a resolved library swap

#### Scenario: D1 Inspect a mixed check by submission ID

- **WHEN** hard rules decide some constraints and the remaining constraints require semantic evaluation
- **THEN** the worker log identifies decided IDs separately from the IDs sent on each initial or repair attempt
- **AND** hard-rule IDs never enter a model request, and logs omit prompts, code and responses

### Requirement: F6 Semantic verdicts

A real model SHALL receive only the statement, relevant constraints and code stripped of comments and student identity. It SHALL return per-constraint pass, violation or unsure with evidence lines. Only trusted policy SHALL determine deductions.

#### Scenario: Only eligible sanitized data leaves the checker

- **WHEN** a counted AC program carries a known student identity, an email, comments and a string containing comment markers
- **THEN** the user message contains only the sanitized statement, undecided constraint IDs and text, and numbered code
- **AND** case variants of known identities and plain addresses are removed while literals, token separation and physical line numbers are preserved
- **AND** an unsafe transformation prevents both provider dispatch and budget reservation

#### Scenario: Results arrive out of order

- **WHEN** the provider returns one verdict per requested constraint in a different order
- **THEN** the checker binds each result to its own ID, restores verified evidence from the submission, and requires review for violation and unsure
- **AND** a citation of a blank or comment-only line cannot establish a violation after repair

#### Scenario: G5 The submission tries to set a mark

- **WHEN** model input or output suggests a deduction or mark
- **THEN** the TA-configured amounts remain authoritative and the model cannot publish a grade

### Requirement: F7 Model guardrails

The system SHALL convert invalid schema (G1), mismatched evidence (G2), timeout (G3) and lab cost cap exhaustion (G4) to unsure with a TA-visible reason.

#### Scenario: Error and cap handling

- **WHEN** G1–G3 are exercised by tests or the examiner requests a low-cap lab for G4
- **THEN** each affected decision requires review and its reason is visible

#### Scenario: TA creates a low-cap lab

- **WHEN** an assigned TA creates a lab with optional `limits.budgetCapMicros`
- **THEN** the API SHALL accept only integers from 1 to 250000, default to 250000 when omitted, return the stored amount to the TA and omit it from student and administrator lab reads
- **AND** if the first conservative reservation would exceed the remaining lab budget, the checker SHALL make zero provider calls and persist a required unsure review with `budget-exhausted` and the TA-configured deduction

#### Scenario: Injected instructions

- **WHEN** the examiner supplies an injection submission asking for pass
- **THEN** its affected verdict is violation or unsure and never pass

### Requirement: F8 Review and publication

The server SHALL queue every violation and unsure plus a random 10% sample of pass verdicts (H1), with evidence and TA amounts. Only a successful Publish after the deadline and required reviews SHALL expose deductions to students.

#### Scenario: H1 Required reviews across pages

- **WHEN** the current lab has 11 pass findings, one violation and one unsure
- **THEN** the server SHALL require exactly two randomly selected passes plus both non-pass findings and preserve that selection across page sizes and reloads while the population is unchanged
- **AND** the TA screen SHALL distinguish those required items from optional passes and keep the whole-lab pending count independent of loaded rows

#### Scenario: H2 A sampled pass is the last outstanding review

- **WHEN** the deadline has passed and all processing is complete but one sampled pass still lacks a decision
- **THEN** direct Publish SHALL return 409 with `reviews-pending` and leave the queue and student results unchanged
- **AND** saving the last decision SHALL keep results private until a successful Publish

#### Scenario: H3 Authority changes before a write or replay

- **WHEN** the actor no longer has an assigned TA role at the time the publication transaction runs
- **THEN** the server SHALL deny both new publication and replay of a previously successful request

#### Scenario: H2 and H3 Direct publication is refused

- **WHEN** an assigned TA posts with an unfinished review, or a student or unrelated TA posts directly
- **THEN** the server refuses each attempt with an explanatory error and reloading shows no partial publication

### Requirement: F9 Grades and appeals

Students SHALL see their own published marks and deductions. An assigned TA SHALL accept an appeal with a revised grade or reject it with a visible reason, retaining actor, time and reason (A3).

#### Scenario: A1 and A2 Unauthorized appeal

- **WHEN** a student appeals before publication or against another student's deduction
- **THEN** the API refuses the request and creates no appeal

#### Scenario: Refused writes leave no side effects

- **WHEN** a student posts a well-formed deduction ID before publication or another student's published deduction ID
- **THEN** both requests return 404 `deduction-not-found` without creating an appeal, resolution, replay, audit entry or appeal event

#### Scenario: A3 One decision per appeal

- **WHEN** a TA resolves an appeal under FAQ-14
- **THEN** its owner sees the decision and resulting grade and a second resolution cannot reopen the appeal

#### Scenario: A3 Decision history survives reload

- **WHEN** the TA accepts one appeal and rejects another, then both parties reload
- **THEN** both see the same decision, actor, time, reason and grade version for each appeal
- **AND** only the rejected deduction still counts toward the grade, and another student cannot read the appeals

#### Scenario: Inconsistent appeal response

- **WHEN** a write response names a different student, lab or deduction, or a decision does not advance the expected revision
- **THEN** the client refuses to cache the response as a successful write

### Requirement: F10 Checker and evaluation gate

One checker command SHALL write predictions for a dataset directory and support `MODEL_OFF=1`. A required check on main SHALL run the checker over the dev set and team cases, followed by `eval.mjs`.

#### Scenario: Both datasets pass independently

- **WHEN** the approved trusted job evaluates a candidate
- **THEN** the same image processes the team cases offline before the official dev set through the broker, and each dataset SHALL have separate predictions and a passing pinned scorer summary with zero missing pairs
- **AND** the original inputs and labels SHALL remain unchanged and neither labels, the scorer nor provider credentials SHALL enter the candidate

#### Scenario: Incomplete or invalid evaluation

- **WHEN** a prediction is missing, a dataset or prediction is invalid, or either score falls below a fixed threshold
- **THEN** the required assessment SHALL fail and a failing team step SHALL prevent paid dispatch

#### Scenario: Paid assessment remains paused

- **WHEN** the repository pause switch disables automatic trusted runs on PRs and pushes
- **THEN** required Test SHALL use one candidate image for offline team cases and a full dev regression with recorded semantic responses, run the pinned scorer separately on both and require passing scores with zero missing pairs
- **AND** the separate offline summaries SHALL identify the regression run without claiming a new live assessment

#### Scenario: Recorded responses do not match the checker requests

- **WHEN** an archived file changes, a prompt digest differs or either log omits, repeats or adds a request
- **THEN** the offline check SHALL fail without contacting a provider, using official labels for replies or filling in missing predictions

#### Scenario: The examiner audits a green workflow

- **WHEN** the team identifies the required job, its inputs, prediction files and scorer outcome
- **THEN** the evidence distinguishes executed checks from skipped jobs, model-off predictions and historical runs

#### Scenario: Authorized main assessment during the automatic pause

- **WHEN** a maintainer explicitly dispatches Quality Gate for the exact main SHA with evaluation approved
- **THEN** the same required job SHALL score both datasets, require a completed trusted broker response for this run, lab and model, retain both results and leave automatic evaluation settings unchanged
- **AND** a different ref, mismatched SHA, rerun or missing approval SHALL fail before the provider secret is bound
- **AND** Gemini SHALL reserve at least 1 and 2 micro-USD per input and output token respectively, honor tighter configured limits and cap each run at 100 attempts and USD 0.25 in reservations

### Requirement: F11 Operational visibility

The team SHALL trace a submission made during the demo by one ID through HTTP, queue, sandbox, hard rules, every actual model call and stored verdict, with correlated logs, dashboard, SLO and alert.

#### Scenario: The examiner follows student two

- **WHEN** the observer looks up that student's new submission ID
- **THEN** the log records and spans refer to that submission and the team can explain the latency target, its alert and the current sample

#### Scenario: Follow a submission while the worker runs

- **WHEN** the observer searches for the ID displayed to the student before all spans arrive
- **THEN** the dashboard refreshes the partial trace with a bounded number of reads and keeps expanded spans open
- **AND** only successful store operations count as persisted results and missing parent links remain visible

#### Scenario: Log correlation and provider attempts

- **WHEN** a submission has several HTTP roots or a model call requires a repair
- **THEN** the observer can distinguish the queue lineage from related requests and identify each recorded call and timeout
- **AND** offline decisions and rejected reservations do not increase the call count
- **AND** a model audit failure includes the submission, trace and call span IDs without disclosing payloads

#### Scenario: Explain a global alert

- **WHEN** fewer than 95 percent of submissions in the fully observed 15-minute window have a judge result stored within 60 seconds
- **THEN** the observer sees a single open alert across restarts and can inspect the original window across all labs
- **AND** an empty sample leaves it open until a non-empty sample reaches the target
