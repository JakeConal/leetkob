package postgres

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestPublicationSnapshotSchemaIsAtomicAndUnique(t *testing.T) {
	store, ctx := openSchema(t)
	fx := seedReviewLab(t, ctx, store)

	write := func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `
			INSERT INTO lab_publications (lab_id, grading_generation, published_at, published_by)
			VALUES ($1::uuid, 1, $2, $3::uuid)`, fx.labID, time.Now().UTC(), fx.ta); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO publication_roster (lab_id, user_id, submission_id, judge_verdict, eligible)
			VALUES ($1::uuid, $2::uuid, $3::uuid, 'AC', true)`, fx.labID, fx.student, fx.acSubmission); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO published_grades (lab_id, user_id, version, formula_hundredths, grade_hundredths)
			VALUES ($1::uuid, $2::uuid, 1, 700, 700)`, fx.labID, fx.student); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO published_deductions (lab_id, user_id, constraint_id, amount_hundredths, reason)
			VALUES ($1::uuid, $2::uuid, 'ban-sort', 300, 'confirmed')`, fx.labID, fx.student); err != nil {
			return err
		}
		return tx.Exec(ctx, `
			INSERT INTO publication_audit (lab_id, actor_user_id, action)
			VALUES ($1::uuid, $2::uuid, 'publish')`, fx.labID, fx.ta)
	}

	rollback := errors.New("fixture rollback")
	err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := write(ctx, tx); err != nil {
			return err
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatalf("rollback err = %v", err)
	}
	for _, table := range []string{"lab_publications", "publication_roster", "published_grades", "published_deductions", "publication_audit"} {
		if got := countRows(t, ctx, store, "SELECT count(*) FROM "+table+" WHERE lab_id = $1::uuid", fx.labID); got != 0 {
			t.Fatalf("%s rows after rollback = %d, want 0", table, got)
		}
	}

	if err := store.Within(ctx, write); err != nil {
		t.Fatalf("commit snapshot: %v", err)
	}
	for _, table := range []string{"lab_publications", "publication_roster", "published_grades", "published_deductions", "publication_audit"} {
		if got := countRows(t, ctx, store, "SELECT count(*) FROM "+table+" WHERE lab_id = $1::uuid", fx.labID); got != 1 {
			t.Fatalf("%s rows after commit = %d, want 1", table, got)
		}
	}

	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO published_deductions (lab_id, user_id, constraint_id, amount_hundredths, reason)
			VALUES ($1::uuid, $2::uuid, 'ban-sort', 300, 'duplicate')`, fx.labID, fx.student)
	}); err == nil {
		t.Fatal("duplicate constraint deduction was accepted")
	}
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO published_grades (lab_id, user_id, version, formula_hundredths, grade_hundredths)
			VALUES ($1::uuid, $2::uuid, 1, 800, 800)`, fx.labID, fx.student)
	}); err == nil {
		t.Fatal("duplicate grade version was accepted")
	}
}
