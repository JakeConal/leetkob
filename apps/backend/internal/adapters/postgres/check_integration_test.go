package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/review"
)

// Identifiers used only by the check-adapter fixtures.
const (
	checkAdapterLab   = reviewLabA
	checkAdapterSubA  = "70000000-0000-4000-8000-000000000001"
	checkAdapterSubB  = "70000000-0000-4000-8000-000000000002"
	checkAdapterSubC  = "70000000-0000-4000-8000-000000000003"
	checkAdapterSubD  = "70000000-0000-4000-8000-000000000004"
	checkAdapterStuC  = reviewStu2
	checkSourceStable = "int main() {\n    stable_sort(a, a + n);\n    return 0;\n}\n"
)

func seedCheckConstraints(t *testing.T, pool *pgxpool.Pool, labID string) {
	t.Helper()
	constraints := []struct {
		id    string
		text  string
		cents int
	}{
		{"C1", "Do not call `std::sort`.", 300},
		{"C2", "Implement merge sort.", 400},
		{"C3", "Keep the output stable.", 250},
	}
	for _, constraint := range constraints {
		if _, err := pool.Exec(context.Background(), `
			INSERT INTO lab_constraints (lab_id, constraint_id, text, deduction_cents, revision)
			VALUES ($1, $2, $3, $4, 1)`,
			labID, constraint.id, constraint.text, constraint.cents,
		); err != nil {
			t.Fatalf("seed constraint %s: %v", constraint.id, err)
		}
	}
}

func seedJudgeJob(t *testing.T, pool *pgxpool.Pool, submissionID, labID, source string, revision int) string {
	t.Helper()
	digest := sha256.Sum256([]byte(source))
	var jobID string
	if err := pool.QueryRow(context.Background(), `
		INSERT INTO jobs (id, kind, submission_id, lab_id, generation, test_revision,
			constraint_revision, source_sha256)
		VALUES (gen_random_uuid(), 'judge', $1, $2, 1, $3, $3, $4)
		RETURNING id::text`, submissionID, labID, revision, digest[:],
	).Scan(&jobID); err != nil {
		t.Fatalf("seed judge job: %v", err)
	}
	return jobID
}

func leaseOne(t *testing.T, store *Store, worker string) LeasedJob {
	t.Helper()
	leased, err := store.LeaseJobs(context.Background(), worker, 10, time.Now().UTC(), time.Minute)
	if err != nil {
		t.Fatalf("lease jobs: %v", err)
	}
	if len(leased) != 1 {
		t.Fatalf("leased %d jobs, want exactly one", len(leased))
	}
	return leased[0]
}

func commitAccepted(t *testing.T, store *Store, submissionID, labID, source string, revision int) {
	t.Helper()
	jobID := seedJudgeJob(t, store.Pool(), submissionID, labID, source, revision)
	_ = jobID
	job := leaseOne(t, store, "check-adapter-judge")
	if err := store.CommitJudgeResult(context.Background(), job.JobID, job.Attempt,
		JudgeOutcome{Verdict: "AC"}, time.Now().UTC()); err != nil {
		t.Fatalf("commit accepted judge result: %v", err)
	}
}

func countCheckJobsFor(t *testing.T, pool *pgxpool.Pool, submissionID string) int {
	t.Helper()
	var count int
	if err := pool.QueryRow(context.Background(),
		`SELECT count(*) FROM jobs WHERE submission_id = $1 AND kind = 'check'`,
		submissionID).Scan(&count); err != nil {
		t.Fatalf("count check jobs: %v", err)
	}
	return count
}

func countFindingsFor(t *testing.T, pool *pgxpool.Pool, submissionID string) int {
	t.Helper()
	var count int
	if err := pool.QueryRow(context.Background(),
		`SELECT count(*) FROM findings WHERE submission_id = $1`, submissionID).Scan(&count); err != nil {
		t.Fatalf("count findings: %v", err)
	}
	return count
}

// PA3-CHECK matrix 1: the judge commit enqueues checker intent only for the
// current counted Accepted submission. WA and a superseded (counted=false)
// submission never create a check job.
func TestCommitJudgeResultEnqueuesCheckForCountedAcceptedWork(t *testing.T) {
	world := newReviewWorld(t)
	ctx := context.Background()

	seedReviewSubmission(t, world.pool, checkAdapterSubA, checkAdapterLab, reviewStu, true, "queued", reviewSource)
	seedReviewSubmission(t, world.pool, checkAdapterSubB, checkAdapterLab, reviewStu, false, "queued", checkSourceStable)
	seedReviewSubmission(t, world.pool, checkAdapterSubC, checkAdapterLab, checkAdapterStuC, true, "queued", checkSourceStable)

	var waJobID string
	for submissionID, source := range map[string]string{
		checkAdapterSubA: reviewSource,
		checkAdapterSubB: checkSourceStable,
		checkAdapterSubC: checkSourceStable,
	} {
		jobID := seedJudgeJob(t, world.pool, submissionID, checkAdapterLab, source, 1)
		if submissionID == checkAdapterSubC {
			waJobID = jobID
		}
	}
	leased, err := world.store.LeaseJobs(ctx, "check-adapter", 10, time.Now().UTC(), time.Minute)
	if err != nil {
		t.Fatalf("lease jobs: %v", err)
	}
	if len(leased) != 3 {
		t.Fatalf("leased %d jobs, want three", len(leased))
	}
	for _, job := range leased {
		verdict := "AC"
		if job.JobID == waJobID {
			verdict = "WA"
		}
		if err := world.store.CommitJudgeResult(ctx, job.JobID, job.Attempt,
			JudgeOutcome{Verdict: verdict}, time.Now().UTC()); err != nil {
			t.Fatalf("commit %s: %v", verdict, err)
		}
	}

	if got := countCheckJobsFor(t, world.pool, checkAdapterSubA); got != 1 {
		t.Fatalf("counted AC submission check jobs = %d, want 1", got)
	}
	for name, submissionID := range map[string]string{
		"superseded":   checkAdapterSubB,
		"wrong answer": checkAdapterSubC,
	} {
		if got := countCheckJobsFor(t, world.pool, submissionID); got != 0 {
			t.Fatalf("%s submission check jobs = %d, want 0", name, got)
		}
		if got := countFindingsFor(t, world.pool, submissionID); got != 0 {
			t.Fatalf("%s submission findings = %d, want 0", name, got)
		}
	}
}

// PA3-CHECK-04/06: the check commit stores one revision-bound finding per
// constraint with TA-configured deductions and restricted call provenance.
func TestCommitCheckResultPersistsRevisionBoundFindings(t *testing.T) {
	world := newReviewWorld(t)
	ctx := context.Background()
	seedCheckConstraints(t, world.pool, checkAdapterLab)
	seedReviewSubmission(t, world.pool, checkAdapterSubA, checkAdapterLab, reviewStu, true, "queued", reviewSource)
	commitAccepted(t, world.store, checkAdapterSubA, checkAdapterLab, reviewSource, 1)

	job := leaseOne(t, world.store, "check-adapter-check")
	if job.Kind != domain.KindCheck {
		t.Fatalf("leased kind = %s, want check", job.Kind)
	}
	timeout := "timeout"
	outcome := CheckOutcome{
		Calls: []CheckCall{{
			ReservationID:     "",
			ProviderRequestID: "req-check-1",
			Model:             "test-model",
			InputTokens:       21,
			OutputTokens:      8,
			ElapsedMs:         73,
			CostCents:         3,
		}},
		Findings: []CheckFinding{
			{
				ConstraintID: "C1", ConstraintRevision: 1,
				SourceKind: SourceKindHardRule, Verdict: review.VerdictViolation,
				Evidence:       []review.Evidence{{Line: 2, Text: "    stable_sort(a, a + n);"}},
				DeductionCents: 300, CallIndex: -1,
			},
			{ConstraintID: "C2", ConstraintRevision: 1, SourceKind: SourceKindModel,
				Verdict: review.VerdictPass, DeductionCents: 400, CallIndex: 0},
			{ConstraintID: "C3", ConstraintRevision: 1, SourceKind: SourceKindModel,
				Verdict: review.VerdictUnsure, UnsureCause: &timeout,
				DeductionCents: 250, CallIndex: 0},
		},
	}
	if err := world.store.CommitCheckResult(ctx, job.JobID, job.Attempt, outcome, time.Now().UTC()); err != nil {
		t.Fatalf("commit check result: %v", err)
	}

	if got := countFindingsFor(t, world.pool, checkAdapterSubA); got != 3 {
		t.Fatalf("findings = %d, want three", got)
	}
	var callID string
	if err := world.pool.QueryRow(context.Background(), `
		SELECT id::text FROM check_calls WHERE submission_id = $1`, checkAdapterSubA,
	).Scan(&callID); err != nil {
		t.Fatalf("read check call: %v", err)
	}

	type storedFinding struct {
		sourceKind, verdict string
		cause               *string
		deduction           int
		required            bool
		callID              *string
		evidence            []review.Evidence
	}
	read := func(constraintID string) storedFinding {
		t.Helper()
		var stored storedFinding
		var evidenceJSON []byte
		if err := world.pool.QueryRow(context.Background(), `
			SELECT source_kind, checker_verdict, unsure_cause, deduction_cents,
				required_review, check_call_id::text, evidence
			FROM findings WHERE submission_id = $1 AND constraint_id = $2`,
			checkAdapterSubA, constraintID,
		).Scan(&stored.sourceKind, &stored.verdict, &stored.cause, &stored.deduction,
			&stored.required, &stored.callID, &evidenceJSON); err != nil {
			t.Fatalf("read finding %s: %v", constraintID, err)
		}
		if err := json.Unmarshal(evidenceJSON, &stored.evidence); err != nil {
			t.Fatalf("decode evidence %s: %v", constraintID, err)
		}
		return stored
	}

	hard := read("C1")
	if hard.sourceKind != SourceKindHardRule || hard.verdict != review.VerdictViolation ||
		!hard.required || hard.callID != nil || hard.deduction != 300 {
		t.Fatalf("hard-rule finding = %+v", hard)
	}
	if len(hard.evidence) != 1 || hard.evidence[0].Line != 2 {
		t.Fatalf("hard-rule evidence = %+v", hard.evidence)
	}
	modelPass := read("C2")
	if modelPass.sourceKind != SourceKindModel || modelPass.verdict != review.VerdictPass ||
		modelPass.required || modelPass.callID == nil || *modelPass.callID != callID ||
		modelPass.deduction != 400 {
		t.Fatalf("model pass finding = %+v", modelPass)
	}
	modelUnsure := read("C3")
	if modelUnsure.verdict != review.VerdictUnsure || !modelUnsure.required ||
		modelUnsure.cause == nil || *modelUnsure.cause != "timeout" ||
		modelUnsure.callID == nil || *modelUnsure.callID != callID {
		t.Fatalf("model unsure finding = %+v", modelUnsure)
	}

	var providerRequestID, modelName string
	var inputTokens, outputTokens, elapsed, cost int
	var revision int
	if err := world.pool.QueryRow(context.Background(), `
		SELECT provider_request_id, model, input_tokens, output_tokens, elapsed_ms,
			cost_cents, constraint_revision
		FROM check_calls WHERE submission_id = $1`, checkAdapterSubA,
	).Scan(&providerRequestID, &modelName, &inputTokens, &outputTokens, &elapsed,
		&cost, &revision); err != nil {
		t.Fatalf("read provenance: %v", err)
	}
	if providerRequestID != "req-check-1" || modelName != "test-model" ||
		inputTokens != 21 || outputTokens != 8 || elapsed != 73 || cost != 3 || revision != 1 {
		t.Fatalf("provenance = %q %q %d/%d %dms %d cents rev %d",
			providerRequestID, modelName, inputTokens, outputTokens, elapsed, cost, revision)
	}

	// The job is done, so the same attempt cannot be committed twice.
	if err := world.store.CommitCheckResult(ctx, job.JobID, job.Attempt, outcome,
		time.Now().UTC()); !errors.Is(err, ErrStaleFence) {
		t.Fatalf("duplicate check commit err = %v, want ErrStaleFence", err)
	}
	if got := countFindingsFor(t, world.pool, checkAdapterSubA); got != 3 {
		t.Fatalf("duplicate commit changed findings: %d", got)
	}
}

// PA3-CHECK matrix 2: a check job whose submission is superseded, no longer
// Accepted or bound to another revision finishes without writing findings.
func TestCommitCheckResultIsolatesStaleWork(t *testing.T) {
	world := newReviewWorld(t)
	ctx := context.Background()
	seedCheckConstraints(t, world.pool, checkAdapterLab)
	seedReviewSubmission(t, world.pool, checkAdapterSubA, checkAdapterLab, reviewStu, true, "queued", reviewSource)
	commitAccepted(t, world.store, checkAdapterSubA, checkAdapterLab, reviewSource, 1)

	// A later submission supersedes the first one before its check runs.
	if _, err := world.pool.Exec(ctx,
		`UPDATE submissions SET counted = false WHERE id = $1`, checkAdapterSubA); err != nil {
		t.Fatalf("supersede submission: %v", err)
	}
	job := leaseOne(t, world.store, "check-adapter-stale")
	outcome := CheckOutcome{Findings: []CheckFinding{
		{ConstraintID: "C1", ConstraintRevision: 1, SourceKind: SourceKindHardRule,
			Verdict: review.VerdictViolation, Evidence: []review.Evidence{{Line: 2, Text: "x"}},
			DeductionCents: 300, CallIndex: -1},
	}}
	if err := world.store.CommitCheckResult(ctx, job.JobID, job.Attempt, outcome, time.Now().UTC()); err != nil {
		t.Fatalf("commit for superseded submission: %v", err)
	}
	if got := countFindingsFor(t, world.pool, checkAdapterSubA); got != 0 {
		t.Fatalf("superseded submission stored %d findings, want 0", got)
	}
	var state string
	if err := world.pool.QueryRow(ctx, `SELECT state FROM jobs WHERE id = $1`, job.JobID).Scan(&state); err != nil {
		t.Fatalf("read job state: %v", err)
	}
	if state != "done" {
		t.Fatalf("skipped check job state = %s, want done", state)
	}

	// A check job bound to another immutable lab revision cannot write.
	seedReviewSubmission(t, world.pool, checkAdapterSubD, checkAdapterLab, checkAdapterStuC, true, "judged", checkSourceStable)
	var staleJobID string
	if err := world.pool.QueryRow(ctx, `
		INSERT INTO jobs (id, kind, submission_id, lab_id, generation, test_revision,
			constraint_revision, source_sha256)
		SELECT gen_random_uuid(), 'check', s.id, s.lab_id, s.generation, 2, 2, s.source_sha256
		FROM submissions s WHERE s.id = $1
		RETURNING id::text`, checkAdapterSubD).Scan(&staleJobID); err != nil {
		t.Fatalf("seed stale check job: %v", err)
	}
	stale := leaseOne(t, world.store, "check-adapter-stale-rev")
	if stale.JobID != staleJobID {
		t.Fatalf("leased job %s, want the stale revision job", stale.JobID)
	}
	if err := world.store.CommitCheckResult(ctx, stale.JobID, stale.Attempt, outcome, time.Now().UTC()); err != nil {
		t.Fatalf("commit stale revision: %v", err)
	}
	if got := countFindingsFor(t, world.pool, checkAdapterSubD); got != 0 {
		t.Fatalf("stale revision stored %d findings, want 0", got)
	}
}

// PA3-CHECK-02/05: the trusted check input carries the immutable lab revision,
// the TA-configured deductions and the original source hash.
func TestGetCheckInputReturnsTrustedRevisionInput(t *testing.T) {
	world := newReviewWorld(t)
	seedCheckConstraints(t, world.pool, checkAdapterLab)
	seedReviewSubmission(t, world.pool, checkAdapterSubA, checkAdapterLab, reviewStu, true, "judged", reviewSource)

	input, err := world.store.GetCheckInput(context.Background(), checkAdapterSubA)
	if err != nil {
		t.Fatalf("get check input: %v", err)
	}
	digest := sha256.Sum256([]byte(reviewSource))
	if input.SubmissionID != checkAdapterSubA || input.LabID != checkAdapterLab ||
		input.Source != reviewSource || input.SourceSHA256 != fmt.Sprintf("%x", digest) ||
		input.Generation != 1 || input.Revision != 1 || !input.Counted ||
		input.State != "judged" || input.Verdict != "AC" {
		t.Fatalf("check input = %+v", input)
	}
	if len(input.Constraints) != 3 {
		t.Fatalf("constraints = %+v, want three", input.Constraints)
	}
	want := map[string]int{"C1": 300, "C2": 400, "C3": 250}
	for _, constraint := range input.Constraints {
		if constraint.Revision != 1 || want[constraint.ID] != constraint.DeductionCents {
			t.Fatalf("constraint = %+v, want revision 1 and the TA deduction %d", constraint, want[constraint.ID])
		}
	}
	if _, err := world.store.GetCheckInput(context.Background(), "99999999-9999-4999-8999-999999999999"); !errors.Is(err, ErrSubmissionNotFound) {
		t.Fatalf("absent input err = %v, want ErrSubmissionNotFound", err)
	}
}

// PA3-CHECK matrix 4: findings and call provenance are private. The
// student-facing submission projection never carries them, while the
// assigned-TA queue returns them and another class's TA is concealed.
func TestCheckFindingsStayPrivateToTheAssignedTA(t *testing.T) {
	world := newReviewWorld(t)
	ctx := context.Background()
	seedCheckConstraints(t, world.pool, checkAdapterLab)
	seedReviewSubmission(t, world.pool, checkAdapterSubA, checkAdapterLab, reviewStu, true, "queued", reviewSource)
	commitAccepted(t, world.store, checkAdapterSubA, checkAdapterLab, reviewSource, 1)

	job := leaseOne(t, world.store, "check-adapter-private")
	outcome := CheckOutcome{
		Calls: []CheckCall{{ProviderRequestID: "req-private", Model: "test-model", InputTokens: 1, OutputTokens: 1, CostCents: 1}},
		Findings: []CheckFinding{
			{ConstraintID: "C1", ConstraintRevision: 1, SourceKind: SourceKindHardRule,
				Verdict: review.VerdictViolation, Evidence: []review.Evidence{{Line: 2, Text: "    stable_sort(a, a + n);"}},
				DeductionCents: 300, CallIndex: -1},
			{ConstraintID: "C2", ConstraintRevision: 1, SourceKind: SourceKindModel,
				Verdict: review.VerdictPass, DeductionCents: 400, CallIndex: 0},
		},
	}
	if err := world.store.CommitCheckResult(ctx, job.JobID, job.Attempt, outcome, time.Now().UTC()); err != nil {
		t.Fatalf("commit check result: %v", err)
	}

	// The student-readable submission projection is a positive allowlist: no
	// finding, evidence or deduction field can be serialized from it.
	view, err := world.store.GetSubmissionForRead(ctx, checkAdapterSubA)
	if err != nil {
		t.Fatalf("read submission: %v", err)
	}
	encoded, err := json.Marshal(view)
	if err != nil {
		t.Fatalf("marshal submission view: %v", err)
	}
	for _, forbidden := range []string{"finding", "evidence", "deduction", "checker", "provider"} {
		if strings.Contains(string(encoded), forbidden) {
			t.Fatalf("student projection exposed %q: %s", forbidden, encoded)
		}
	}

	// The assigned TA's private queue returns the revision-bound findings.
	queue, err := world.store.ListReviewQueue(ctx, ReviewQueueQuery{LabID: checkAdapterLab, ActorID: reviewTAA1, Limit: 50})
	if err != nil {
		t.Fatalf("assigned TA queue: %v", err)
	}
	if len(queue.Items) != 2 {
		t.Fatalf("queue = %d items, want two findings", len(queue.Items))
	}
	// The violation is always an obligation; with one pass pair ceil(10%)
	// samples it too, so both findings require review.
	if queue.ReviewPending != 2 {
		t.Fatalf("reviewPending = %d, want 2 (violation plus the sampled pass pair)", queue.ReviewPending)
	}
	for _, item := range queue.Items {
		if item.SubmissionID != checkAdapterSubA || item.ConstraintRevision != 1 {
			t.Fatalf("queue item = %+v", item)
		}
		if item.CheckerVerdict == review.VerdictPass && !item.Sampled {
			t.Fatalf("pass pair was not sampled: %+v", item)
		}
	}

	// Another class's TA receives the concealed not-found error.
	if _, err := world.store.ListReviewQueue(ctx, ReviewQueueQuery{LabID: checkAdapterLab, ActorID: reviewTAB, Limit: 50}); !errors.Is(err, ErrReviewNotFound) {
		t.Fatalf("other-class queue err = %v, want ErrReviewNotFound", err)
	}

	// The call provenance is durable but has no exported student or queue read.
	var calls int
	if err := world.pool.QueryRow(ctx, `SELECT count(*) FROM check_calls WHERE submission_id = $1`, checkAdapterSubA).Scan(&calls); err != nil {
		t.Fatalf("count calls: %v", err)
	}
	if calls != 1 {
		t.Fatalf("check calls = %d, want 1", calls)
	}
}

// The check budget adapter keeps reservations atomic; this asserts the worker
// uses the durable store as its budget boundary (PA3-CHECK-06).
func TestCheckBudgetUsesTheDurableLabCap(t *testing.T) {
	world := newReviewWorld(t)
	seedReviewSubmission(t, world.pool, checkAdapterSubA, checkAdapterLab, reviewStu, true, "judged", reviewSource)
	service := budget.NewService(world.store, budget.SystemClock{}, budget.PriceSchedule{InputCentsPer1K: 1, OutputCentsPer1K: 1})
	if _, err := service.ReserveForCall(context.Background(), checkAdapterLab, 1_000_000, 1_000_000); err == nil {
		t.Fatal("reservation above the lab cap was accepted")
	}
	reservation, err := service.ReserveForCall(context.Background(), checkAdapterLab, 1000, 1000)
	if err != nil {
		t.Fatalf("small reservation: %v", err)
	}
	if err := service.Settle(context.Background(), reservation, budget.Usage{Known: false}, "req-budget"); err != nil {
		t.Fatalf("settle unknown usage: %v", err)
	}
	committed, err := service.CommittedCents(context.Background(), checkAdapterLab)
	if err != nil {
		t.Fatalf("committed cents: %v", err)
	}
	if committed != reservation.ReservedCents {
		t.Fatalf("committed = %d, want the reserved maximum %d for unknown usage", committed, reservation.ReservedCents)
	}
}
