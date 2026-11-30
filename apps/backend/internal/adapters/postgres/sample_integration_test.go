package postgres

import (
	"context"
	"fmt"
	"testing"
)

func TestLabWideSeedSampleFinalizesAndReconciles(t *testing.T) {
	store, ctx := openSchema(t)
	fx := seedReviewLab(t, ctx, store)
	seed := []byte("pa4-postgres-fixed-seed")
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, "UPDATE labs SET sampling_seed = $2 WHERE id = $1::uuid", fx.labID, seed)
	}); err != nil {
		t.Fatalf("set seed: %v", err)
	}
	var sourceHash string
	if err := store.pool.QueryRow(ctx, "SELECT source_sha256 FROM submissions WHERE id = $1::uuid", fx.acSubmission).Scan(&sourceHash); err != nil {
		t.Fatalf("source hash: %v", err)
	}
	for i := 0; i < 11; i++ {
		insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), fmt.Sprintf("pass-%02d", i), "pass", nil, false)
	}
	insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "violation-1", "violation", nil, true)
	cause := "provider-timeout"
	insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "unsure-1", "unsure", &cause, true)

	repo := &FindingRepo{Store: store}
	if err := repo.FinalizeSample(ctx, fx.labID); err != nil {
		t.Fatalf("finalize: %v", err)
	}
	first := requiredPassIDs(t, ctx, store, fx.labID)
	if len(first) != 2 {
		t.Fatalf("required passes = %v, want ceil(10%%) of 11 = 2", first)
	}
	if err := repo.FinalizeSample(ctx, fx.labID); err != nil {
		t.Fatalf("refinalize: %v", err)
	}
	if again := requiredPassIDs(t, ctx, store, fx.labID); !sameStrings(first, again) {
		t.Fatalf("unchanged population redrew %v -> %v", first, again)
	}
	var seedLength int
	if err := store.pool.QueryRow(ctx, "SELECT octet_length(sampling_seed) FROM labs WHERE id = $1::uuid", fx.labID).Scan(&seedLength); err != nil || seedLength != len(seed) {
		t.Fatalf("persisted seed length = %d err=%v, want %d", seedLength, err, len(seed))
	}

	insertReviewFinding(t, ctx, store, fx, sourceHash, newUUID(t), "pass-11", "pass", nil, false)
	if err := repo.FinalizeSample(ctx, fx.labID); err != nil {
		t.Fatalf("finalize changed population: %v", err)
	}
	changed := requiredPassIDs(t, ctx, store, fx.labID)
	if len(changed) != 2 {
		t.Fatalf("required passes after 12 passes = %v, want 2", changed)
	}
	page, err := (&ReviewRepo{Store: store}).List(ctx, fx.labID, 50, "")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(page.Items) != 14 || page.ReviewPending != 4 {
		t.Fatalf("queue = %d items, %d pending; want 14 and 4 (2 sampled passes + violation + unsure)", len(page.Items), page.ReviewPending)
	}
	var nonPassMissing int
	if err := store.pool.QueryRow(ctx, `
		SELECT count(*) FROM findings WHERE lab_id = $1::uuid AND verdict <> 'pass' AND NOT required_review`, fx.labID).Scan(&nonPassMissing); err != nil || nonPassMissing != 0 {
		t.Fatalf("non-pass obligations missing = %d err=%v", nonPassMissing, err)
	}

	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, "UPDATE labs SET sampling_seed = NULL WHERE id = $1::uuid", fx.labID)
	}); err != nil {
		t.Fatalf("clear seed: %v", err)
	}
	if err := repo.FinalizeSample(ctx, fx.labID); err != nil {
		t.Fatalf("finalize without seed: %v", err)
	}
	if err := store.pool.QueryRow(ctx, "SELECT octet_length(sampling_seed) FROM labs WHERE id = $1::uuid", fx.labID).Scan(&seedLength); err != nil || seedLength != 32 {
		t.Fatalf("generated seed length = %d err=%v, want 32", seedLength, err)
	}
	generated := requiredPassIDs(t, ctx, store, fx.labID)
	if err := repo.FinalizeSample(ctx, fx.labID); err != nil {
		t.Fatalf("refinalize generated seed: %v", err)
	}
	if again := requiredPassIDs(t, ctx, store, fx.labID); !sameStrings(generated, again) {
		t.Fatalf("generated seed redrew %v -> %v", generated, again)
	}
}

func insertReviewFinding(t *testing.T, ctx context.Context, store *Store, fx reviewFixture, sourceHash, id, constraint, verdict string, cause *string, required bool) string {
	t.Helper()
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO findings (
				id, submission_id, lab_id, constraint_id, generation, test_revision, constraint_revision,
				source_sha256, source_kind, verdict, unsure_cause, deduction_hundredths, required_review, revision)
			VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 1, 1, 1, $5, 'semantic', $6, $7, 100, $8, 1)`,
			id, fx.acSubmission, fx.labID, constraint, sourceHash, verdict, cause, required)
	}); err != nil {
		t.Fatalf("insert finding %s: %v", constraint, err)
	}
	return id
}

func requiredPassIDs(t *testing.T, ctx context.Context, store *Store, labID string) []string {
	t.Helper()
	rows, err := store.pool.Query(ctx, `
		SELECT constraint_id FROM findings
		WHERE lab_id = $1::uuid AND verdict = 'pass' AND required_review
		ORDER BY constraint_id`, labID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return ids
}

func sameStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
