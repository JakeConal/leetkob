package postgres

import (
	"errors"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestPublishRechecksAssignmentBeforeCommitAndReplay(t *testing.T) {
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	repo := &PublicationRepo{Store: store}
	in := publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: labDeadline(t, ctx, store, fx.labID).Add(time.Hour),
		IdempotencyKey: "membership-test-001", Fingerprint: "publish",
	}
	for _, tc := range []struct {
		actor string
		want  error
	}{
		{fx.student, publication.ErrTARole},
		{fx.otherTA, publication.ErrNotFound},
		{fx.removedTA, publication.ErrNotFound},
	} {
		denied := in
		denied.ActorID = tc.actor
		if _, err := repo.Publish(ctx, denied); !errors.Is(err, tc.want) {
			t.Fatalf("unauthorized publish: got %v, want %v", err, tc.want)
		}
	}
	if got := countRows(t, ctx, store, "SELECT count(*) FROM lab_publications WHERE lab_id=$1", fx.labID); got != 0 {
		t.Fatal("unauthorized publication")
	}
	if _, err := repo.Publish(ctx, in); err != nil {
		t.Fatal(err)
	}
	if err := store.RemoveMembership(ctx, fx.ta, fx.classID, in.Now); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Publish(ctx, in); !errors.Is(err, publication.ErrNotFound) {
		t.Fatalf("replay by removed TA: %v", err)
	}
}

// SeedReviewGate saves fixture findings through the worker's normal transaction,
// including server-side seed generation and selection of required reviews.
func SeedReviewGate(t *testing.T) PendingPublicationRouteFixture {
	t.Helper()
	store, ctx := openSchema(t)
	fx := seedReviewLab(t, ctx, store)
	if _, err := store.pool.Exec(ctx, `
		INSERT INTO lab_constraints (lab_id, revision, constraint_id, position, body, deduction_hundredths)
		SELECT $1, 1, 'pass-' || n, n + 2, 'Rule ' || n, 100 FROM generate_series(1, 11) n`, fx.labID); err != nil {
		t.Fatal(err)
	}
	repo := &FindingRepo{Store: store}
	sub, err := repo.Load(ctx, fx.acSubmission)
	if err != nil {
		t.Fatal(err)
	}
	findings := make([]checking.Finding, 0, len(sub.Constraints))
	for _, rule := range sub.Constraints {
		f := checking.Finding{
			ConstraintID: rule.ID, SourceKind: checking.SourceSemantic,
			Verdict: checking.VerdictPass, DeductionHundredths: rule.DeductionHundredths,
		}
		switch rule.ID {
		case "ban-sort":
			f.SourceKind = checking.SourceHardRule
			f.Verdict = checking.VerdictViolation
			f.Evidence = []checking.Evidence{{Line: 2, Text: "  std::sort(a, a + n);"}}
		case "prints":
			f.Verdict = checking.VerdictUnsure
			f.UnsureCause = "provider-timeout"
		}
		findings = append(findings, f)
	}
	if err := repo.Save(ctx, sub, findings); err != nil {
		t.Fatal(err)
	}
	return PendingPublicationRouteFixture{
		Store: store, LabID: fx.labID, TA: fx.ta, OtherTA: fx.otherTA, Student: fx.student,
		AfterDeadline: labDeadline(t, ctx, store, fx.labID).Add(time.Hour), ctx: ctx,
	}
}
