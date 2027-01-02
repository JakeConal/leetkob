package postgres

import (
	"context"
	"time"
)

// countedWorkIncomplete is shared by the review preview and the locked
// publication transaction. Superseded submissions are outside this check,
// while unconsumed, unexpired admission leases opened before the deadline
// keep processing pending so publication waits for in-flight submissions.
func countedWorkIncomplete(ctx context.Context, tx *Tx, labID string, now time.Time) (bool, error) {
	var incomplete bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM admission_leases al
			JOIN labs l ON l.id = al.lab_id
			WHERE al.lab_id = $1::uuid
			  AND al.created_at < l.deadline
			  AND al.consumed_at IS NULL
			  AND al.expires_at > $2
		) OR EXISTS (
			SELECT 1
			FROM counted_selections c
			JOIN submissions s ON s.id = c.submission_id
			WHERE c.lab_id = $1::uuid
			  AND (
				c.generation <> s.generation
				OR COALESCE(s.judge_verdict, '') = ''
				OR s.state IN ('queued', 'judging')
				OR EXISTS (
					SELECT 1 FROM jobs j
					WHERE j.submission_id = s.id
					  AND j.generation = c.generation
					  AND j.test_revision = s.test_revision
					  AND j.constraint_revision = s.constraint_revision
					  AND j.state IN ('pending', 'leased', 'failed')
				)
				OR (s.judge_verdict = 'AC' AND (
					NOT EXISTS (
						SELECT 1 FROM lab_constraints lc
						WHERE lc.lab_id = c.lab_id AND lc.revision = s.constraint_revision
					)
					OR (SELECT count(*) FROM lab_constraints lc
						WHERE lc.lab_id = c.lab_id AND lc.revision = s.constraint_revision)
					   > (SELECT count(DISTINCT f.constraint_id) FROM findings f
						WHERE f.submission_id = s.id
						  AND f.generation = c.generation
						  AND f.test_revision = s.test_revision
						  AND f.constraint_revision = s.constraint_revision)
				))
			)
		)`, labID, now.UTC()).Scan(&incomplete)
	return incomplete, err
}

func pendingPublicationReviews(ctx context.Context, tx *Tx, labID string) (int, error) {
	var pending int
	err := tx.QueryRow(ctx, `
		SELECT count(*)
		FROM findings f
		JOIN submissions s ON s.id = f.submission_id
		JOIN counted_selections c ON c.submission_id = s.id AND c.lab_id = f.lab_id
		WHERE f.lab_id = $1::uuid
		  AND s.judge_verdict = 'AC'
		  AND f.generation = s.generation
		  AND f.test_revision = s.test_revision
		  AND f.constraint_revision = s.constraint_revision
		  AND f.required_review
		  AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.finding_id = f.id)`, labID).Scan(&pending)
	return pending, err
}
