# service-operations Specification

## Purpose

Defines observable, privacy-preserving operations and reproducible workload and incident evidence for a public teaching service, including queue recovery and model-cost visibility.

## Requirements

### Requirement: Authorized read-only operations access

Operational views SHALL require an authenticated dedicated observer authorized by server configuration. They SHALL deny access when the allowlist is empty or the caller is not an observer, expose no mutation action and return non-cacheable responses. Ordinary student or TA roles SHALL NOT imply global operations access.

#### Scenario: An examiner uses the observer account

- **WHEN** an authorized observer opens metrics, a submission trace or alert history
- **THEN** read-only data is returned without providing configuration or administrative mutation capabilities

#### Scenario: A student probes operations

- **WHEN** an authenticated non-observer student requests an operations endpoint
- **THEN** the API refuses access with the existing authorization problem and discloses no telemetry

#### Scenario: Observer eligibility changes

- **WHEN** an allowlisted student gains a class membership, loses the student role or is removed from the allowlist
- **THEN** the next authenticated metrics, trace or alert request returns HTTP 403 without revealing operational data

### Requirement: Submission-correlated safe logs and traces

Structured logs SHALL include time, level, service and submission correlation. A submission's trace SHALL connect HTTP receipt across the queue to sandbox judging, hard rules, each dispatched model call and stored outcomes, with step durations and model plus known tokens or cost. Telemetry SHALL exclude credentials, submitted source, hidden tests, prompts, raw provider payloads and student identity.

#### Scenario: The examiner follows a new submission

- **WHEN** the observer searches by its submission ID
- **THEN** all recorded API and worker stages are linked through valid trace lineage, including model attempts, without logging protected contents

#### Scenario: A provider failure contains unsafe response text

- **WHEN** a model call fails with a payload containing a prompt, identity or secret-like value
- **THEN** telemetry exposes only allowed status, timing and usage fields and omits the raw response and free-form error

### Requirement: Complete operational dashboard measurements

The dashboard SHALL show request rate and errors, judge/check queue depth and oldest age, judge duration, model call count/latency/errors/timeouts, unsure share and spend against the selected lab's cap. Measurements SHALL define scope, units and denominators, distinguish known settled spend from open or retained holds, and preserve unknown usage as unknown.

#### Scenario: A lab reaches provider throttling or its budget cap

- **WHEN** the observer filters the dashboard to that lab and time window
- **THEN** failed physical calls, prevented dispatches, unsure outcomes and charged budget are distinguishable and missing provider token counts are not fabricated

#### Scenario: An observer narrows a metrics window

- **WHEN** the observer requests a lab over a valid half-open interval `[from, to)` of at most seven days
- **THEN** request rates and model calls use that interval, queue depth reflects current work, cap usage includes cumulative holds, and zero findings yield a null unsure share

#### Scenario: No trace is available

- **WHEN** an authorized observer looks up a valid submission UUID with no recorded spans
- **THEN** the trace endpoint returns HTTP 404 without disclosing submission contents

### Requirement: Durable judge latency SLO and alert evidence

The service SHALL publish the SLO that at least 95% of durably accepted submissions reach a stored final judge result within 60 seconds. Each minute it SHALL evaluate receipt times in `[now - 16m, now - 1m)`, count each acceptance once and persist alert transitions with matching structured logs. Empty windows SHALL report no-data without resolving an open alert.

#### Scenario: A result is missing or late

- **WHEN** an accepted submission in the evaluated window lacks a final stored result within 60 seconds
- **THEN** it counts as a miss regardless of later completion; AC, WA, TLE, CE, RE and MLE are final judge results and checker completion is measured separately

#### Scenario: The examiner verifies an alert that actually fired

- **WHEN** retained history is compared with the corresponding log and submission timestamps
- **THEN** a real firing transition and its evaluation sample agree, survive restart and are not replaced by a configured-but-never-fired rule

#### Scenario: An open alert survives an idle interval

- **WHEN** a breach is followed by another failing sample and then an empty window
- **THEN** the original alert remains open with its original sample, the empty window reports `no-data`, and only a subsequent non-empty sample at or above 95% resolves it

### Requirement: Self-contained eighty-student burst

The workload SHALL run from `load/` as a container with no mounts and only network access, given the base URL and marking credentials. It SHALL authenticate 80 distinct students and submit once each to one lab, dispatching all initial requests within 10 seconds while preserving every sandbox control and normal model-budget enforcement.

#### Scenario: The examiner repeats the workload

- **WHEN** the documented container command runs against the public release with valid marking accounts
- **THEN** it requires no host fixtures, sends the full burst, uses stable per-student idempotency on retries and stops within the examiner's 15-minute limit

### Requirement: Complete workload outcome accounting

The workload SHALL report accepted submissions, final judge results, failures by status, duplicates, submit-to-result p50/p95, queue drain, submissions reaching the model and measured call costs. It SHALL reconcile all 80 students, include refusals and uncertain admissions, and record attempts and retry outcomes separately from final submission outcomes.

#### Scenario: A rate-limited admission is retried

- **WHEN** an initial request receives 429 and is retried with its original key
- **THEN** the report retains the 429 attempt and verifies exactly one stored submission; a refusal never reaching the queue remains lost unless later admission is proven

#### Scenario: A full-mark workload completes

- **WHEN** the examiner stops the run at 15 minutes
- **THEN** all 80 submissions have final judge results, none is duplicated and no HTTP 5xx occurred, with actual timings and costs retained

#### Scenario: The judge finishes before the checker

- **WHEN** all 80 judge results are final but checker jobs or open model reservations remain at the runner cutoff
- **THEN** the run reports failure with the outstanding work and retains the 80 judge outcomes, their observed latencies and the separate queue timings

#### Scenario: The deployment changes during the burst

- **WHEN** the opening and closing version checks return different commits
- **THEN** the report preserves both hashes, flags the change and cannot report a passing single-revision run

### Requirement: Revision-bound workload evidence

`load/RESULT.md` SHALL identify run time with time zone, URL, observed commit, script output, a dashboard screenshot taken during that run, the first observed bottleneck and the resulting change commit. Earlier runs SHALL keep their original revisions; changed latency, SLO misses, unknown usage and cap-induced unsure outcomes SHALL be disclosed.

#### Scenario: Existing evidence predates the release

- **WHEN** an earlier run is cited in a release assessment
- **THEN** its measured SHA remains explicit and it is not represented as a new run of the tag; any new run has its own output and contemporaneous screenshot

#### Scenario: A provider switch leaves the application revision unchanged

- **WHEN** a second run uses a different model or timeout on the same commit
- **THEN** the report distinguishes the configurations, shows the separate outcomes and identifies the change and its evidence without attributing earlier calls or costs to the new provider

### Requirement: Recoverable fenced processing

API and worker restarts SHALL preserve accepted work, committed verdicts, reviews, grades, appeals and replay history. Expired leases SHALL permit bounded recovery with attempt fencing; stale owners SHALL NOT commit or release a newer owner's work. Operational requeue SHALL preserve original receipt time and all publication gates.

#### Scenario: A worker crashes while holding a lease

- **WHEN** a replacement worker recovers the expired job
- **THEN** at most one result set commits, old writes are rejected and the submission's deadline eligibility is unchanged

### Requirement: Evidence-backed incident post-mortem

A report under `docs/postmortem/<YYYY-MM-DD>-<slug>.md` SHALL describe a real event with summary, impact, timestamped evidenced timeline, detection, root cause mechanism, verified fix and follow-ups with owner/status. Injected incidents SHALL be labelled on the first line. At least one follow-up SHALL be completed and linked, and one SHALL improve detection.

#### Scenario: An examiner audits the incident

- **WHEN** each timeline entry and fix is checked against original logs, commits, CI or messages
- **THEN** the times and mechanism agree, affected users and duration and mark impact are explicit, and the report states whether the current alert would detect recurrence
