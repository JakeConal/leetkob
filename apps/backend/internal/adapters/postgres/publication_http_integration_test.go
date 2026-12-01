package postgres

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

// PendingPublicationRouteFixture shares disposable rows with the HTTP test
// in postgres_test, avoiding a dependency on the HTTP package here.
type PendingPublicationRouteFixture struct {
	Store                       *Store
	LabID, TA, OtherTA, Student string
	AfterDeadline               time.Time
	ctx                         context.Context
}

func SeedPendingPublicationRoute(t *testing.T) PendingPublicationRouteFixture {
	t.Helper()
	store, ctx := openSchema(t)
	fx := seedReviewLab(t, ctx, store)
	sourceHash := submissionHash(t, ctx, store, fx.acSubmission)
	insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "ban-sort", "violation", nil, true)
	insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "prints", "pass", nil, false)
	return PendingPublicationRouteFixture{
		Store: store, LabID: fx.labID, TA: fx.ta, OtherTA: fx.otherTA, Student: fx.student,
		AfterDeadline: labDeadline(t, ctx, store, fx.labID).Add(time.Hour), ctx: ctx,
	}
}

func (f PendingPublicationRouteFixture) AssertUnpublished(t *testing.T) {
	t.Helper()
	for _, table := range []string{"lab_publications", "published_grades", "published_deductions"} {
		if got := countRows(t, f.ctx, f.Store, "SELECT count(*) FROM "+table+" WHERE lab_id = $1", f.LabID); got != 0 {
			t.Errorf("denied Publish created %d rows in %s", got, table)
		}
	}
}

type PublishedResultRouteFixture struct {
	Store                                          *Store
	LabID, TA, Owner, OtherStudent, OutsideStudent string
	AfterDeadline                                  time.Time
}

// SeedPublishedResultRoute prepares a ready lab with one confirmed deduction.
// The HTTP test publishes it after verifying that grades are still concealed.
func SeedPublishedResultRoute(t *testing.T) PublishedResultRouteFixture {
	t.Helper()
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	return PublishedResultRouteFixture{
		Store: store, LabID: fx.labID, TA: fx.ta, Owner: fx.student,
		OtherStudent: fx.otherStudent, OutsideStudent: fx.outsideStudent,
		AfterDeadline: labDeadline(t, ctx, store, fx.labID).Add(time.Hour),
	}
}

func preparePublishableLab(t *testing.T, ctx context.Context, store *Store) reviewFixture {
	t.Helper()
	fx := seedReviewLab(t, ctx, store)
	sourceHash := submissionHash(t, ctx, store, fx.acSubmission)
	violation := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "ban-sort", "violation", nil, true)
	pass := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "prints", "pass", nil, false)
	setFindingDeduction(t, ctx, store, violation, 300)
	insertDecision(t, ctx, store, fx, violation, "violation")
	insertDecision(t, ctx, store, fx, pass, "pass")
	return fx
}

func TestPublishReplaysExactlyAndServesOnlyTheOwnerGrade(t *testing.T) {
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	repo := &PublicationRepo{Store: store}
	if _, err := repo.Grade(ctx, fx.labID, fx.student); !errors.Is(err, publication.ErrGradeNotFound) {
		t.Fatalf("pre-publication grade err = %v, want ErrGradeNotFound", err)
	}
	after := labDeadline(t, ctx, store, fx.labID).Add(time.Hour)
	key, fingerprint := "publish-replay-0001", "fingerprint-one"
	first, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: key, Fingerprint: fingerprint,
	})
	if err != nil {
		t.Fatalf("first publish: %v", err)
	}
	second, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after.Add(time.Hour), IdempotencyKey: key, Fingerprint: fingerprint,
	})
	if err != nil || !second.Replay || second.PublishedAt != first.PublishedAt {
		t.Fatalf("exact replay = %+v err=%v, want replay at %s", second, err, first.PublishedAt)
	}
	if _, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: key, Fingerprint: "different",
	}); !errors.Is(err, publication.ErrIdempotencyMismatch) {
		t.Fatalf("mismatched replay err = %v, want ErrIdempotencyMismatch", err)
	}
	if _, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: "publish-replay-0002", Fingerprint: fingerprint,
	}); !errors.Is(err, publication.ErrAlreadyPublished) {
		t.Fatalf("new key err = %v, want ErrAlreadyPublished", err)
	}
	grade, err := repo.Grade(ctx, fx.labID, fx.student)
	if err != nil {
		t.Fatalf("owner grade: %v", err)
	}
	if grade.GradeHundredths != 700 || grade.FormulaHundredths != 700 || len(grade.Deductions) != 1 ||
		grade.Deductions[0].ConstraintID != "ban-sort" || grade.Deductions[0].AmountHundredths != 300 {
		t.Fatalf("owner grade = %+v", grade)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM publication_audit WHERE lab_id = $1::uuid", fx.labID); got != 1 {
		t.Fatalf("audit rows after replay = %d, want 1", got)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM published_grades WHERE lab_id = $1::uuid", fx.labID); got != 2 {
		t.Fatalf("grade rows = %d, want the AC student and WA student", got)
	}
	var other string
	if err := store.pool.QueryRow(ctx, `
		SELECT user_id::text FROM publication_roster WHERE lab_id = $1::uuid AND user_id <> $2::uuid LIMIT 1`,
		fx.labID, fx.student).Scan(&other); err != nil {
		t.Fatal(err)
	}
	otherGrade, err := repo.Grade(ctx, fx.labID, other)
	if err != nil || otherGrade.GradeHundredths != 0 || len(otherGrade.Deductions) != 0 {
		t.Fatalf("other published grade = %+v err=%v, want zero for WA", otherGrade, err)
	}
}

func TestConcurrentPublishKeysCreateOneSnapshot(t *testing.T) {
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	after := labDeadline(t, ctx, store, fx.labID).Add(time.Hour)
	type outcome struct {
		err    error
		replay bool
	}
	results := make(chan outcome, 2)
	start := make(chan struct{})
	for i := 0; i < 2; i++ {
		key := fmt.Sprintf("race-key-%d", i)
		go func() {
			<-start
			_, err := (&PublicationRepo{Store: store}).Publish(ctx, publication.PublishInput{
				LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: key, Fingerprint: key,
			})
			results <- outcome{err: err}
		}()
	}
	close(start)
	var successes, conflicts int
	for i := 0; i < 2; i++ {
		got := <-results
		switch {
		case got.err == nil:
			successes++
		case errors.Is(got.err, publication.ErrAlreadyPublished):
			conflicts++
		default:
			t.Fatalf("race publish err = %v", got.err)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatalf("race successes=%d conflicts=%d, want one and one", successes, conflicts)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM lab_publications WHERE lab_id = $1::uuid", fx.labID); got != 1 {
		t.Fatalf("publications after race = %d, want 1", got)
	}
}
