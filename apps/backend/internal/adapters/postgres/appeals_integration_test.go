package postgres

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func seedAppealableLab(t *testing.T, ctx context.Context, store *Store) (reviewFixture, time.Time) {
	t.Helper()
	fx := seedReviewLab(t, ctx, store)
	hash := submissionHash(t, ctx, store, fx.acSubmission)
	first := insertReviewFinding(t, ctx, store, fx, hash, newUUID(t), "ban-sort", "violation", nil, true)
	second := insertReviewFinding(t, ctx, store, fx, hash, newUUID(t), "prints", "violation", nil, true)
	setFindingDeduction(t, ctx, store, first, 700)
	setFindingDeduction(t, ctx, store, second, 600)
	publishedAt := labDeadline(t, ctx, store, fx.labID).Add(time.Hour)
	_, err := store.pool.Exec(ctx, `
		INSERT INTO decisions (finding_id, revision, verdict, reason, evidence_line, evidence_text, actor_user_id, created_at)
		VALUES ($1, 1, 'violation', 'Initial review', 1, 'internal initial evidence', $3, $4),
		       ($1, 2, 'violation', 'Confirmed first violation', 2, 'internal first evidence', $3, $4),
		       ($2, 1, 'violation', 'Confirmed second violation', 3, 'internal second evidence', $3, $4)`,
		first, second, fx.ta, publishedAt.Add(-time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	return fx, publishedAt
}

func publishAppealableLab(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, now time.Time) {
	t.Helper()
	_, err := (&PublicationRepo{Store: store}).Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: now, IdempotencyKey: "appeals-publish-01", Fingerprint: "appeals-publish",
	})
	if err != nil {
		t.Fatal(err)
	}
}

type AppealRouteFixture struct {
	Store                                                                     *Store
	URL                                                                       string
	LabID, TA, SecondTA, OtherTA, Student, OtherStudent, SubmissionID, Source string
	PublishedAt                                                               time.Time
}

func SeedAppealRoute(t *testing.T, ctx context.Context) AppealRouteFixture {
	t.Helper()
	store, url := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	fx, publishedAt := seedAppealableLab(t, ctx, store)
	return AppealRouteFixture{
		Store: store, URL: url, LabID: fx.labID, TA: fx.ta, SecondTA: fx.secondTA, OtherTA: fx.otherTA,
		Student: fx.student, OtherStudent: fx.otherStudent, SubmissionID: fx.acSubmission, Source: reviewSource, PublishedAt: publishedAt,
	}
}

func (fx AppealRouteFixture) AssertNoAppealWrites(t *testing.T) {
	t.Helper()
	for _, query := range []string{
		"SELECT count(*) FROM deduction_appeals",
		"SELECT count(*) FROM appeal_resolutions",
		"SELECT count(*) FROM replays WHERE operation = 'createAppeal'",
		"SELECT count(*) FROM publication_audit WHERE action LIKE 'appeal-%'",
		"SELECT count(*) FROM publication_events WHERE event_type = 'appeal.updated'",
	} {
		if n := countRows(t, t.Context(), fx.Store, query); n != 0 {
			t.Fatalf("refused appeal left %d rows for %s", n, query)
		}
	}
}

func TestPA5AppealsConcurrentChangesAndRollback(t *testing.T) {
	store, ctx := openSchema(t)
	fx, publishedAt := seedAppealableLab(t, ctx, store)
	publishAppealableLab(t, ctx, store, fx, publishedAt)
	repo := &PublicationRepo{Store: store}
	view, err := repo.GradeDetail(ctx, fx.labID, "", fx.student, false)
	if err != nil || len(view.Deductions) != 2 {
		t.Fatalf("load deductions: %+v: %v", view, err)
	}
	in := publication.CreateAppeal{
		DeductionID: view.Deductions[0].ID, ActorID: fx.student, Key: "concurrent-appeal-1",
		Explanation: "I wrote that helper myself.", Now: publishedAt,
	}
	type created struct {
		appeal publication.Appeal
		err    error
	}
	results := make(chan created, 2)
	start := make(chan struct{})
	for _, key := range []string{in.Key, "concurrent-appeal-2"} {
		go func() {
			<-start
			copy := in
			copy.Key = key
			appeal, err := repo.CreateAppeal(ctx, copy)
			results <- created{appeal: appeal, err: err}
		}()
	}
	close(start)
	var first publication.Appeal
	successes, duplicates := 0, 0
	for range 2 {
		result := <-results
		if result.err == nil {
			successes++
			first = result.appeal
		} else if errors.Is(result.err, publication.ErrAppealAlreadyExists) {
			duplicates++
		} else {
			t.Fatalf("unexpected create: %+v", result)
		}
	}
	if successes != 1 || duplicates != 1 {
		t.Fatalf("created=%d duplicates=%d", successes, duplicates)
	}
	in.DeductionID, in.Key = view.Deductions[1].ID, "concurrent-appeal-3"
	second, err := repo.CreateAppeal(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	adjusted, err := repo.AdjustGrade(ctx, publication.AdjustGrade{
		LabID: fx.labID, StudentID: fx.student, ActorID: fx.ta, ExpectedGradeVersion: 1,
		TargetHundredths: 200, Reason: "Previous approved adjustment", Now: publishedAt.Add(time.Hour),
	})
	if err != nil || adjusted.GradeHundredths != 200 {
		t.Fatalf("adjustment: %+v: %v", adjusted, err)
	}
	resolve := func(appeal publication.Appeal, actor string) error {
		_, err := repo.ResolveAppeal(ctx, publication.ResolveAppeal{
			DeductionID: appeal.DeductionID, AppealID: appeal.ID, ActorID: actor,
			ExpectedRevision: 1, Outcome: publication.AppealAccepted,
			Reason: "The student demonstrates the condition was met.", Now: publishedAt.Add(2 * time.Hour),
		})
		return err
	}
	if _, err := store.pool.Exec(ctx, `
		ALTER TABLE publication_events ADD CONSTRAINT fixture_event_failure CHECK (appeal_id IS NULL) NOT VALID`); err != nil {
		t.Fatal(err)
	}
	if err := resolve(first, fx.ta); err == nil || !strings.Contains(err.Error(), "fixture_event_failure") {
		t.Fatalf("expected late write failure, got %v", err)
	}
	if _, err := store.pool.Exec(ctx, "ALTER TABLE publication_events DROP CONSTRAINT fixture_event_failure"); err != nil {
		t.Fatal(err)
	}
	view, err = repo.GradeDetail(ctx, fx.labID, fx.student, fx.ta, true)
	if err != nil || len(view.Versions) != 2 || view.GradeHundredths != 200 ||
		view.Deductions[0].Removed || view.Deductions[0].Appeal.Status != publication.AppealPending {
		t.Fatalf("failed transaction leaked changes: %+v: %v", view, err)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM publication_audit WHERE action = 'appeal-accepted'"); got != 0 {
		t.Fatalf("failed transaction leaked %d audit rows", got)
	}
	start = make(chan struct{})
	resolved := make(chan error, 2)
	go func() { <-start; resolved <- resolve(first, fx.ta) }()
	go func() { <-start; resolved <- resolve(second, fx.secondTA) }()
	close(start)
	for range 2 {
		if err := <-resolved; err != nil {
			t.Fatal(err)
		}
	}
	view, err = repo.GradeDetail(ctx, fx.labID, fx.student, fx.ta, true)
	if err != nil || len(view.Versions) != 4 || view.GradeHundredths != 1000 || view.FormulaHundredths != 1000 ||
		!view.Deductions[0].Removed || !view.Deductions[1].Removed || view.ManualAdjustment.AmountHundredths != 200 ||
		view.Versions[0].GradeHundredths != 0 || view.Versions[1].GradeHundredths != 200 ||
		view.Versions[2].GradeHundredths != view.Versions[2].FormulaHundredths+200 {
		t.Fatalf("concurrent acceptances: %+v: %v", view, err)
	}
	old, err := repo.Grade(ctx, fx.labID, fx.student)
	if err != nil || old.GradeHundredths != 1000 || len(old.Deductions) != 0 {
		t.Fatalf("legacy effective grade: %+v: %v", old, err)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM published_deductions WHERE lab_id = $1", fx.labID); got != 2 {
		t.Fatalf("immutable deductions = %d", got)
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM publication_events WHERE event_type = 'grade.updated'"); got != 3 {
		t.Fatalf("grade events = %d", got)
	}
}

func TestPA5AppealsBackfillRequiresMatchingOriginalDecision(t *testing.T) {
	store, ctx := openSchema(t)
	fx, publishedAt := seedAppealableLab(t, ctx, store)
	publishAppealableLab(t, ctx, store, fx, publishedAt)

	// Simulate the absence of evidence snapshots in a PA4 database. Only one
	// of these legacy decisions still has verified line provenance.
	if _, err := store.pool.Exec(ctx, "DELETE FROM published_deduction_evidence"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.pool.Exec(ctx, `
		UPDATE decisions SET evidence_line = NULL WHERE finding_id IN (
		    SELECT id FROM findings WHERE submission_id = $1 AND constraint_id = 'prints'
		)`, fx.acSubmission); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := store.Initialize(ctx); err != nil {
			t.Fatal(err)
		}
	}
	view, err := (&PublicationRepo{Store: store}).GradeDetail(ctx, fx.labID, "", fx.student, false)
	if err != nil || !reflect.DeepEqual(view.Deductions[0].EvidenceLines, []int{2}) ||
		len(view.Deductions[1].EvidenceLines) != 0 || view.PublishedAt.Compare(publishedAt) != 0 || view.GradeVersion != 1 {
		t.Fatalf("legacy grade backfill: %+v: %v", view, err)
	}
}
