package postgres

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/publication"
	"github.com/JakeConal/leetkob/backend/internal/review"
)

// TestPublishedLabRejectsFurtherDecisions proves publication is an immutable
// boundary for review writes. The same key that succeeded before publication
// must not replay after it, because the contract makes every decision after
// publication return lab-already-published before expectedRevision.
func TestPublishedLabRejectsFurtherDecisions(t *testing.T) {
	store, ctx := openSchema(t)
	fx := seedReviewLab(t, ctx, store)
	sourceHash := submissionHash(t, ctx, store, fx.acSubmission)
	violation := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "ban-sort", "violation", nil, true)
	pass := insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "prints", "pass", nil, false)
	setFindingDeduction(t, ctx, store, violation, 300)
	when := time.Date(2026, 11, 24, 1, 2, 3, 0, time.UTC)
	repo := &ReviewRepo{Store: store}
	beforePublishKey := "decide-before-publish-1"
	beforePublishFingerprint := "fingerprint-before-publish-1"
	decided, err := repo.Decide(ctx, review.DecisionRequest{
		LabID: fx.labID, FindingID: pass, ActorID: fx.ta, ExpectedRevision: 1,
		Verdict: "pass", Reason: "The sampled pass is acceptable.",
		IdempotencyKey: beforePublishKey, Fingerprint: beforePublishFingerprint, Now: when,
	})
	if err != nil || decided.Stale != nil || decided.Finding.Revision != 2 {
		t.Fatalf("pre-publication decision = %+v err=%v", decided, err)
	}
	insertDecision(t, ctx, store, fx, violation, "violation")
	after := labDeadline(t, ctx, store, fx.labID).Add(time.Hour)
	if _, err := (&PublicationRepo{Store: store}).Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after,
		IdempotencyKey: "publish-immutable-0001", Fingerprint: "fingerprint-publish-immutable",
	}); err != nil {
		t.Fatalf("publish: %v", err)
	}

	decisionsBefore := countRows(t, ctx, store, `SELECT count(*) FROM decisions d JOIN findings f ON f.id = d.finding_id WHERE f.lab_id = $1::uuid`, fx.labID)
	replaysBefore := countRows(t, ctx, store, `SELECT count(*) FROM replays WHERE operation = 'decide-finding'`)
	passRevision := findingRevision(t, ctx, store, pass)
	violationRevision := findingRevision(t, ctx, store, violation)

	attempts := []struct {
		name             string
		findingID        string
		expectedRevision int
		key              string
		fingerprint      string
	}{
		{
			name: "new key after publication", findingID: violation, expectedRevision: 1,
			key: "decide-after-publish-1", fingerprint: "fingerprint-after-publish-1",
		},
		{
			name: "pre-publication key replay", findingID: pass, expectedRevision: 1,
			key: beforePublishKey, fingerprint: beforePublishFingerprint,
		},
	}
	for _, tc := range attempts {
		t.Run(tc.name, func(t *testing.T) {
			result, err := repo.Decide(ctx, review.DecisionRequest{
				LabID: fx.labID, FindingID: tc.findingID, ActorID: fx.ta, ExpectedRevision: tc.expectedRevision,
				Verdict: "pass", Reason: "A decision after publication must be refused.",
				IdempotencyKey: tc.key, Fingerprint: tc.fingerprint, Now: after,
			})
			if !errors.Is(err, review.ErrPublished) {
				t.Fatalf("decision err = %v, want review.ErrPublished", err)
			}
			if result.Finding.ID != "" || result.Stale != nil || result.Mismatch || result.Replay {
				t.Fatalf("refused decision returned a result: %+v", result)
			}
		})
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM decisions d JOIN findings f ON f.id = d.finding_id WHERE f.lab_id = $1::uuid`, fx.labID); got != decisionsBefore {
		t.Fatalf("decisions after published attempts = %d, want %d", got, decisionsBefore)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM replays WHERE operation = 'decide-finding'`); got != replaysBefore {
		t.Fatalf("decision replays after published attempts = %d, want %d", got, replaysBefore)
	}
	if got := findingRevision(t, ctx, store, pass); got != passRevision {
		t.Fatalf("pass revision changed to %d, want %d", got, passRevision)
	}
	if got := findingRevision(t, ctx, store, violation); got != violationRevision {
		t.Fatalf("violation revision changed to %d, want %d", got, violationRevision)
	}
}

// TestPublishedLabFreezesFindingsAndSampleMembership proves checker writes and
// sample reconciliation cannot change a committed snapshot. Publication itself
// still calls the unexported finalizeSample before inserting lab_publications.
func TestPublishedLabFreezesFindingsAndSampleMembership(t *testing.T) {
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	after := labDeadline(t, ctx, store, fx.labID).Add(time.Hour)
	if _, err := (&PublicationRepo{Store: store}).Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after,
		IdempotencyKey: "publish-freeze-0001", Fingerprint: "fingerprint-publish-freeze",
	}); err != nil {
		t.Fatalf("publish: %v", err)
	}
	repo := &FindingRepo{Store: store}
	before := findingState(t, ctx, store, fx.labID)

	if err := repo.FinalizeSample(ctx, fx.labID); !errors.Is(err, checking.ErrPublished) {
		t.Fatalf("finalize after publication err = %v, want checking.ErrPublished", err)
	}
	if got := findingState(t, ctx, store, fx.labID); !reflect.DeepEqual(got, before) {
		t.Fatalf("finalize changed published findings: %+v -> %+v", before, got)
	}

	sub, err := repo.Load(ctx, fx.acSubmission)
	if err != nil {
		t.Fatalf("load counted submission: %v", err)
	}
	err = repo.Save(ctx, sub, []checking.Finding{{
		ConstraintID: "new-after-publish", SourceKind: checking.SourceSemantic,
		Verdict: checking.VerdictPass, DeductionHundredths: 100, Revision: 1,
	}})
	if !errors.Is(err, checking.ErrPublished) {
		t.Fatalf("save after publication err = %v, want checking.ErrPublished", err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM findings WHERE lab_id = $1::uuid AND constraint_id = 'new-after-publish'`, fx.labID); got != 0 {
		t.Fatalf("published lab gained %d post-publication findings", got)
	}
	if got := findingState(t, ctx, store, fx.labID); !reflect.DeepEqual(got, before) {
		t.Fatalf("save changed published findings: %+v -> %+v", before, got)
	}
}

type storedFinding struct {
	ID       string
	Revision int
	Required bool
}

func findingState(t *testing.T, ctx context.Context, store *Store, labID string) []storedFinding {
	t.Helper()
	rows, err := store.pool.Query(ctx, `
		SELECT id::text, revision, required_review
		FROM findings
		WHERE lab_id = $1::uuid
		ORDER BY id`, labID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var state []storedFinding
	for rows.Next() {
		var item storedFinding
		if err := rows.Scan(&item.ID, &item.Revision, &item.Required); err != nil {
			t.Fatal(err)
		}
		state = append(state, item)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return state
}

func findingRevision(t *testing.T, ctx context.Context, store *Store, findingID string) int {
	t.Helper()
	var revision int
	if err := store.pool.QueryRow(ctx, `SELECT revision FROM findings WHERE id = $1::uuid`, findingID).Scan(&revision); err != nil {
		t.Fatal(err)
	}
	return revision
}
