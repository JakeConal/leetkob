package postgres

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/review"
)

// FindingRepo stores checker findings for the current counted submission.
type FindingRepo struct {
	Store *Store
}

var _ checking.Store = (*FindingRepo)(nil)

// Load reads the submission, its lab constraints, and whether a finding set
// already exists for this revision tuple.
func (r *FindingRepo) Load(ctx context.Context, submissionID string) (checking.Submission, error) {
	if err := ctx.Err(); err != nil {
		return checking.Submission{}, err
	}
	if r == nil || r.Store == nil {
		return checking.Submission{}, errors.New("postgres: finding store is not configured")
	}
	var sub checking.Submission
	var displayName string
	err := r.Store.pool.QueryRow(ctx, `
		SELECT s.id::text, s.lab_id::text, s.author_user_id::text, s.source, s.source_sha256,
		       COALESCE(s.judge_verdict, ''), s.generation, s.test_revision, s.constraint_revision,
		       l.statement, u.display_name,
		       EXISTS (
		           SELECT 1 FROM counted_selections c
		           WHERE c.lab_id = s.lab_id AND c.author_user_id = s.author_user_id AND c.submission_id = s.id
		       ),
		       EXISTS (
		           SELECT 1 FROM findings f
		           WHERE f.submission_id = s.id
		             AND f.generation = s.generation
		             AND f.test_revision = s.test_revision
		             AND f.constraint_revision = s.constraint_revision
		       )
		FROM submissions s
		JOIN labs l ON l.id = s.lab_id
		JOIN users u ON u.id = s.author_user_id
		WHERE s.id = $1::uuid`, submissionID).Scan(
		&sub.ID, &sub.LabID, &sub.AuthorUserID, &sub.Source, &sub.SourceSHA256,
		&sub.JudgeVerdict, &sub.Generation, &sub.TestRevision, &sub.ConstraintRevision,
		&sub.Statement, &displayName, &sub.Counted, &sub.Checked,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return checking.Submission{}, checking.ErrNotFound
	}
	if err != nil {
		return checking.Submission{}, err
	}
	if displayName != "" {
		sub.RedactionTerms = append(sub.RedactionTerms, displayName)
	}
	if sub.AuthorUserID != "" {
		sub.RedactionTerms = append(sub.RedactionTerms, sub.AuthorUserID)
	}
	rows, err := r.Store.pool.Query(ctx, `
		SELECT constraint_id, body, deduction_hundredths, position
		FROM lab_constraints
		WHERE lab_id = $1::uuid AND revision = $2
		ORDER BY position, constraint_id`, sub.LabID, sub.ConstraintRevision)
	if err != nil {
		return checking.Submission{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var constraint checking.Constraint
		if err := rows.Scan(&constraint.ID, &constraint.Text, &constraint.DeductionHundredths, &constraint.Position); err != nil {
			return checking.Submission{}, err
		}
		sub.Constraints = append(sub.Constraints, constraint)
	}
	if err := rows.Err(); err != nil {
		return checking.Submission{}, err
	}
	return sub, nil
}

// Save writes the finding set only while the submission is still the counted
// AC work at the same generation and revisions. A mismatch writes nothing.
func (r *FindingRepo) Save(ctx context.Context, sub checking.Submission, findings []checking.Finding) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if r == nil || r.Store == nil {
		return errors.New("postgres: finding store is not configured")
	}
	if r.Store.requireCheckLease && sub.Lease == nil {
		return checking.ErrLeaseLost
	}
	return r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `SELECT 1 FROM labs WHERE id = $1::uuid FOR UPDATE`, sub.LabID); err != nil {
			return err
		}
		// Publication freezes findings and required-review membership, so a
		// late checker write is refused before any insert or sample reconcile.
		published, err := labPublished(ctx, tx, sub.LabID)
		if err != nil {
			return err
		}
		if published {
			return checking.ErrPublished
		}
		// Lock in the same order as recovery (lab, then job). A reclaim
		// cannot change this attempt between validation and the commit.
		if lease := sub.Lease; lease != nil {
			var expires time.Time
			err := tx.QueryRow(ctx, `
				SELECT lease_expires_at FROM jobs
				WHERE id = $1::uuid AND submission_id = $2::uuid AND lab_id = $3::uuid
				  AND kind = 'check' AND state = 'leased' AND attempt = $4 AND worker_id = $5
				  AND generation = $6 AND test_revision = $7 AND constraint_revision = $8
				  AND source_sha256 = $9 AND lease_expires_at IS NOT NULL
				FOR UPDATE`, lease.JobID, sub.ID, sub.LabID, lease.Attempt, lease.WorkerID,
				sub.Generation, sub.TestRevision, sub.ConstraintRevision, sub.SourceSHA256).Scan(&expires)
			if errors.Is(err, pgx.ErrNoRows) {
				return checking.ErrLeaseLost
			}
			if err != nil {
				return fmt.Errorf("postgres: lock check lease: %w", err)
			}
			if lease.Now == nil || !lease.Now().Before(expires) {
				return checking.ErrLeaseLost
			}
		}
		var verdict, hash string
		var generation, testRevision, constraintRevision int
		err = tx.QueryRow(ctx, `
			SELECT COALESCE(judge_verdict, ''), generation, test_revision, constraint_revision, source_sha256
			FROM submissions
			WHERE id = $1::uuid
			FOR UPDATE`, sub.ID).Scan(&verdict, &generation, &testRevision, &constraintRevision, &hash)
		if errors.Is(err, pgx.ErrNoRows) {
			return checking.ErrStale
		}
		if err != nil {
			return err
		}
		// Accept also holds the lab row lock when replacing the counted selection.
		var counted string
		err = tx.QueryRow(ctx, `
			SELECT submission_id::text
			FROM counted_selections
			WHERE lab_id = $1::uuid AND author_user_id = $2::uuid`,
			sub.LabID, sub.AuthorUserID).Scan(&counted)
		if errors.Is(err, pgx.ErrNoRows) {
			return checking.ErrStale
		}
		if err != nil {
			return err
		}
		if counted != sub.ID || verdict != "AC" || generation != sub.Generation || testRevision != sub.TestRevision || constraintRevision != sub.ConstraintRevision || hash != sub.SourceSHA256 {
			return checking.ErrStale
		}
		var existing int
		if err := tx.QueryRow(ctx, `
			SELECT count(*) FROM findings
			WHERE submission_id = $1::uuid AND generation = $2 AND test_revision = $3 AND constraint_revision = $4`,
			sub.ID, generation, testRevision, constraintRevision).Scan(&existing); err != nil {
			return err
		}
		if existing > 0 {
			return checking.ErrAlreadyChecked
		}
		for _, finding := range findings {
			if err := insertFinding(ctx, tx, sub, finding); err != nil {
				return err
			}
		}
		return finalizeSample(ctx, tx, sub.LabID)
	})
}

// FinalizeSample reconciles the current lab-wide pass sample. Publication and
// tests call it after all current findings are visible; the save path calls
// the same transaction-local rule.
func (r *FindingRepo) FinalizeSample(ctx context.Context, labID string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if r == nil || r.Store == nil {
		return errors.New("postgres: finding store is not configured")
	}
	return r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return finalizeSample(ctx, tx, labID)
	})
}

// finalizeSample persists the lab seed once and reconciles required_review for
// the current counted Accepted population. The lab row lock serializes
// concurrent saves so no submission samples an incomplete population. A lab
// that already has a publication row is refused; Publish calls this before it
// inserts that row.
func finalizeSample(ctx context.Context, tx *Tx, labID string) error {
	var seed []byte
	var generation int64
	if err := tx.QueryRow(ctx, `
		SELECT sampling_seed, generation FROM labs WHERE id = $1::uuid FOR UPDATE`, labID).Scan(&seed, &generation); err != nil {
		return err
	}
	published, err := labPublished(ctx, tx, labID)
	if err != nil {
		return err
	}
	if published {
		return checking.ErrPublished
	}
	if len(seed) == 0 {
		seed = make([]byte, 32)
		if _, err := rand.Read(seed); err != nil {
			return fmt.Errorf("postgres: generate sampling seed: %w", err)
		}
		if err := tx.Exec(ctx, `UPDATE labs SET sampling_seed = $2 WHERE id = $1::uuid`, labID, seed); err != nil {
			return err
		}
	}
	rows, err := tx.Query(ctx, `
		SELECT f.id::text, f.verdict
		FROM findings f
		JOIN submissions s ON s.id = f.submission_id
		JOIN counted_selections c ON c.submission_id = s.id AND c.lab_id = f.lab_id
		WHERE f.lab_id = $1::uuid
		  AND s.judge_verdict = 'AC'
		  AND f.generation = s.generation
		  AND f.test_revision = s.test_revision
		  AND f.constraint_revision = s.constraint_revision`, labID)
	if err != nil {
		return err
	}
	pairs := make([]review.Pair, 0, 32)
	for rows.Next() {
		var pair review.Pair
		if err := rows.Scan(&pair.FindingID, &pair.Verdict); err != nil {
			rows.Close()
			return err
		}
		pairs = append(pairs, pair)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	required := review.Sample(seed, generation, pairs)
	selected := make([]string, 0, len(required)/10+1)
	for _, pair := range pairs {
		if pair.Verdict == "pass" && required[pair.FindingID] {
			selected = append(selected, pair.FindingID)
		}
	}
	if err := tx.Exec(ctx, `
		UPDATE findings f
		SET required_review = (f.id::text = ANY($2::text[]))
		WHERE f.lab_id = $1::uuid
		  AND f.verdict = 'pass'
		  AND EXISTS (
		      SELECT 1
		      FROM submissions s
		      JOIN counted_selections c ON c.submission_id = s.id AND c.lab_id = f.lab_id
		      WHERE s.id = f.submission_id
		        AND s.judge_verdict = 'AC'
		        AND f.generation = s.generation
		        AND f.test_revision = s.test_revision
		        AND f.constraint_revision = s.constraint_revision
		  )`, labID, selected); err != nil {
		return err
	}
	err = tx.Exec(ctx, `
		UPDATE findings f
		SET required_review = true
		WHERE f.lab_id = $1::uuid
		  AND f.verdict <> 'pass'
		  AND EXISTS (
		      SELECT 1
		      FROM submissions s
		      JOIN counted_selections c ON c.submission_id = s.id AND c.lab_id = f.lab_id
		      WHERE s.id = f.submission_id
		        AND s.judge_verdict = 'AC'
		        AND f.generation = s.generation
		        AND f.test_revision = s.test_revision
		        AND f.constraint_revision = s.constraint_revision
		  )`, labID)
	return err
}

func insertFinding(ctx context.Context, tx *Tx, sub checking.Submission, finding checking.Finding) error {
	switch finding.SourceKind {
	case checking.SourceHardRule, checking.SourceSemantic:
	default:
		return fmt.Errorf("postgres: unknown source kind %q", finding.SourceKind)
	}
	switch finding.Verdict {
	case checking.VerdictPass, checking.VerdictViolation, checking.VerdictUnsure:
	default:
		return fmt.Errorf("postgres: unknown verdict %q", finding.Verdict)
	}
	var cause any
	if finding.UnsureCause != "" {
		cause = finding.UnsureCause
	}
	var id string
	err := tx.QueryRow(ctx, `
		INSERT INTO findings (
			submission_id, lab_id, constraint_id, generation, test_revision, constraint_revision,
			source_sha256, source_kind, verdict, unsure_cause, deduction_hundredths, required_review, revision)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1)
		RETURNING id::text`,
		sub.ID, sub.LabID, finding.ConstraintID, sub.Generation, sub.TestRevision, sub.ConstraintRevision,
		sub.SourceSHA256, finding.SourceKind, string(finding.Verdict), cause, finding.DeductionHundredths, finding.RequiredReview,
	).Scan(&id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return checking.ErrAlreadyChecked
		}
		return err
	}
	for i, evidence := range finding.Evidence {
		if err := tx.Exec(ctx, `
			INSERT INTO finding_evidence (finding_id, position, line, evidence_text)
			VALUES ($1::uuid, $2, $3, $4)`, id, i+1, evidence.Line, evidence.Text); err != nil {
			return err
		}
	}
	return nil
}
