package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestPublishBlocksReviewAndCommitsSnapshot(t *testing.T) {
	store, ctx := openSchema(t)
	fx := seedReviewLab(t, ctx, store)
	repo := &PublicationRepo{Store: store}
	deadline := labDeadline(t, ctx, store, fx.labID)

	if _, err := repo.Publish(ctx, publication.PublishInput{LabID: fx.labID, ActorID: fx.ta, Now: deadline.Add(-time.Hour)}); !errors.Is(err, publication.ErrStillOpen) {
		t.Fatalf("still-open err = %v, want ErrStillOpen", err)
	}
	after := deadline.Add(time.Hour)
	if _, err := repo.Publish(ctx, publication.PublishInput{LabID: fx.labID, ActorID: fx.ta, Now: after}); !errors.Is(err, publication.ErrProcessingIncomplete) {
		t.Fatalf("missing-findings err = %v, want ErrProcessingIncomplete", err)
	}
	page, err := (&ReviewRepo{Store: store}).List(ctx, fx.labID, 50, "")
	if err != nil {
		t.Fatalf("empty queue: %v", err)
	}
	if len(page.Items) != 0 || !page.ProcessingPending {
		t.Fatalf("empty queue = %+v, want zero items but processing pending", page)
	}

	sourceHash := submissionHash(t, ctx, store, fx.acSubmission)
	violation := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "ban-sort", "violation", nil, true)
	pass := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "prints", "pass", nil, false)
	setFindingDeduction(t, ctx, store, violation, 300)
	if _, err := repo.Publish(ctx, publication.PublishInput{LabID: fx.labID, ActorID: fx.ta, Now: after}); !errors.Is(err, publication.ErrReviewsPending) {
		t.Fatalf("pending-review err = %v, want ErrReviewsPending", err)
	}
	insertDecision(t, ctx, store, fx, violation, "violation")
	// A single pass is sampled (ceil(10%% of 1)) and still needs a decision.
	if _, err := repo.Publish(ctx, publication.PublishInput{LabID: fx.labID, ActorID: fx.ta, Now: after}); !errors.Is(err, publication.ErrReviewsPending) {
		t.Fatalf("pending sampled-pass err = %v, want ErrReviewsPending", err)
	}
	insertDecision(t, ctx, store, fx, pass, "pass")

	result, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: "publish-success-0001", Fingerprint: "fixture-fingerprint",
	})
	if err != nil {
		t.Fatalf("publish: %v", err)
	}
	grades := map[string]int{}
	for _, snapshot := range result.Snapshots {
		grades[snapshot.UserID] = snapshot.GradeHundredths
	}
	if grades[fx.student] != 700 {
		t.Fatalf("student grade = %d, want 700", grades[fx.student])
	}
	zeroGrades := 0
	for userID, grade := range grades {
		if userID != fx.student {
			zeroGrades++
			if grade != 0 {
				t.Fatalf("non-AC grade for %s = %d, want 0", userID, grade)
			}
		}
	}
	if zeroGrades != 1 {
		t.Fatalf("roster grades = %v, want the AC student plus one zero-grade WA student", grades)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM lab_publications WHERE lab_id = $1::uuid", fx.labID); got != 1 {
		t.Fatalf("publications = %d, want 1", got)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM published_deductions WHERE lab_id = $1::uuid", fx.labID); got != 1 {
		t.Fatalf("deductions = %d, want 1", got)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM publication_audit WHERE lab_id = $1::uuid AND action = 'publish'", fx.labID); got != 1 {
		t.Fatalf("audit rows = %d, want 1", got)
	}
	if _, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: "publish-success-0002", Fingerprint: "fixture-fingerprint-2",
	}); !errors.Is(err, publication.ErrAlreadyPublished) {
		t.Fatalf("second publish err = %v, want ErrAlreadyPublished", err)
	}
}

func TestPublishBlocksUnfinishedFailedAndStaleWork(t *testing.T) {
	for _, tc := range []struct {
		name  string
		setup func(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, sourceHash string)
	}{
		{name: "pending check job", setup: func(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, sourceHash string) {
			insertWorkJob(t, ctx, store, fx, sourceHash, "pending")
		}},
		{name: "leased check job", setup: func(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, sourceHash string) {
			insertWorkJob(t, ctx, store, fx, sourceHash, "leased")
		}},
		{name: "failed check job", setup: func(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, sourceHash string) {
			insertWorkJob(t, ctx, store, fx, sourceHash, "failed")
		}},
		{name: "stale counted generation", setup: func(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, _ string) {
			if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
				return tx.Exec(ctx, "UPDATE counted_selections SET generation = generation + 1 WHERE lab_id = $1::uuid", fx.labID)
			}); err != nil {
				t.Fatal(err)
			}
		}},
		{name: "partial current findings", setup: func(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, _ string) {
			if _, err := store.pool.Exec(ctx, `UPDATE findings SET generation = generation + 1
				WHERE submission_id = $1 AND constraint_id = 'prints'`, fx.acSubmission); err != nil {
				t.Fatal(err)
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store, ctx := openSchema(t)
			fx := seedReviewLab(t, ctx, store)
			sourceHash := submissionHash(t, ctx, store, fx.acSubmission)
			violation := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "ban-sort", "violation", nil, true)
			pass := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "prints", "pass", nil, false)
			setFindingDeduction(t, ctx, store, violation, 300)
			insertDecision(t, ctx, store, fx, violation, "violation")
			insertDecision(t, ctx, store, fx, pass, "pass")
			// A superseded queued submission must not mask the counted-work
			// readiness signal this test is trying to verify.
			if _, err := store.pool.Exec(ctx, `UPDATE submissions SET state = 'judged', judge_verdict = 'WA'
				WHERE lab_id = $1 AND state = 'queued'`, fx.labID); err != nil {
				t.Fatal(err)
			}
			tc.setup(t, ctx, store, fx, sourceHash)
			page, err := (&ReviewRepo{Store: store}).List(ctx, fx.labID, 50, "")
			if err != nil {
				t.Fatal(err)
			}
			if !page.ProcessingPending || page.ReviewPending != 0 {
				t.Errorf("queue processing=%v pending reviews=%d, want true and zero", page.ProcessingPending, page.ReviewPending)
			}
			_, err = (&PublicationRepo{Store: store}).Publish(ctx, publication.PublishInput{
				LabID: fx.labID, ActorID: fx.ta, Now: labDeadline(t, ctx, store, fx.labID).Add(time.Hour),
			})
			if !errors.Is(err, publication.ErrProcessingIncomplete) {
				t.Fatalf("publish err = %v, want ErrProcessingIncomplete", err)
			}
			if got := countRows(t, ctx, store, "SELECT count(*) FROM lab_publications WHERE lab_id = $1::uuid", fx.labID); got != 0 {
				t.Fatalf("blocked publish wrote %d publications", got)
			}
		})
	}
}

func TestReviewQueueIgnoresUncountedQueuedWorkForPublication(t *testing.T) {
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	page, err := (&ReviewRepo{Store: store}).List(ctx, fx.labID, 50, "")
	if err != nil {
		t.Fatal(err)
	}
	if page.ProcessingPending || page.ReviewPending != 0 {
		t.Fatalf("queue processing=%v pending reviews=%d, want false and zero", page.ProcessingPending, page.ReviewPending)
	}
}

func labDeadline(t *testing.T, ctx context.Context, store *Store, labID string) time.Time {
	t.Helper()
	var deadline time.Time
	if err := store.pool.QueryRow(ctx, "SELECT deadline FROM labs WHERE id = $1::uuid", labID).Scan(&deadline); err != nil {
		t.Fatal(err)
	}
	return deadline
}

func submissionHash(t *testing.T, ctx context.Context, store *Store, submissionID string) string {
	t.Helper()
	var hash string
	if err := store.pool.QueryRow(ctx, "SELECT source_sha256 FROM submissions WHERE id = $1::uuid", submissionID).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	return hash
}

func setFindingDeduction(t *testing.T, ctx context.Context, store *Store, findingID string, amount int) {
	t.Helper()
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, "UPDATE findings SET deduction_hundredths = $2 WHERE id = $1::uuid", findingID, amount)
	}); err != nil {
		t.Fatalf("set deduction: %v", err)
	}
}

func insertDecision(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, findingID, verdict string) {
	t.Helper()
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO decisions (finding_id, revision, verdict, reason, actor_user_id)
			VALUES ($1::uuid, 1, $2, 'fixture decision', $3::uuid)`, findingID, verdict, fx.ta)
	}); err != nil {
		t.Fatalf("insert decision: %v", err)
	}
}

func insertWorkJob(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, sourceHash, state string) {
	t.Helper()
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO jobs (id, submission_id, lab_id, kind, attempt, generation, test_revision, constraint_revision, source_sha256, state)
			VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'check', 0, 1, 1, 1, $3, $4)`,
			fx.acSubmission, fx.labID, sourceHash, state)
	}); err != nil {
		t.Fatalf("insert job: %v", err)
	}
}
