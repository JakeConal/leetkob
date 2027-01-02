package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

const appealOperation = "createAppeal"

type appealDeduction struct {
	labID, studentID string
	publishedAt      time.Time
}

func actorRole(ctx context.Context, tx *Tx, actorID string, lock bool) (string, error) {
	var role string
	query := "SELECT role FROM users WHERE id = $1::uuid"
	if lock {
		query += " FOR SHARE"
	}
	err := tx.QueryRow(ctx, query, actorID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", publication.ErrActorNotFound
	}
	return role, err
}

func publicationMember(ctx context.Context, tx *Tx, labID, actorID string, lock bool, hidden error) error {
	query := `
		SELECT m.id::text FROM memberships m JOIN labs l ON l.class_id = m.class_id
		WHERE l.id = $1::uuid AND m.user_id = $2::uuid AND m.removed_at IS NULL`
	if lock {
		query += " FOR SHARE OF m"
	}
	var membershipID string
	err := tx.QueryRow(ctx, query, labID, actorID).Scan(&membershipID)
	if errors.Is(err, pgx.ErrNoRows) {
		return hidden
	}
	return err
}

func authorizedDeduction(ctx context.Context, tx *Tx, deductionID, actorID, requiredRole string, lock bool) (appealDeduction, error) {
	role, err := actorRole(ctx, tx, actorID, lock)
	if err != nil {
		return appealDeduction{}, err
	}
	switch {
	case requiredRole == "student" && role != requiredRole:
		return appealDeduction{}, publication.ErrStudentRole
	case requiredRole == "ta" && role != requiredRole:
		return appealDeduction{}, publication.ErrTARole
	case role != "student" && role != "ta":
		return appealDeduction{}, publication.ErrDeductionNotFound
	}
	var d appealDeduction
	err = tx.QueryRow(ctx, `
		SELECT p.lab_id::text, p.user_id::text, lp.published_at
		FROM published_deductions p JOIN lab_publications lp ON lp.lab_id = p.lab_id
		WHERE p.id = $1::uuid AND ($2 = 'ta' OR p.user_id = $3::uuid)`,
		deductionID, role, actorID).Scan(&d.labID, &d.studentID, &d.publishedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, publication.ErrDeductionNotFound
	}
	if err != nil {
		return d, err
	}
	return d, publicationMember(ctx, tx, d.labID, actorID, lock, publication.ErrDeductionNotFound)
}

// All changes to one published grade serialize on the frozen roster row,
// including changes targeting different deductions.
func lockPublishedGrade(ctx context.Context, tx *Tx, labID, studentID string) (bool, error) {
	var eligible bool
	err := tx.QueryRow(ctx, `
		SELECT eligible FROM publication_roster
		WHERE lab_id = $1::uuid AND user_id = $2::uuid FOR UPDATE`, labID, studentID).Scan(&eligible)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, publication.ErrGradeNotFound
	}
	return eligible, err
}

func (r *PublicationRepo) CreateAppeal(ctx context.Context, in publication.CreateAppeal) (publication.Appeal, error) {
	var appeal publication.Appeal
	err := r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		scope, err := authorizedDeduction(ctx, tx, in.DeductionID, in.ActorID, "student", true)
		if err != nil {
			return err
		}
		if _, err := lockPublishedGrade(ctx, tx, scope.labID, scope.studentID); err != nil {
			return err
		}
		var saved []byte
		err = tx.QueryRow(ctx, `
			SELECT response_body FROM replays
			WHERE actor_user_id = $1::uuid AND operation = $2 AND resource = $3 AND idempotency_key = $4`,
			in.ActorID, appealOperation, in.DeductionID, in.Key).Scan(&saved)
		if err == nil {
			if err := json.Unmarshal(saved, &appeal); err != nil {
				return err
			}
			if appeal.Explanation != in.Explanation {
				return publication.ErrIdempotencyMismatch
			}
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var existing string
		err = tx.QueryRow(ctx, "SELECT id::text FROM deduction_appeals WHERE deduction_id = $1::uuid", in.DeductionID).Scan(&existing)
		if err == nil {
			return &publication.AppealConflict{Kind: publication.ErrAppealAlreadyExists, AppealID: existing}
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err := publication.AllowAppeal(scope.publishedAt, in.Now); err != nil {
			return err
		}
		appeal = publication.Appeal{
			DeductionID: in.DeductionID, LabID: scope.labID, StudentID: scope.studentID, Status: publication.AppealPending,
			Explanation: in.Explanation, Revision: 1, CreatedAt: in.Now,
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO deduction_appeals (deduction_id, explanation, created_at)
			VALUES ($1::uuid, $2, $3) RETURNING id::text, created_at`,
			in.DeductionID, in.Explanation, in.Now).Scan(&appeal.ID, &appeal.CreatedAt); err != nil {
			return err
		}
		body, err := json.Marshal(appeal)
		if err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO replays (actor_user_id, operation, resource, idempotency_key, request_fingerprint, status_code, response_body)
			VALUES ($1::uuid, $2, $3, $4, encode(sha256(convert_to($5, 'UTF8')), 'hex'), 201, $6)`,
			in.ActorID, appealOperation, in.DeductionID, in.Key, in.Explanation, body); err != nil {
			return err
		}
		return recordGradeActivity(ctx, tx, scope.labID, scope.studentID, in.ActorID, "appeal-created", &appeal.ID, nil, in.Now, "appeal.updated")
	})
	return appeal, err
}

const appealColumns = `COALESCE(a.id::text, ''), p.id::text, p.lab_id::text, p.user_id::text,
	COALESCE(r.outcome, 'pending'), COALESCE(a.explanation, ''), COALESCE(a.created_at, p.created_at),
	r.reason, r.resolved_at, r.resolved_by::text, r.grade_version`

const appealJoins = ` JOIN deduction_appeals a ON a.deduction_id = p.id
	LEFT JOIN appeal_resolutions r ON r.appeal_id = a.id `

type rowScanner interface{ Scan(dest ...any) error }

func scanAppeal(row rowScanner, extra ...any) (publication.Appeal, error) {
	var appeal publication.Appeal
	var reason, resolvedBy *string
	var resolvedAt *time.Time
	var version *int
	err := row.Scan(append([]any{
		&appeal.ID, &appeal.DeductionID, &appeal.LabID, &appeal.StudentID,
		&appeal.Status, &appeal.Explanation, &appeal.CreatedAt,
		&reason, &resolvedAt, &resolvedBy, &version,
	}, extra...)...)
	if err != nil {
		return publication.Appeal{}, err
	}
	appeal.Revision = 1
	if reason != nil {
		appeal.Revision = 2
		appeal.Resolution = &publication.AppealResolution{
			Outcome: appeal.Status, Reason: *reason, ResolvedAt: *resolvedAt, ResolvedBy: *resolvedBy, GradeVersion: *version,
		}
	}
	return appeal, nil
}

func findAppeal(ctx context.Context, tx *Tx, deductionID, appealID string) (publication.Appeal, error) {
	row := tx.QueryRow(ctx, "SELECT "+appealColumns+" FROM published_deductions p "+appealJoins+
		" WHERE p.id = $1::uuid AND a.id = $2::uuid", deductionID, appealID)
	appeal, err := scanAppeal(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return appeal, publication.ErrAppealNotFound
	}
	return appeal, err
}

func (r *PublicationRepo) Appeal(ctx context.Context, deductionID, appealID, actorID string) (publication.Appeal, error) {
	var appeal publication.Appeal
	err := r.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		if _, err := authorizedDeduction(ctx, tx, deductionID, actorID, "", false); err != nil {
			return err
		}
		var err error
		appeal, err = findAppeal(ctx, tx, deductionID, appealID)
		return err
	})
	return appeal, err
}

func (r *PublicationRepo) ResolveAppeal(ctx context.Context, in publication.ResolveAppeal) (publication.Appeal, error) {
	var appeal publication.Appeal
	err := r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		scope, err := authorizedDeduction(ctx, tx, in.DeductionID, in.ActorID, "ta", true)
		if err != nil {
			return err
		}
		eligible, err := lockPublishedGrade(ctx, tx, scope.labID, scope.studentID)
		if err != nil {
			return err
		}
		appeal, err = findAppeal(ctx, tx, in.DeductionID, in.AppealID)
		if err != nil {
			return err
		}
		if err := publication.CheckAppealRevision(appeal, in.ExpectedRevision); err != nil {
			return err
		}
		current, err := latestGrade(ctx, tx, scope.labID, scope.studentID)
		if err != nil {
			return err
		}
		version := current.version
		events := []string{"appeal.updated"}
		if in.Outcome == publication.AppealAccepted {
			var total int
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(SUM(p.amount_hundredths), 0) FROM published_deductions p
				WHERE p.lab_id = $1::uuid AND p.user_id = $2::uuid AND p.id <> $3::uuid
				  AND NOT EXISTS (
				      SELECT 1 FROM deduction_appeals a JOIN appeal_resolutions r ON r.appeal_id = a.id
				      WHERE a.deduction_id = p.id AND r.outcome = 'accepted'
				  )`, scope.labID, scope.studentID, in.DeductionID).Scan(&total); err != nil {
				return err
			}
			formula, effective := publication.Score(eligible, total, current.adjustmentAmount)
			version++
			if err := appendGrade(ctx, tx, scope.labID, scope.studentID, in.ActorID, version,
				formula, effective, current.adjustmentID, "appeal-accepted", in.Reason, in.Now); err != nil {
				return err
			}
			events = append(events, "grade.updated")
		}
		if err := tx.Exec(ctx, `
			INSERT INTO appeal_resolutions (appeal_id, outcome, reason, resolved_by, resolved_at, grade_version)
			VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6)`, appeal.ID, in.Outcome, in.Reason, in.ActorID, in.Now, version); err != nil {
			return err
		}
		if err := recordGradeActivity(ctx, tx, scope.labID, scope.studentID, in.ActorID, "appeal-"+string(in.Outcome), &appeal.ID, &version, in.Now, events...); err != nil {
			return err
		}
		appeal, err = findAppeal(ctx, tx, in.DeductionID, appeal.ID)
		return err
	})
	return appeal, err
}

func recordGradeActivity(ctx context.Context, tx *Tx, labID, studentID, actorID, action string, appealID *string, version *int, now time.Time, events ...string) error {
	if err := tx.Exec(ctx, `
		INSERT INTO publication_audit (lab_id, actor_user_id, action, student_id, appeal_id, grade_version, created_at)
		VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7)`,
		labID, actorID, action, studentID, appealID, version, now); err != nil {
		return err
	}
	for _, event := range events {
		if err := tx.Exec(ctx, `
			INSERT INTO publication_events (event_type, lab_id, student_id, appeal_id, grade_version, occurred_at)
			VALUES ($1, $2::uuid, $3::uuid, $4::uuid, $5, $6)`, event, labID, studentID, appealID, version, now); err != nil {
			return err
		}
	}
	return nil
}
