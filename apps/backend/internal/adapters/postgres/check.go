package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/review"
)

// ErrInvalidCheckOutcome reports a checker result the store refuses to
// persist: an unknown verdict/source kind or a finding that is not bound to
// one of the queried lab constraints. It is a programming error, never a
// student verdict.
var ErrInvalidCheckOutcome = errors.New("postgres: invalid check outcome")

// Finding source kinds stored on a finding. They mirror the PA#3 contract:
// a pair is decided either by deterministic hard rules or by one guarded
// semantic model call.
const (
	SourceKindHardRule = "hard-rule"
	SourceKindModel    = "model"
)

// CheckConstraint is one TA-configured constraint of the lab revision a
// check job targets. DeductionCents is authored by the TA and is the only
// deduction the worker may store; a model never chooses it.
type CheckConstraint struct {
	ID             string
	Text           string
	DeductionCents int
	Revision       int
}

// CheckInput is the trusted input for one check job: the submission source,
// the immutable lab statement and the constraints of the same lab revision.
// Only Source is untrusted.
type CheckInput struct {
	SubmissionID string
	LabID        string
	Statement    string
	Source       string
	// SourceSHA256 is the lowercase hex digest stored at acceptance.
	SourceSHA256 string
	Generation   int
	// Revision is the immutable lab input revision (tests and constraints).
	Revision    int
	Counted     bool
	State       string
	Verdict     string
	Constraints []CheckConstraint
}

// CheckFinding is one revision-bound constraint verdict the worker commits.
// CallIndex points at the dispatch in CheckOutcome.Calls that decided the
// pair; it is -1 for a hard-rule finding, which never dispatches a model
// call.
type CheckFinding struct {
	ConstraintID       string
	ConstraintRevision int
	SourceKind         string
	Verdict            string
	UnsureCause        *string
	Evidence           []review.Evidence
	DeductionCents     int
	CallIndex          int
}

// CheckCall is the restricted provider call provenance for one semantic
// dispatch. It carries no prompt, raw provider output or credential.
type CheckCall struct {
	ReservationID     string
	ProviderRequestID string
	Model             string
	InputTokens       int
	OutputTokens      int
	ElapsedMs         int
	CostCents         int
}

// CheckOutcome is what one check job commits. Skipped marks a job whose
// submission is no longer current counted Accepted work; it finishes the job
// without writing any finding.
type CheckOutcome struct {
	Skipped  bool
	Findings []CheckFinding
	Calls    []CheckCall
}

// GetCheckInput reads one submission with its immutable lab statement and
// constraints. The worker compares the returned revision tuple and source
// hash with the leased job envelope before checking anything.
func (s *Store) GetCheckInput(ctx context.Context, submissionID string) (CheckInput, error) {
	var input CheckInput
	err := s.pool.QueryRow(ctx, `
		SELECT s.lab_id::text, s.source, encode(s.source_sha256, 'hex'),
			s.generation, s.counted, s.state, COALESCE(s.verdict, ''),
			l.statement, l.revision
		FROM submissions s
		JOIN labs l ON l.id = s.lab_id
		WHERE s.id = $1`, submissionID,
	).Scan(&input.LabID, &input.Source, &input.SourceSHA256, &input.Generation,
		&input.Counted, &input.State, &input.Verdict, &input.Statement, &input.Revision)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return CheckInput{}, ErrSubmissionNotFound
		}
		return CheckInput{}, fmt.Errorf("postgres: read check input: %w", err)
	}
	input.SubmissionID = submissionID

	rows, err := s.pool.Query(ctx, `
		SELECT constraint_id, text, deduction_cents, revision
		FROM lab_constraints
		WHERE lab_id = $1
		ORDER BY constraint_id`, input.LabID)
	if err != nil {
		return CheckInput{}, fmt.Errorf("postgres: read check constraints: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var constraint CheckConstraint
		if err := rows.Scan(&constraint.ID, &constraint.Text,
			&constraint.DeductionCents, &constraint.Revision); err != nil {
			return CheckInput{}, fmt.Errorf("postgres: scan check constraint: %w", err)
		}
		input.Constraints = append(input.Constraints, constraint)
	}
	if err := rows.Err(); err != nil {
		return CheckInput{}, fmt.Errorf("postgres: iterate check constraints: %w", err)
	}
	if len(input.Constraints) == 0 {
		return CheckInput{}, fmt.Errorf("postgres: lab %s has no constraints to check", input.LabID)
	}
	return input, nil
}

// CommitCheckResult stores one revision-bound finding set and its provider
// call provenance, then finishes the job. The write is guarded twice: the
// job attempt fence must still be current, and the submission must still be
// the current counted Accepted work for the same immutable lab revision. A
// superseded submission therefore finishes its job without writing, so a
// late check can never restore or create findings for work that is no
// longer current.
func (s *Store) CommitCheckResult(ctx context.Context, jobID string, attempt int, outcome CheckOutcome, now time.Time) error {
	err := s.InTx(ctx, func(ctx context.Context, tx pgx.Tx) error {
		var submissionID, labID string
		var generation, testRevision, constraintRevision int
		if err := tx.QueryRow(ctx, `
			UPDATE jobs
			SET state = 'done'
			WHERE id = $1 AND attempt = $2 AND state = 'leased' AND lease_expires_at > $3
			RETURNING submission_id::text, lab_id::text, generation, test_revision, constraint_revision`,
			jobID, attempt, now,
		).Scan(&submissionID, &labID, &generation, &testRevision, &constraintRevision); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrStaleFence
			}
			return err
		}

		if !currentCountedAC(ctx, tx, submissionID, labID, generation, testRevision, constraintRevision) {
			// The job itself finishes, but a superseded or stale pair set
			// writes nothing: current findings belong to current work only.
			return nil
		}
		if outcome.Skipped {
			return nil
		}
		if err := validateCheckOutcome(outcome); err != nil {
			return err
		}

		callIDs := make([]string, len(outcome.Calls))
		for i, call := range outcome.Calls {
			var reservation any
			if call.ReservationID != "" {
				reservation = call.ReservationID
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO check_calls (id, lab_id, submission_id, constraint_revision,
					reservation_id, provider_request_id, model, input_tokens, output_tokens,
					elapsed_ms, cost_cents, created_at)
				VALUES (gen_random_uuid(), $1, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11)
				RETURNING id::text`,
				labID, submissionID, constraintRevision, reservation, call.ProviderRequestID,
				call.Model, call.InputTokens, call.OutputTokens, call.ElapsedMs,
				call.CostCents, now,
			).Scan(&callIDs[i]); err != nil {
				return fmt.Errorf("postgres: insert check call: %w", err)
			}
		}

		for index, finding := range outcome.Findings {
			evidenceJSON, err := json.Marshal(evidenceOrEmpty(finding.Evidence))
			if err != nil {
				return fmt.Errorf("postgres: encode finding evidence: %w", err)
			}
			var callID any
			if finding.CallIndex >= 0 && finding.CallIndex < len(callIDs) {
				callID = callIDs[finding.CallIndex]
			}
			var cause any
			if finding.UnsureCause != nil {
				cause = *finding.UnsureCause
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO findings (id, submission_id, lab_id, constraint_id,
					constraint_revision, source_kind, checker_verdict, unsure_cause,
					evidence, deduction_cents, required_review, check_call_id)
				VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
				ON CONFLICT (submission_id, constraint_id, constraint_revision) DO NOTHING`,
				submissionID, labID, finding.ConstraintID, finding.ConstraintRevision,
				finding.SourceKind, finding.Verdict, cause, string(evidenceJSON),
				finding.DeductionCents, finding.Verdict != review.VerdictPass, callID,
			); err != nil {
				return fmt.Errorf("postgres: insert check finding %d: %w", index, err)
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("postgres: commit check result: %w", err)
	}
	return nil
}

// currentCountedAC reports whether the submission is still the current
// counted Accepted work stored under the job's immutable revision tuple.
func currentCountedAC(ctx context.Context, tx pgx.Tx, submissionID, labID string, generation, testRevision, constraintRevision int) bool {
	var counted bool
	var state, verdict string
	var storedGeneration, labRevision int
	if err := tx.QueryRow(ctx, `
		SELECT s.counted, s.state, COALESCE(s.verdict, ''), s.generation, l.revision
		FROM submissions s
		JOIN labs l ON l.id = s.lab_id
		WHERE s.id = $1 AND s.lab_id = $2`, submissionID, labID,
	).Scan(&counted, &state, &verdict, &storedGeneration, &labRevision); err != nil {
		return false
	}
	return counted && state == "judged" && verdict == "AC" &&
		storedGeneration == generation &&
		labRevision == constraintRevision && testRevision == constraintRevision
}

// validateCheckOutcome refuses an outcome the findings table cannot store
// truthfully. Callers see a programming error, never a guessed verdict row.
func validateCheckOutcome(outcome CheckOutcome) error {
	for _, finding := range outcome.Findings {
		switch finding.Verdict {
		case review.VerdictPass, review.VerdictViolation, review.VerdictUnsure:
		default:
			return fmt.Errorf("%w: constraint %q verdict %q", ErrInvalidCheckOutcome, finding.ConstraintID, finding.Verdict)
		}
		switch finding.SourceKind {
		case SourceKindHardRule, SourceKindModel:
		default:
			return fmt.Errorf("%w: constraint %q source kind %q", ErrInvalidCheckOutcome, finding.ConstraintID, finding.SourceKind)
		}
		if finding.ConstraintID == "" || finding.ConstraintRevision < 1 {
			return fmt.Errorf("%w: finding %q has no revision", ErrInvalidCheckOutcome, finding.ConstraintID)
		}
		if finding.DeductionCents < 0 || finding.DeductionCents > 1000 {
			return fmt.Errorf("%w: constraint %q deduction %d", ErrInvalidCheckOutcome, finding.ConstraintID, finding.DeductionCents)
		}
		if finding.Verdict == review.VerdictViolation && len(finding.Evidence) == 0 {
			return fmt.Errorf("%w: violation %q has no original-line evidence", ErrInvalidCheckOutcome, finding.ConstraintID)
		}
	}
	return nil
}

func evidenceOrEmpty(evidence []review.Evidence) []review.Evidence {
	if evidence == nil {
		return []review.Evidence{}
	}
	return evidence
}
