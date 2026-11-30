package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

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
		works, err := loadPublicationWorks(ctx, tx, in.LabID)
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
				if err := tx.Exec(ctx, `
					INSERT INTO published_deductions (lab_id, user_id, constraint_id, amount_hundredths, reason)
					VALUES ($1::uuid, $2::uuid, $3, $4, $5)`,
					in.LabID, snapshot.UserID, deduction.ConstraintID, deduction.AmountHundredths, deduction.Reason); err != nil {
					return err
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
	err := r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		var published bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM lab_publications WHERE lab_id = $1::uuid)`, labID).Scan(&published); err != nil {
			return err
		}
		if !published {
			return publication.ErrGradeNotFound
		}
		if err := tx.QueryRow(ctx, `
			SELECT formula_hundredths, grade_hundredths
			FROM published_grades
			WHERE lab_id = $1::uuid AND user_id = $2::uuid
			ORDER BY version DESC
			LIMIT 1`, labID, userID).Scan(&view.FormulaHundredths, &view.GradeHundredths); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return publication.ErrGradeNotFound
			}
			return err
		}
		view.LabID = labID
		rows, err := tx.Query(ctx, `
			SELECT constraint_id, amount_hundredths, reason
			FROM published_deductions
			WHERE lab_id = $1::uuid AND user_id = $2::uuid
			ORDER BY constraint_id`, labID, userID)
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
	userID, submissionID, verdict, state                                        string
	selectionGeneration, submissionGeneration, testRevision, constraintRevision int
}

func loadPublicationWorks(ctx context.Context, tx *Tx, labID string) ([]publication.Work, error) {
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
		SELECT c.author_user_id::text, c.submission_id::text, COALESCE(s.judge_verdict, ''), s.state,
		       c.generation, s.generation, s.test_revision, s.constraint_revision
		FROM counted_selections c
		JOIN submissions s ON s.id = c.submission_id
		WHERE c.lab_id = $1::uuid`, labID)
	if err != nil {
		return nil, err
	}
	var countedRows []countedWork
	for rows.Next() {
		var work countedWork
		if err := rows.Scan(&work.userID, &work.submissionID, &work.verdict, &work.state,
			&work.selectionGeneration, &work.submissionGeneration, &work.testRevision, &work.constraintRevision); err != nil {
			rows.Close()
			return nil, err
		}
		countedRows = append(countedRows, work)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for _, work := range countedRows {
		if work.selectionGeneration != work.submissionGeneration {
			return nil, publication.ErrProcessingIncomplete
		}
		if work.verdict == "" || work.state == "queued" || work.state == "judging" {
			return nil, publication.ErrProcessingIncomplete
		}
		var unfinished int
		if err := tx.QueryRow(ctx, `
			SELECT count(*) FROM jobs
			WHERE submission_id = $1::uuid AND generation = $2 AND test_revision = $3 AND constraint_revision = $4
			  AND state IN ('pending', 'leased', 'failed')`,
			work.submissionID, work.selectionGeneration, work.testRevision, work.constraintRevision).Scan(&unfinished); err != nil {
			return nil, err
		}
		if unfinished > 0 {
			return nil, publication.ErrProcessingIncomplete
		}
		if work.verdict == "AC" {
			var constraints, findings int
			if err := tx.QueryRow(ctx, `
				SELECT count(*) FROM lab_constraints WHERE lab_id = $1::uuid AND revision = $2`,
				labID, work.constraintRevision).Scan(&constraints); err != nil {
				return nil, err
			}
			if err := tx.QueryRow(ctx, `
				SELECT count(DISTINCT constraint_id) FROM findings
				WHERE submission_id = $1::uuid AND generation = $2 AND test_revision = $3 AND constraint_revision = $4`,
				work.submissionID, work.selectionGeneration, work.testRevision, work.constraintRevision).Scan(&findings); err != nil {
				return nil, err
			}
			if constraints == 0 || findings < constraints {
				return nil, publication.ErrProcessingIncomplete
			}
		}
		counted[work.userID] = work
	}

	var pending int
	if err := tx.QueryRow(ctx, `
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
		  AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.finding_id = f.id)`, labID).Scan(&pending); err != nil {
		return nil, err
	}
	if pending > 0 {
		return nil, publication.ErrReviewsPending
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
		       COALESCE(d.verdict, ''), COALESCE(d.reason, '')
		FROM findings f
		LEFT JOIN LATERAL (
		    SELECT verdict, reason FROM decisions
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
		var verdict, reason string
		if err := rows.Scan(&finding.ConstraintID, &finding.CheckerVerdict, &finding.DeductionHundredths, &finding.RequiredReview, &verdict, &reason); err != nil {
			return nil, err
		}
		if verdict != "" {
			finding.Decision = &publication.Decision{Verdict: publication.Verdict(verdict), Reason: reason}
		}
		findings = append(findings, finding)
	}
	return findings, rows.Err()
}
