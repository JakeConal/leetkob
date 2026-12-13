package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/judge"
	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestLeaseHeartbeatPreventsTakeoverAndExpiryAllowsFencedReclaim(t *testing.T) {
	store, ctx := openSchema(t)
	opens := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)
	world := seedLab(t, ctx, store, opens, opens.Add(24*time.Hour))
	handler := newHandler(store, &manualClock{t: opens.Add(time.Minute)}, world)
	rec := postSubmission(t, handler, "student", world.labID, "lease-renew-0001", `{"source":"COMPLIANT\n"}`)
	subID := decodeAccept(t, rec.Body.Bytes()).ID

	t0 := opens.Add(2 * time.Minute)
	leased, err := store.LeaseJudgeJobs(ctx, "worker-a", 1, t0, t0.Add(60*time.Second))
	if err != nil || len(leased) != 1 || leased[0].Attempt != 1 {
		t.Fatalf("initial lease = %+v, %v", leased, err)
	}
	// Worker A renews before expiry: another worker cannot steal it at t0+65s.
	renewed, err := store.RenewJobLease(ctx, leased[0], "worker-a", t0.Add(30*time.Second), t0.Add(120*time.Second))
	if err != nil || !renewed {
		t.Fatalf("renew = %v, %v", renewed, err)
	}
	// Wrong worker ID cannot renew someone else's lease.
	stolen, err := store.RenewJobLease(ctx, leased[0], "worker-b", t0.Add(35*time.Second), t0.Add(180*time.Second))
	if err != nil || stolen {
		t.Fatalf("foreign renew = %v, %v", stolen, err)
	}
	early, err := store.LeaseJudgeJobs(ctx, "worker-b", 1, t0.Add(65*time.Second), t0.Add(125*time.Second))
	if err != nil || len(early) != 0 {
		t.Fatalf("expected active renewed lease not to be reclaimed, got %+v, %v", early, err)
	}

	// Once the lease expires (even before another worker reclaims it), Worker A
	// cannot revive the expired lease or commit a verdict on it.
	expiredRenew, err := store.RenewJobLease(ctx, leased[0], "worker-a", t0.Add(120*time.Second), t0.Add(180*time.Second))
	if err != nil || expiredRenew {
		t.Fatalf("expired renew before reclaim = %v, %v", expiredRenew, err)
	}
	if err := store.CommitVerdict(ctx, leased[0], judge.Result{
		Verdict: judge.VerdictWA,
		Tests:   []judge.TestResult{{ID: "hidden", Verdict: judge.VerdictWA, TimeMS: 1}},
	}, t0.Add(120*time.Second)); !errors.Is(err, judge.ErrStaleAttempt) {
		t.Fatalf("expired commit before reclaim = %v, want ErrStaleAttempt", err)
	}

	// Worker A crashes and stops renewing. After t0+120s, Worker B reclaims attempt 2.
	reclaimed, err := store.LeaseJudgeJobs(ctx, "worker-b", 1, t0.Add(121*time.Second), t0.Add(181*time.Second))
	if err != nil || len(reclaimed) != 1 || reclaimed[0].Attempt != 2 {
		t.Fatalf("reclaim = %+v, %v", reclaimed, err)
	}
	// Stale attempt 1 cannot renew or commit.
	lateRenew, err := store.RenewJobLease(ctx, leased[0], "worker-a", t0.Add(122*time.Second), t0.Add(240*time.Second))
	if err != nil || lateRenew {
		t.Fatalf("stale renew = %v, %v", lateRenew, err)
	}
	if err := store.CommitVerdict(ctx, leased[0], judge.Result{
		Verdict: judge.VerdictWA,
		Tests:   []judge.TestResult{{ID: "hidden", Verdict: judge.VerdictWA, TimeMS: 1}},
	}, t0.Add(122*time.Second)); !errors.Is(err, judge.ErrStaleAttempt) {
		t.Fatalf("stale commit = %v, want ErrStaleAttempt", err)
	}
	if err := store.CommitVerdict(ctx, reclaimed[0], judge.Result{
		Verdict: judge.VerdictAC,
		Tests:   []judge.TestResult{{ID: "hidden", Verdict: judge.VerdictAC, TimeMS: 2}},
	}, t0.Add(123*time.Second)); err != nil {
		t.Fatalf("reclaimed commit: %v", err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM judge_verdicts WHERE submission_id = $1 AND aggregate_verdict = 'AC'`, subID); got != 1 {
		t.Fatalf("AC verdicts = %d, want 1", got)
	}
}

func TestExhaustedJudgeRecoveryPreservesReceiptFencesStaleAndUnblocksPublish(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	store, databaseURL := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	opens := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)
	deadline := opens.Add(time.Hour)
	world := seedLab(t, ctx, store, opens, deadline)
	submittedAt := deadline.Add(-5 * time.Second)
	handler := newHandler(store, &manualClock{t: submittedAt}, world)
	rec := postSubmission(t, handler, "student", world.labID, "recover-judge-0001", `{"source":"LATE-WA\n"}`)
	subID := decodeAccept(t, rec.Body.Bytes()).ID

	// Simulate 3 crashed workers exhausting all attempts via expired leases.
	var staleJob domain.Job
	now := submittedAt.Add(time.Second)
	for attempt := 1; attempt <= judge.MaxAttempts; attempt++ {
		jobs, err := store.LeaseJudgeJobs(ctx, "crashed-worker", 1, now, now.Add(60*time.Second))
		if err != nil || len(jobs) != 1 || jobs[0].Attempt != attempt {
			t.Fatalf("attempt %d lease = %+v, %v", attempt, jobs, err)
		}
		staleJob = jobs[0]
		now = now.Add(61 * time.Second)
	}
	// Next poll transitions the exhausted expired lease to failed.
	if jobs, err := store.LeaseJudgeJobs(ctx, "poller", 1, now, now.Add(60*time.Second)); err != nil || len(jobs) != 0 {
		t.Fatalf("exhausted poll = %+v, %v", jobs, err)
	}

	// Publish stays blocked while the counted submission is infrastructure-failed.
	pubRepo := &PublicationRepo{Store: store}
	pubIn := publication.PublishInput{
		LabID: world.labID, ActorID: world.taID, Now: deadline.Add(time.Minute),
		IdempotencyKey: "publish-after-recovery-0001", Fingerprint: "empty",
	}
	if _, err := pubRepo.Publish(ctx, pubIn); !errors.Is(err, publication.ErrProcessingIncomplete) {
		t.Fatalf("publish before recovery = %v, want ErrProcessingIncomplete", err)
	}

	// Restricted worker login cannot requeue (no UPDATE(id) privilege on jobs).
	workerStore := openRestrictedWorkerForTest(t, ctx, store, databaseURL)
	if _, err := workerStore.RequeueFailedJob(ctx, subID, domain.KindJudge); err == nil {
		t.Fatal("restricted worker was allowed to requeue a failed job")
	} else {
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "42501" {
			t.Fatalf("worker requeue err = %v, want insufficient_privilege (42501)", err)
		}
	}

	// Operator DB-owner requeues with a fresh job ID fence and untouched received_at.
	recovered, err := store.RequeueFailedJob(ctx, subID, domain.KindJudge)
	if err != nil {
		t.Fatalf("RequeueFailedJob: %v", err)
	}
	if recovered.PreviousJobID != staleJob.JobID || recovered.NewJobID == staleJob.JobID || recovered.State != "pending" || recovered.AlreadyComplete {
		t.Fatalf("recovered = %+v", recovered)
	}
	if !recovered.ReceivedAt.Equal(submittedAt) {
		t.Fatalf("receivedAt = %v, want %v", recovered.ReceivedAt, submittedAt)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM submissions WHERE lab_id = $1`, world.labID); got != 1 {
		t.Fatalf("submissions count = %d, want 1", got)
	}
	// Non-failed job cannot be requeued again.
	if _, err := store.RequeueFailedJob(ctx, subID, domain.KindJudge); !errors.Is(err, ErrRecoveryNotFailed) {
		t.Fatalf("second requeue = %v, want ErrRecoveryNotFailed", err)
	}
	// Publish is STILL blocked while the recovered job is pending.
	if _, err := pubRepo.Publish(ctx, pubIn); !errors.Is(err, publication.ErrProcessingIncomplete) {
		t.Fatalf("publish while requeued pending = %v, want ErrProcessingIncomplete", err)
	}
	// Old stale job ID cannot commit even if attempt 1 is leased next.
	fresh, err := store.LeaseJudgeJobs(ctx, "healthy-worker", 1, now.Add(time.Second), now.Add(61*time.Second))
	if err != nil || len(fresh) != 1 || fresh[0].JobID != recovered.NewJobID || fresh[0].Attempt != 1 {
		t.Fatalf("fresh lease = %+v, %v", fresh, err)
	}
	if err := store.CommitVerdict(ctx, staleJob, judge.Result{
		Verdict: judge.VerdictAC, Tests: []judge.TestResult{{ID: "hidden", Verdict: judge.VerdictAC, TimeMS: 1}},
	}, now.Add(2*time.Second)); !errors.Is(err, judge.ErrStaleAttempt) {
		t.Fatalf("old job id commit = %v, want ErrStaleAttempt", err)
	}
	// Healthy worker commits WA verdict -> Publish now succeeds cleanly.
	if err := store.CommitVerdict(ctx, fresh[0], judge.Result{
		Verdict: judge.VerdictWA, Tests: []judge.TestResult{{ID: "hidden", Verdict: judge.VerdictWA, TimeMS: 4}},
	}, now.Add(2*time.Second)); err != nil {
		t.Fatalf("fresh commit: %v", err)
	}
	if _, err := pubRepo.Publish(ctx, pubIn); err != nil {
		t.Fatalf("publish after recovery: %v", err)
	}
	// Post-publication recovery is always refused.
	if _, err := store.RequeueFailedJob(ctx, subID, domain.KindJudge); !errors.Is(err, ErrRecoveryPublished) {
		t.Fatalf("requeue after publish = %v, want ErrRecoveryPublished", err)
	}
	var finalReceived time.Time
	if err := store.pool.QueryRow(ctx, `SELECT received_at FROM submissions WHERE id = $1::uuid`, subID).Scan(&finalReceived); err != nil {
		t.Fatal(err)
	}
	if !finalReceived.UTC().Equal(submittedAt) {
		t.Fatalf("final received_at = %v, want %v", finalReceived, submittedAt)
	}
}

func TestFailedCheckRecoveryRequeuesMissingAndSettlesComplete(t *testing.T) {
	store, ctx := openSchema(t)
	opens := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)
	world := seedLab(t, ctx, store, opens, opens.Add(time.Hour))
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO lab_constraints (lab_id, revision, constraint_id, position, body, deduction_hundredths)
			VALUES ($1::uuid, 1, 'C1', 1, 'Do not use std::sort', 300)`, world.labID)
	}); err != nil {
		t.Fatal(err)
	}
	handler := newHandler(store, &manualClock{t: opens.Add(time.Minute)}, world)
	rec := postSubmission(t, handler, "student", world.labID, "recover-check-0001", `{"source":"COMPLIANT\n"}`)
	subID := decodeAccept(t, rec.Body.Bytes()).ID

	now := opens.Add(2 * time.Minute)
	judgeJobs, err := store.LeaseJudgeJobs(ctx, "w", 1, now, now.Add(time.Minute))
	if err != nil || len(judgeJobs) != 1 {
		t.Fatalf("judge lease = %+v, %v", judgeJobs, err)
	}
	if err := store.CommitVerdict(ctx, judgeJobs[0], judge.Result{
		Verdict: judge.VerdictAC, Tests: []judge.TestResult{{ID: "hidden", Verdict: judge.VerdictAC, TimeMS: 2}},
	}, now.Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	// Exhaust all 3 check attempts without storing findings.
	var lastCheck domain.Job
	for attempt := 1; attempt <= checkMaxAttempts; attempt++ {
		checks, err := store.LeaseCheckJobs(ctx, "w", 1, now, now.Add(time.Minute))
		if err != nil || len(checks) != 1 {
			t.Fatalf("check attempt %d = %+v, %v", attempt, checks, err)
		}
		lastCheck = checks[0]
		if err := store.FailCheck(ctx, lastCheck, "transient analyzer failure"); err != nil {
			t.Fatal(err)
		}
	}
	recovered, err := store.RequeueFailedJob(ctx, subID, domain.KindCheck)
	if err != nil || recovered.State != "pending" || recovered.AlreadyComplete || recovered.NewJobID == lastCheck.JobID {
		t.Fatalf("check recovery = %+v, %v", recovered, err)
	}

	// Now simulate findings committed before all 3 check attempts failed: recovery settles as done.
	for attempt := 1; attempt <= checkMaxAttempts; attempt++ {
		checks, err := store.LeaseCheckJobs(ctx, "w", 1, now, now.Add(time.Minute))
		if err != nil || len(checks) != 1 {
			t.Fatalf("check re-attempt %d = %+v, %v", attempt, checks, err)
		}
		if attempt == 1 {
			if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
				return tx.Exec(ctx, `
					INSERT INTO findings (submission_id, lab_id, constraint_id, generation, test_revision,
					    constraint_revision, source_sha256, source_kind, verdict, deduction_hundredths, required_review)
					SELECT id, lab_id, 'C1', generation, test_revision, constraint_revision,
					       source_sha256, 'hard-rule', 'pass', 0, false
					FROM submissions WHERE id = $1::uuid`, subID)
			}); err != nil {
				t.Fatal(err)
			}
		}
		if err := store.FailCheck(ctx, checks[0], "post-finding worker crash"); err != nil {
			t.Fatal(err)
		}
	}
	settled, err := store.RequeueFailedJob(ctx, subID, domain.KindCheck)
	if err != nil || !settled.AlreadyComplete || settled.State != "done" {
		t.Fatalf("settled check recovery = %+v, %v", settled, err)
	}
}
