# Worker crash and failed-job recovery runbook

This runbook covers how LeeTKOB recovers when a judging or checking worker stops mid-job or when a submission exhausts all durable retry attempts.

## Automatic recovery from a single worker crash

- **Bounded leases with heartbeat renewal:** The worker defaults to a **60-second** lease for `judge` jobs (`WORKER_JUDGE_LEASE_SECONDS`, range `5–900`) and a **90-second** lease for `check` jobs (`WORKER_CHECK_LEASE_SECONDS`, range `5–900`).
- While a worker is actively running a sandbox or model check, a heartbeat goroutine extends `jobs.lease_expires_at` every one-third of the lease duration (`RenewJobLease`, fenced by exact `id`, `attempt`, `state = 'leased'`, and `worker_id`). Legitimately long labs therefore keep their lease alive without timing out.
- If a worker crashes or is OOM-killed (`SIGKILL`), its heartbeat stops immediately. Once `lease_expires_at` passes (≤60 seconds for judging, ≤90 seconds for checking), another healthy worker reclaims the job, increments `attempt` (up to `3`), and completes it.
- **Attempt fencing:** Any late `CommitVerdict`, `FailJudge`, `CompleteCheck`, `FailCheck`, or `RenewJobLease` call from the previous attempt is rejected (`ErrStaleAttempt` / `ErrStale`) and writes nothing.
- **Checker writes:** The checker cancels active work when renewal is refused. A temporary renewal error permits another attempt only within the last confirmed lease. Saving findings locks the lab and then the job in the same transaction. The restricted worker must match the job, submission revision, owner and attempt, with an unexpired lease. A stale worker leaves the replacement job untouched. Cancellation cannot retract a provider call already sent.
- **Trace checks:** Each API or worker process has up to four application connections and two dedicated PostgreSQL connections for spans. Check for `telemetry persistence failed` in both logs if a trace is incomplete. Span writes remain bounded to 500 ms and independent of submission acceptance. Compare distinct successful submission POSTs with stored submissions, filtering out status reads and idempotent replays.

## Operator recovery after retry exhaustion (`state = 'failed'`)

If an infrastructure outage (such as Docker daemon failure or host OOM) exhausts all 3 attempts on a counted submission:

- The job transitions to `state = 'failed'`.
- For judge jobs, the submission shows `infrastructure-failed` to the student and **never** records a synthetic verdict (`AC`/`WA`/`TLE`/`CE`/`RE`/`MLE`).
- **Publication remains blocked** (`ErrProcessingIncomplete`) because the counted submission is incomplete. Do **not** weaken or bypass publication readiness gates, do **not** alter `submissions.received_at`, and do **not** ask the student to create a second submission after the deadline.

After resolving the underlying infrastructure fault and verifying healthy workers:

1. Identify affected failed jobs using the DB-owner connection (read-only query; never print credentials or source code):

   ```sql
   SELECT id, submission_id, lab_id, kind, attempt, last_error, completed_at
   FROM jobs
   WHERE state = 'failed'
   ORDER BY completed_at DESC;
   ```

2. Requeue one failed job via the operator-only `recover-job` binary baked into the API image (requires DB-owner `DATABASE_URL`; the restricted `leetkob_worker` role lacks `UPDATE (id)` privilege on `jobs`):

   ```sh
   docker compose --env-file /etc/leetkob/deploy.env -f deploy/docker-compose.yml \
     run --rm --no-deps --entrypoint /usr/local/bin/recover-job api \
     -submission-id <SUBMISSION_UUID> -kind judge
   ```

   Use `-kind check` for a failed constraint-check job on an Accepted submission.

3. What `recover-job` guarantees inside a single locked transaction:
   - Locks `labs` (`FOR UPDATE`) and **refuses** if the lab is already published (`ErrRecoveryPublished`).
   - Refuses if the current-revision job is not in `state = 'failed'` (`ErrRecoveryNotFailed`).
   - Replaces `jobs.id` with a **fresh UUID** (`attempt = 0`, `state = 'pending'`), permanently fencing out any zombie attempt from the previous failed job ID.
   - Resets `submissions.state = 'queued'` and clears `infrastructure_error` for judge recovery while leaving `submissions.received_at`, `server_seq`, `source`, `source_sha256`, and `counted_selections` **untouched**.
   - If a failed `check` job already has a complete set of findings for its current revision, transitions the job directly to `state = 'done'` (`alreadyComplete: true`) without re-running the model.
   - Prints only safe JSON metadata (`submissionId`, `labId`, `kind`, `previousJobId`, `newJobId`, `state`, `alreadyComplete`, `receivedAt`).

4. Wait for the healthy worker to finish judging and checking, verify any required reviews in the TA review queue, and proceed with normal `Publish`.
