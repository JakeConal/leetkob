package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/publication"
)

const publishOperation = "publishLab"

// labPublished reports whether the lab already has its immutable publication
// snapshot. Callers run it while holding the lab row lock.
func labPublished(ctx context.Context, tx *Tx, labID string) (bool, error) {
	var published bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM lab_publications WHERE lab_id = $1::uuid)`, labID).Scan(&published)
	return published, err
}

type publishReplay struct {
	LabID       string    `json:"labId"`
	Status      string    `json:"status"`
	PublishedAt time.Time `json:"publishedAt"`
	PublishedBy string    `json:"publishedBy"`
}

// PublicationRepo commits one whole-lab snapshot. Every read, readiness
// check, and write runs under the lab row lock in one transaction.
type PublicationRepo struct {
	Store *Store
}

// Publish locks the lab, verifies complete current work and pending reviews,
// finalizes the pass sample, and writes metadata, roster, grades, deductions
// and audit together. A failure leaves no partial snapshot.
func (r *PublicationRepo) Publish(ctx context.Context, in publication.PublishInput) (publication.Result, error) {
	if err := ctx.Err(); err != nil {
		return publication.Result{}, err
	}
	if r == nil || r.Store == nil {
		return publication.Result{}, errors.New("postgres: publication store is not configured")
	}
	if in.LabID == "" || in.ActorID == "" || in.Now.IsZero() {
		return publication.Result{}, publication.ErrNotFound
	}
	publishedAt := in.Now.UTC()
	var result publication.Result
	err := r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		var deadline time.Time
		var generation int64
		if err := tx.QueryRow(ctx, `
			SELECT deadline, generation FROM labs WHERE id = $1::uuid FOR UPDATE`, in.LabID).Scan(&deadline, &generation); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return publication.ErrNotFound
			}
			return err
		}
		// The HTTP preflight can become stale while waiting for the lab lock.
		// Keep authorization valid through commit, including on a replay.
		role, err := actorRole(ctx, tx, in.ActorID, true)
		if err != nil {
			return err
		}
		if role != "ta" {
			return publication.ErrTARole
		}
		if err := publicationMember(ctx, tx, in.LabID, in.ActorID, true, publication.ErrNotFound); err != nil {
			return err
		}
		if in.IdempotencyKey != "" {
			var storedFP string
			var storedStatus int
			var storedBody []byte
			err := tx.QueryRow(ctx, `
				SELECT request_fingerprint, status_code, response_body
				FROM replays
				WHERE actor_user_id = $1::uuid AND operation = $2 AND resource = $3 AND idempotency_key = $4
				FOR UPDATE`, in.ActorID, publishOperation, in.LabID, in.IdempotencyKey).Scan(&storedFP, &storedStatus, &storedBody)
			if err == nil {
				if storedFP != in.Fingerprint || storedStatus != 200 {
					return publication.ErrIdempotencyMismatch
				}
				var replay publishReplay
				if err := json.Unmarshal(storedBody, &replay); err != nil {
					return err
				}
				result = publication.Result{
					LabID: replay.LabID, PublishedAt: replay.PublishedAt, PublishedBy: replay.PublishedBy, Replay: true,
				}
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		var published bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM lab_publications WHERE lab_id = $1::uuid)`, in.LabID).Scan(&published); err != nil {
			return err
		}
		if published {
			return publication.ErrAlreadyPublished
		}
		if publishedAt.Before(deadline) {
			return publication.ErrStillOpen
		}
		if err := finalizeSample(ctx, tx, in.LabID); err != nil {
			return err
		}
		works, err := loadPublicationWorks(ctx, tx, in.LabID, publishedAt)
		if err != nil {
			return err
		}
		snapshots, err := publication.Grades(works)
		if err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO lab_publications (lab_id, grading_generation, published_at, published_by)
			VALUES ($1::uuid, $2, $3, $4::uuid)`, in.LabID, generation, publishedAt, in.ActorID); err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return publication.ErrAlreadyPublished
			}
			return err
		}
		for _, work := range works {
			var submission any
			if work.SubmissionID != "" {
				submission = work.SubmissionID
			}
			var verdict any
			if work.JudgeVerdict != "" {
				verdict = work.JudgeVerdict
			}
			eligible := work.Counted && work.JudgeVerdict == "AC"
			if err := tx.Exec(ctx, `
				INSERT INTO publication_roster (lab_id, user_id, submission_id, judge_verdict, eligible)
				VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)`, in.LabID, work.UserID, submission, verdict, eligible); err != nil {
				return err
			}
		}
		for _, snapshot := range snapshots {
			if err := tx.Exec(ctx, `
				INSERT INTO published_grades (lab_id, user_id, version, formula_hundredths, grade_hundredths)
				VALUES ($1::uuid, $2::uuid, 1, $3, $4)`,
				in.LabID, snapshot.UserID, snapshot.FormulaHundredths, snapshot.GradeHundredths); err != nil {
				return err
			}
			for _, deduction := range snapshot.Deductions {
				var deductionID string
				if err := tx.QueryRow(ctx, `
					INSERT INTO published_deductions (lab_id, user_id, constraint_id, amount_hundredths, reason)
					VALUES ($1::uuid, $2::uuid, $3, $4, $5) RETURNING id::text`,
					in.LabID, snapshot.UserID, deduction.ConstraintID, deduction.AmountHundredths, deduction.Reason).Scan(&deductionID); err != nil {
					return err
				}
				if deduction.EvidenceLine != nil && *deduction.EvidenceLine > 0 {
					if err := tx.Exec(ctx, `
						INSERT INTO published_deduction_evidence (deduction_id, decision_id, line)
						VALUES ($1::uuid, $2::uuid, $3)`, deductionID, deduction.DecisionID, *deduction.EvidenceLine); err != nil {
						return err
					}
				}
			}
		}
		if err := tx.Exec(ctx, `
			INSERT INTO publication_audit (lab_id, actor_user_id, action)
			VALUES ($1::uuid, $2::uuid, 'publish')`, in.LabID, in.ActorID); err != nil {
			return err
		}
		replayBody, err := json.Marshal(publishReplay{
			LabID: in.LabID, Status: "published", PublishedAt: publishedAt, PublishedBy: in.ActorID,
		})
		if err != nil {
			return err
		}
		if in.IdempotencyKey == "" || in.Fingerprint == "" {
			return publication.ErrIdempotencyMismatch
		}
		if err := tx.Exec(ctx, `
			INSERT INTO replays (actor_user_id, operation, resource, idempotency_key, request_fingerprint, status_code, response_body)
			VALUES ($1::uuid, $2, $3, $4, $5, 200, $6)`,
			in.ActorID, publishOperation, in.LabID, in.IdempotencyKey, in.Fingerprint, replayBody); err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return publication.ErrIdempotencyMismatch
			}
			return err
		}
		result = publication.Result{
			LabID: in.LabID, PublishedAt: publishedAt, PublishedBy: in.ActorID, Snapshots: snapshots,
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, publication.ErrReviewsPending) {
			// Persist the reconciled pass sample so the review queue immediately
			// surfaces any newly required pass findings instead of rolling them back.
			if sampleErr := (&FindingRepo{Store: r.Store}).FinalizeSample(ctx, in.LabID); sampleErr != nil && !errors.Is(sampleErr, checking.ErrPublished) {
				return publication.Result{}, sampleErr
			}
		}
		return publication.Result{}, err
	}
	return result, nil
}

// Grade reads one owner's latest published grade and confirmed deductions.
// An unpublished lab or a user outside the frozen roster is concealed.
func (r *PublicationRepo) Grade(ctx context.Context, labID, userID string) (publication.GradeView, error) {
	if err := ctx.Err(); err != nil {
		return publication.GradeView{}, err
	}
	if r == nil || r.Store == nil {
		return publication.GradeView{}, errors.New("postgres: publication store is not configured")
	}
	var view publication.GradeView
	err := r.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		var version int
		if err := tx.QueryRow(ctx, `
			SELECT version, formula_hundredths, grade_hundredths
			FROM published_grades
			WHERE lab_id = $1::uuid AND user_id = $2::uuid
			ORDER BY version DESC
			LIMIT 1`, labID, userID).Scan(&version, &view.FormulaHundredths, &view.GradeHundredths); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return publication.ErrGradeNotFound
			}
			return err
		}
		view.LabID = labID
		rows, err := tx.Query(ctx, `
			SELECT p.constraint_id, p.amount_hundredths, p.reason
			FROM published_deductions p
			WHERE p.lab_id = $1::uuid AND p.user_id = $2::uuid
			  AND NOT EXISTS (
			      SELECT 1 FROM deduction_appeals a
			      JOIN appeal_resolutions r ON r.appeal_id = a.id
			      WHERE a.deduction_id = p.id AND r.outcome = 'accepted' AND r.grade_version <= $3
			  )
			ORDER BY p.constraint_id`, labID, userID, version)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var deduction publication.GradeDeduction
			if err := rows.Scan(&deduction.ConstraintID, &deduction.AmountHundredths, &deduction.Reason); err != nil {
				return err
			}
			view.Deductions = append(view.Deductions, deduction)
		}
		return rows.Err()
	})
	if err != nil {
		return publication.GradeView{}, err
	}
	return view, nil
}

type countedWork struct {
	userID, submissionID, verdict                         string
	selectionGeneration, testRevision, constraintRevision int
}

func loadPublicationWorks(ctx context.Context, tx *Tx, labID string, now time.Time) ([]publication.Work, error) {
	incomplete, err := countedWorkIncomplete(ctx, tx, labID, now)
	if err != nil {
		return nil, err
	}
	if incomplete {
		return nil, publication.ErrProcessingIncomplete
	}
	pending, err := pendingPublicationReviews(ctx, tx, labID)
	if err != nil {
		return nil, err
	}
	if pending > 0 {
		return nil, publication.ErrReviewsPending
	}

	rows, err := tx.Query(ctx, `
		SELECT m.user_id::text
		FROM memberships m
		JOIN users u ON u.id = m.user_id
		JOIN labs l ON l.class_id = m.class_id
		WHERE l.id = $1::uuid AND m.removed_at IS NULL AND u.role = 'student'
		ORDER BY m.user_id`, labID)
	if err != nil {
		return nil, err
	}
	var roster []string
	for rows.Next() {
		var userID string
		if err := rows.Scan(&userID); err != nil {
			rows.Close()
			return nil, err
		}
		roster = append(roster, userID)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	counted := map[string]countedWork{}
	rows, err = tx.Query(ctx, `
		SELECT c.author_user_id::text, c.submission_id::text, COALESCE(s.judge_verdict, ''),
		       c.generation, s.test_revision, s.constraint_revision
		FROM counted_selections c
		JOIN submissions s ON s.id = c.submission_id
		WHERE c.lab_id = $1::uuid`, labID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var work countedWork
		if err := rows.Scan(&work.userID, &work.submissionID, &work.verdict,
			&work.selectionGeneration, &work.testRevision, &work.constraintRevision); err != nil {
			rows.Close()
			return nil, err
		}
		counted[work.userID] = work
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	works := make([]publication.Work, 0, len(roster))
	for _, userID := range roster {
		work, ok := counted[userID]
		if !ok {
			works = append(works, publication.Work{UserID: userID})
			continue
		}
		out := publication.Work{UserID: userID, SubmissionID: work.submissionID, Counted: true, JudgeVerdict: work.verdict}
		if work.verdict == "AC" {
			findings, err := loadPublicationFindings(ctx, tx, work)
			if err != nil {
				return nil, err
			}
			out.Findings = findings
		}
		works = append(works, out)
	}
	return works, nil
}

func loadPublicationFindings(ctx context.Context, tx *Tx, work countedWork) ([]publication.Finding, error) {
	rows, err := tx.Query(ctx, `
		SELECT f.constraint_id, f.verdict, f.deduction_hundredths, f.required_review,
		       COALESCE(d.verdict, ''), COALESCE(d.reason, ''), COALESCE(d.id::text, ''), d.evidence_line
		FROM findings f
		LEFT JOIN LATERAL (
		    SELECT id, verdict, reason, evidence_line FROM decisions
		    WHERE finding_id = f.id
		    ORDER BY revision DESC
		    LIMIT 1
		) d ON true
		WHERE f.submission_id = $1::uuid AND f.generation = $2 AND f.test_revision = $3 AND f.constraint_revision = $4
		ORDER BY f.constraint_id`,
		work.submissionID, work.selectionGeneration, work.testRevision, work.constraintRevision)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var findings []publication.Finding
	for rows.Next() {
		var finding publication.Finding
		var verdict, reason, decisionID string
		var evidenceLine *int
		if err := rows.Scan(&finding.ConstraintID, &finding.CheckerVerdict, &finding.DeductionHundredths, &finding.RequiredReview, &verdict, &reason, &decisionID, &evidenceLine); err != nil {
			return nil, err
		}
		if verdict != "" {
			finding.Decision = &publication.Decision{Verdict: publication.Verdict(verdict), Reason: reason, ID: decisionID, EvidenceLine: evidenceLine}
		}
		findings = append(findings, finding)
	}
	return findings, rows.Err()
}
