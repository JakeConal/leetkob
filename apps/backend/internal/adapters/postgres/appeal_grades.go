package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

type gradeState struct {
	version, formula, effective int
	adjustmentID                *string
	adjustmentAmount            int
}

func latestGrade(ctx context.Context, tx *Tx, labID, studentID string) (gradeState, error) {
	var grade gradeState
	err := tx.QueryRow(ctx, `
		SELECT g.version, g.formula_hundredths, g.grade_hundredths, g.grade_adjustment_id::text,
		       COALESCE(a.amount_hundredths, 0)
		FROM published_grades g LEFT JOIN grade_adjustments a ON a.id = g.grade_adjustment_id
		WHERE g.lab_id = $1::uuid AND g.user_id = $2::uuid
		ORDER BY g.version DESC LIMIT 1`, labID, studentID).
		Scan(&grade.version, &grade.formula, &grade.effective, &grade.adjustmentID, &grade.adjustmentAmount)
	if errors.Is(err, pgx.ErrNoRows) {
		return grade, publication.ErrGradeNotFound
	}
	return grade, err
}

func appendGrade(ctx context.Context, tx *Tx, labID, studentID, actorID string, version, formula, grade int, adjustmentID *string, cause, reason string, now time.Time) error {
	return tx.Exec(ctx, `
		INSERT INTO published_grades (lab_id, user_id, version, formula_hundredths, grade_hundredths,
		    grade_adjustment_id, cause, actor_id, change_reason, created_at)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $7, $8::uuid, $9, $10)`,
		labID, studentID, version, formula, grade, adjustmentID, cause, actorID, reason, now)
}

func authorizePublication(ctx context.Context, tx *Tx, labID, actorID, requiredRole string, lock bool) error {
	role, err := actorRole(ctx, tx, actorID, lock)
	if err != nil {
		return err
	}
	if role != requiredRole {
		if requiredRole == "ta" {
			return publication.ErrTARole
		}
		return publication.ErrStudentRole
	}
	if err := publicationMember(ctx, tx, labID, actorID, lock, publication.ErrNotFound); err != nil {
		return err
	}
	published, err := labPublished(ctx, tx, labID)
	if err != nil {
		return err
	}
	if !published {
		if requiredRole == "ta" {
			return publication.ErrGradesNotPublished
		}
		return publication.ErrGradeNotFound
	}
	return nil
}

func (r *PublicationRepo) GradeDetail(ctx context.Context, labID, studentID, actorID string, staff bool) (publication.GradeDetail, error) {
	var result publication.GradeDetail
	err := r.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		role := "student"
		if staff {
			role = "ta"
		} else {
			studentID = actorID
		}
		if err := authorizePublication(ctx, tx, labID, actorID, role, false); err != nil {
			return err
		}
		var err error
		result, err = loadGradeDetail(ctx, tx, labID, studentID, staff)
		return err
	})
	return result, err
}

func loadGradeDetail(ctx context.Context, tx *Tx, labID, studentID string, staff bool) (publication.GradeDetail, error) {
	view := publication.GradeDetail{LabID: labID, StudentID: studentID}
	var amount *int
	var reason, adjustedBy *string
	var adjustedAt *time.Time
	err := tx.QueryRow(ctx, `
		SELECT lp.published_at, roster.submission_id::text,
		       g.version, g.formula_hundredths, g.grade_hundredths,
		       a.amount_hundredths, a.reason, a.adjusted_by::text, a.adjusted_at
		FROM published_grades g
		JOIN publication_roster roster ON roster.lab_id = g.lab_id AND roster.user_id = g.user_id
		JOIN lab_publications lp ON lp.lab_id = g.lab_id
		LEFT JOIN grade_adjustments a ON a.id = g.grade_adjustment_id
		WHERE g.lab_id = $1::uuid AND g.user_id = $2::uuid
		ORDER BY g.version DESC LIMIT 1`, labID, studentID).Scan(
		&view.PublishedAt, &view.CountedSubmissionID, &view.GradeVersion, &view.FormulaHundredths, &view.GradeHundredths,
		&amount, &reason, &adjustedBy, &adjustedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return view, publication.ErrGradeNotFound
	}
	if err != nil {
		return view, err
	}
	if amount != nil {
		view.ManualAdjustment = &publication.ManualAdjustment{
			AmountHundredths: *amount, Reason: *reason, AdjustedAt: *adjustedAt, AdjustedBy: *adjustedBy,
		}
	}
	view.Deductions, err = detailDeductions(ctx, tx, view)
	if err != nil {
		return view, err
	}
	if staff {
		view.Versions, err = gradeHistory(ctx, tx, labID, studentID)
	}
	return view, err
}

func detailDeductions(ctx context.Context, tx *Tx, view publication.GradeDetail) ([]publication.PublishedDeduction, error) {
	rows, err := tx.Query(ctx, `
		SELECT `+appealColumns+`, p.constraint_id, p.amount_hundredths, p.reason, e.line
		FROM published_deductions p
		LEFT JOIN published_deduction_evidence e ON e.deduction_id = p.id
		LEFT`+appealJoins+`
		WHERE p.lab_id = $1::uuid AND p.user_id = $2::uuid
		ORDER BY p.constraint_id`, view.LabID, view.StudentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	deductions := []publication.PublishedDeduction{}
	for rows.Next() {
		var deduction publication.PublishedDeduction
		var line *int
		appeal, err := scanAppeal(rows, &deduction.ConstraintID, &deduction.AmountHundredths, &deduction.Reason, &line)
		if err != nil {
			return nil, err
		}
		deduction.ID = appeal.DeductionID
		if line != nil {
			deduction.EvidenceLines = []int{*line}
		}
		if appeal.ID != "" {
			deduction.Appeal = &appeal
			deduction.Removed = appeal.Status == publication.AppealAccepted && appeal.Resolution.GradeVersion <= view.GradeVersion
		}
		deductions = append(deductions, deduction)
	}
	return deductions, rows.Err()
}

func gradeHistory(ctx context.Context, tx *Tx, labID, studentID string) ([]publication.GradeVersion, error) {
	rows, err := tx.Query(ctx, `
		SELECT g.version, g.formula_hundredths, g.grade_hundredths, g.cause,
		       COALESCE(g.actor_id, lp.published_by)::text, g.change_reason,
		       CASE WHEN g.version = 1 THEN lp.published_at ELSE g.created_at END
		FROM published_grades g JOIN lab_publications lp ON lp.lab_id = g.lab_id
		WHERE g.lab_id = $1::uuid AND g.user_id = $2::uuid ORDER BY g.version`, labID, studentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	versions := []publication.GradeVersion{}
	for rows.Next() {
		var v publication.GradeVersion
		if err := rows.Scan(&v.Version, &v.FormulaHundredths, &v.GradeHundredths, &v.Cause, &v.ActorID, &v.Reason, &v.CreatedAt); err != nil {
			return nil, err
		}
		versions = append(versions, v)
	}
	return versions, rows.Err()
}

func (r *PublicationRepo) AdjustGrade(ctx context.Context, in publication.AdjustGrade) (publication.GradeDetail, error) {
	var detail publication.GradeDetail
	err := r.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := authorizePublication(ctx, tx, in.LabID, in.ActorID, "ta", true); err != nil {
			return err
		}
		if _, err := lockPublishedGrade(ctx, tx, in.LabID, in.StudentID); err != nil {
			return err
		}
		grade, err := latestGrade(ctx, tx, in.LabID, in.StudentID)
		if err != nil {
			return err
		}
		if grade.version != in.ExpectedGradeVersion {
			return &publication.AppealConflict{
				Kind: publication.ErrRevisionConflict, Expected: in.ExpectedGradeVersion, Current: grade.version,
			}
		}
		version := grade.version + 1
		var adjustmentID string
		if err := tx.QueryRow(ctx, `
			INSERT INTO grade_adjustments (lab_id, user_id, grade_version, amount_hundredths, previous_grade_hundredths,
			    target_grade_hundredths, reason, adjusted_by, adjusted_at)
			VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::uuid, $9) RETURNING id::text`,
			in.LabID, in.StudentID, version, in.TargetHundredths-grade.formula, grade.effective,
			in.TargetHundredths, in.Reason, in.ActorID, in.Now).Scan(&adjustmentID); err != nil {
			return err
		}
		if err := appendGrade(ctx, tx, in.LabID, in.StudentID, in.ActorID, version, grade.formula, in.TargetHundredths,
			&adjustmentID, "manual-adjustment", in.Reason, in.Now); err != nil {
			return err
		}
		if err := recordGradeActivity(ctx, tx, in.LabID, in.StudentID, in.ActorID, "manual-adjustment",
			nil, &version, in.Now, "grade.updated"); err != nil {
			return err
		}
		detail, err = loadGradeDetail(ctx, tx, in.LabID, in.StudentID, true)
		return err
	})
	return detail, err
}

func (r *PublicationRepo) PublishedSource(ctx context.Context, submissionID, actorID string) (string, error) {
	var source string
	err := r.Store.pool.QueryRow(ctx, `
		SELECT s.source
		FROM submissions s
		JOIN publication_roster roster ON roster.submission_id = s.id AND roster.lab_id = s.lab_id AND roster.user_id = s.author_user_id
		JOIN labs l ON l.id = s.lab_id
		JOIN memberships m ON m.class_id = l.class_id AND m.user_id = roster.user_id AND m.removed_at IS NULL
		JOIN users u ON u.id = roster.user_id AND u.role = 'student'
		WHERE s.id = $1::uuid AND roster.user_id = $2::uuid`, submissionID, actorID).Scan(&source)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", publication.ErrSourceNotFound
	}
	return source, err
}

func (r *PublicationRepo) LabAppeals(ctx context.Context, labID, actorID string, status publication.AppealStatus, limit int, cursor string) ([]publication.AppealItem, error) {
	items := []publication.AppealItem{}
	err := r.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		if err := authorizePublication(ctx, tx, labID, actorID, "ta", false); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			SELECT `+appealColumns+`, p.constraint_id, p.amount_hundredths, p.reason, e.line
			FROM published_deductions p `+appealJoins+`
			LEFT JOIN published_deduction_evidence e ON e.deduction_id = p.id
			WHERE p.lab_id = $1::uuid
			  AND ($3 = '' OR COALESCE(r.outcome, 'pending') = $3)
			  AND ($4 = '' OR (a.created_at, a.id) > (
			      SELECT prev.created_at, prev.id FROM deduction_appeals prev
			      JOIN published_deductions dp ON dp.id = prev.deduction_id AND dp.lab_id = p.lab_id
			      WHERE prev.id = NULLIF($4, '')::uuid
			  ))
			ORDER BY a.created_at, a.id LIMIT $2`, labID, limit, status, cursor)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d publication.PublishedDeduction
			var line *int
			appeal, err := scanAppeal(rows, &d.ConstraintID, &d.AmountHundredths, &d.Reason, &line)
			if err != nil {
				return err
			}
			d.ID = appeal.DeductionID
			d.Removed = appeal.Status == publication.AppealAccepted
			if line != nil {
				d.EvidenceLines = []int{*line}
			}
			items = append(items, publication.AppealItem{Appeal: appeal, Deduction: d})
		}
		return rows.Err()
	})
	return items, err
}

func (r *PublicationRepo) LabGrades(ctx context.Context, labID, actorID string, limit int, cursor string) ([]publication.GradeRow, error) {
	items := []publication.GradeRow{}
	err := r.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		if err := authorizePublication(ctx, tx, labID, actorID, "ta", false); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			SELECT roster.user_id::text, u.display_name, g.grade_hundredths, g.formula_hundredths, g.version
			FROM publication_roster roster
			JOIN users u ON u.id = roster.user_id
			JOIN LATERAL (
			    SELECT grade_hundredths, formula_hundredths, version FROM published_grades
			    WHERE lab_id = roster.lab_id AND user_id = roster.user_id
			    ORDER BY version DESC LIMIT 1
			) g ON true
			WHERE roster.lab_id = $1::uuid AND ($3 = '' OR roster.user_id > NULLIF($3, '')::uuid)
			ORDER BY roster.user_id LIMIT $2`, labID, limit, cursor)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var item publication.GradeRow
			if err := rows.Scan(&item.StudentID, &item.DisplayName, &item.GradeHundredths, &item.FormulaHundredths, &item.GradeVersion); err != nil {
				return err
			}
			items = append(items, item)
		}
		return rows.Err()
	})
	return items, err
}
