package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

var _ onboarding.InvitationStore = (*Store)(nil)

func checkTAClass(ctx context.Context, tx *Tx, classID, actorID string) error {
	var role string
	err := tx.QueryRow(ctx, `SELECT role FROM users WHERE id = $1::uuid`, actorID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return onboarding.ErrNotAuthorized
	}
	if err != nil {
		return err
	}
	if role != "ta" {
		return onboarding.ErrNotAuthorized
	}
	var member bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM memberships
			WHERE user_id = $1::uuid AND class_id = $2::uuid AND removed_at IS NULL
		)`, actorID, classID).Scan(&member); err != nil {
		return err
	}
	if !member {
		return onboarding.ErrNotAuthorized
	}
	return nil
}

// checkClassRead lets an administrator read class-scoped metadata without
// becoming a member. Everyone else must still be the assigned TA.
func checkClassRead(ctx context.Context, tx *Tx, classID, actorID, actorRole string) error {
	if actorRole != "admin" {
		return checkTAClass(ctx, tx, classID, actorID)
	}
	var exists int
	err := tx.QueryRow(ctx, `SELECT 1 FROM classes WHERE id = $1::uuid`, classID).Scan(&exists)
	if errors.Is(err, pgx.ErrNoRows) {
		return onboarding.ErrClassNotFound
	}
	return err
}

// ClassForTA returns the class name only to a currently assigned TA.
func (s *Store) ClassForTA(ctx context.Context, classID, actorID string) (string, error) {
	var name string
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := checkTAClass(ctx, tx, classID, actorID); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT name FROM classes WHERE id = $1::uuid`, classID).Scan(&name)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", onboarding.ErrClassNotFound
	}
	return name, err
}

const invitationProjection = `
	SELECT t.id::text, t.class_id::text, t.email, t.created_at, t.expires_at,
	       t.consumed_at, t.revoked_at,
	       COALESCE(o.state, 'failed'), COALESCE(o.attempts, 0), o.updated_at
	FROM onboarding_tokens t
	LEFT JOIN email_outbox o ON o.id = t.outbox_id`

// The removal history also covers tokens issued before RemoveTA began
// revoking pending invitations.
const invitationIssuerActive = `
	EXISTS (
		SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
		WHERE m.class_id = t.class_id AND m.user_id = t.invited_by
		  AND m.removed_at IS NULL AND u.role = 'ta'
	) AND NOT EXISTS (
		SELECT 1 FROM memberships m
		WHERE m.class_id = t.class_id AND m.user_id = t.invited_by
		  AND m.removed_at > t.created_at
	)`

func scanInvitation(row pgx.Row, now time.Time) (onboarding.Invitation, error) {
	var item onboarding.Invitation
	var state string
	var last *time.Time
	if err := row.Scan(
		&item.ID, &item.ClassID, &item.Email, &item.CreatedAt, &item.ExpiresAt,
		&item.AcceptedAt, &item.RevokedAt, &state, &item.Delivery.Attempts, &last,
	); err != nil {
		return onboarding.Invitation{}, err
	}
	item.Status = onboarding.InvitationStatus(now, item.ExpiresAt, item.AcceptedAt, item.RevokedAt)
	item.Delivery.State = state
	if item.Delivery.Attempts > 0 {
		item.Delivery.LastAttemptAt = last
	}
	return item, nil
}

func (s *Store) CreateInvitation(ctx context.Context, in onboarding.CreateInvitationInput) (onboarding.Invitation, bool, error) {
	var item onboarding.Invitation
	created := false
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.QueryRow(ctx, `
			SELECT 1 FROM classes WHERE id = $1::uuid FOR UPDATE`, in.ClassID).Scan(new(int)); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrNotAuthorized
			}
			return err
		}
		if err := checkTAClass(ctx, tx, in.ClassID, in.ActorID); err != nil {
			return err
		}
		existing, err := scanInvitation(tx.QueryRow(ctx, invitationProjection+`
			WHERE t.purpose = $1 AND t.class_id = $2::uuid AND lower(t.email) = lower($3)
			  AND t.consumed_at IS NULL AND t.revoked_at IS NULL AND t.expires_at > $4
			  AND (`+invitationIssuerActive+`)
			ORDER BY t.created_at DESC LIMIT 1`,
			onboarding.PurposeInvitation, in.ClassID, in.Email, in.Now.UTC()), in.Now)
		if err == nil {
			item = existing
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var outboxID string
		if err := tx.QueryRow(ctx, `
			INSERT INTO email_outbox (category, recipient, key_id, nonce, ciphertext)
			VALUES ($1, $2, $3, $4, $5) RETURNING id::text`,
			in.Message.Category, in.Message.Recipient, in.Message.KeyID, in.Message.Nonce,
			in.Message.Ciphertext).Scan(&outboxID); err != nil {
			return err
		}
		var invitationID string
		if err := tx.QueryRow(ctx, `
			INSERT INTO onboarding_tokens (
				purpose, email, class_id, invited_by, token_hash, outbox_id, created_at, expires_at
			) VALUES ($1, $2, $3::uuid, $4::uuid, $5, $6::uuid, $7, $8)
			RETURNING id::text`,
			onboarding.PurposeInvitation, in.Email, in.ClassID, in.ActorID, in.TokenHash,
			outboxID, in.Now.UTC(), in.ExpiresAt.UTC()).Scan(&invitationID); err != nil {
			return err
		}
		created = true
		item, err = scanInvitation(tx.QueryRow(ctx, invitationProjection+` WHERE t.id = $1::uuid`, invitationID), in.Now)
		return err
	})
	if err != nil {
		return onboarding.Invitation{}, false, err
	}
	return item, created, nil
}

func (s *Store) ListInvitations(ctx context.Context, in onboarding.ListInvitationsInput) (onboarding.InvitationPage, error) {
	var page onboarding.InvitationPage
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := checkClassRead(ctx, tx, in.ClassID, in.ActorID, in.ActorRole); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, invitationProjection+`
			WHERE t.purpose = $1 AND t.class_id = $2::uuid
			ORDER BY t.created_at DESC, t.id DESC
			LIMIT $3 OFFSET $4`,
			onboarding.PurposeInvitation, in.ClassID, in.Limit+1, in.Offset)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			item, err := scanInvitation(rows, in.Now)
			if err != nil {
				return err
			}
			page.Items = append(page.Items, item)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if len(page.Items) > in.Limit {
			page.Items = page.Items[:in.Limit]
			page.HasMore = true
		}
		return nil
	})
	return page, err
}

func (s *Store) RevokeInvitation(ctx context.Context, in onboarding.RevokeInvitationInput) (onboarding.Invitation, error) {
	var item onboarding.Invitation
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := checkTAClass(ctx, tx, in.ClassID, in.ActorID); err != nil {
			return err
		}
		var id string
		err := tx.QueryRow(ctx, `
			UPDATE onboarding_tokens
			SET revoked_at = COALESCE(revoked_at, $4)
			WHERE id = $1::uuid AND class_id = $2::uuid AND purpose = $3
			RETURNING id::text`,
			in.InvitationID, in.ClassID, onboarding.PurposeInvitation, in.Now.UTC()).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return onboarding.ErrClassNotFound
		}
		if err != nil {
			return err
		}
		item, err = scanInvitation(tx.QueryRow(ctx, invitationProjection+` WHERE t.id = $1::uuid`, id), in.Now)
		return err
	})
	return item, err
}

func (s *Store) AcceptInvitation(ctx context.Context, in onboarding.AcceptInvitationInput) (onboarding.AcceptedInvitation, error) {
	var result onboarding.AcceptedInvitation
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		var classID, email string
		err := tx.QueryRow(ctx, `
			SELECT class_id::text, email FROM onboarding_tokens
			WHERE token_hash = $1 AND purpose = $2`, in.TokenHash, onboarding.PurposeInvitation).Scan(&classID, &email)
		if errors.Is(err, pgx.ErrNoRows) {
			return onboarding.ErrInvitationUnavailable
		}
		if err != nil {
			return err
		}
		var className string
		if err := tx.QueryRow(ctx, `
			SELECT name FROM classes WHERE id = $1::uuid FOR UPDATE`, classID).Scan(&className); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrInvitationUnavailable
			}
			return err
		}
		var role, userEmail string
		var verifiedAt *time.Time
		if err := tx.QueryRow(ctx, `
			SELECT role, email, email_verified_at FROM users WHERE id = $1::uuid FOR UPDATE`,
			in.UserID).Scan(&role, &userEmail, &verifiedAt); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrInvitationUnavailable
			}
			return err
		}
		if role != "student" || verifiedAt == nil || !equalEmail(userEmail, email) {
			return onboarding.ErrInvitationUnavailable
		}
		var id string
		var issuerActive bool
		var expiresAt time.Time
		var consumedAt *time.Time
		var revokedAt *time.Time
		var consumedBy *string
		if err := tx.QueryRow(ctx, `
			SELECT t.id::text, t.expires_at, t.consumed_at, t.consumed_by::text, t.revoked_at,
			       (`+invitationIssuerActive+`)
			FROM onboarding_tokens t WHERE t.token_hash = $1 AND t.purpose = $2 FOR UPDATE OF t`,
			in.TokenHash, onboarding.PurposeInvitation).Scan(&id, &expiresAt, &consumedAt, &consumedBy, &revokedAt, &issuerActive); err != nil {
			return err
		}
		if onboarding.Expired(in.Now, expiresAt) || revokedAt != nil {
			return onboarding.ErrInvitationUnavailable
		}
		if consumedAt != nil {
			if consumedBy == nil || *consumedBy != in.UserID {
				return onboarding.ErrInvitationUnavailable
			}
			var createdAt time.Time
			err := tx.QueryRow(ctx, `
				SELECT created_at FROM memberships
				WHERE user_id = $1::uuid AND class_id = $2::uuid AND removed_at IS NULL`,
				in.UserID, classID).Scan(&createdAt)
			if err != nil {
				return onboarding.ErrInvitationUnavailable
			}
			result = onboarding.AcceptedInvitation{
				ClassID: classID, ClassName: className, EnrolledAt: createdAt, AlreadyEnrolled: true,
			}
			return nil
		}
		// ONBOARD-10: an invitation issued by a TA who has since lost the class
		// assignment must no longer be redeemable.
		if !issuerActive {
			return onboarding.ErrInvitationUnavailable
		}
		var enrolledAt time.Time
		err = tx.QueryRow(ctx, `
			SELECT created_at FROM memberships
			WHERE user_id = $1::uuid AND class_id = $2::uuid AND removed_at IS NULL`,
			in.UserID, classID).Scan(&enrolledAt)
		if err == nil {
			result = onboarding.AcceptedInvitation{
				ClassID: classID, ClassName: className, EnrolledAt: enrolledAt, AlreadyEnrolled: true,
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		} else {
			var students int
			if err := tx.QueryRow(ctx, `
				SELECT count(*) FROM memberships m JOIN users u ON u.id = m.user_id
				WHERE m.class_id = $1::uuid AND m.removed_at IS NULL AND u.role = 'student'`,
				classID).Scan(&students); err != nil {
				return err
			}
			if students >= onboarding.ClassCapacity {
				return onboarding.ErrClassCapacityReached
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO memberships (user_id, class_id) VALUES ($1::uuid, $2::uuid)
				RETURNING created_at`, in.UserID, classID).Scan(&enrolledAt); err != nil {
				return err
			}
			result = onboarding.AcceptedInvitation{ClassID: classID, ClassName: className, EnrolledAt: enrolledAt}
		}
		return tx.Exec(ctx, `
			UPDATE onboarding_tokens
			SET consumed_at = $2, consumed_by = $3::uuid
			WHERE id = $1::uuid`, id, in.Now.UTC(), in.UserID)
	})
	return result, err
}

func equalEmail(left, right string) bool {
	return len(left) == len(right) && (left == right || asciiLower(left) == asciiLower(right))
}

func asciiLower(value string) string {
	out := []byte(value)
	for i, char := range out {
		if char >= 'A' && char <= 'Z' {
			out[i] = char + ('a' - 'A')
		}
	}
	return string(out)
}

func (s *Store) ListAdminClasses(ctx context.Context, limit, offset int) (onboarding.AdminClassPage, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT c.id::text, c.name,
		       (SELECT count(*) FROM memberships m JOIN users u ON u.id = m.user_id
		        WHERE m.class_id = c.id AND m.removed_at IS NULL AND u.role = 'student'),
		       (SELECT count(*) FROM memberships m JOIN users u ON u.id = m.user_id
		        WHERE m.class_id = c.id AND m.removed_at IS NULL AND u.role = 'ta')
		FROM classes c
		ORDER BY c.name, c.id
		LIMIT $1 OFFSET $2`, limit+1, offset)
	if err != nil {
		return onboarding.AdminClassPage{}, err
	}
	defer rows.Close()
	var page onboarding.AdminClassPage
	for rows.Next() {
		var item onboarding.AdminClass
		if err := rows.Scan(&item.ID, &item.Name, &item.ActiveStudentCount, &item.TACount); err != nil {
			return page, err
		}
		page.Items = append(page.Items, item)
	}
	if err := rows.Err(); err != nil {
		return page, err
	}
	if len(page.Items) > limit {
		page.Items = page.Items[:limit]
		page.HasMore = true
	}
	return page, nil
}

func (s *Store) ListTAs(ctx context.Context, classID string, limit, offset int) (onboarding.TAPage, error) {
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM classes WHERE id = $1::uuid)`, classID).Scan(&exists); err != nil {
		return onboarding.TAPage{}, err
	}
	if !exists {
		return onboarding.TAPage{}, onboarding.ErrClassNotFound
	}
	rows, err := s.pool.Query(ctx, `
		SELECT u.id::text, u.email, u.display_name, m.created_at,
		       CASE WHEN u.email_verified_at IS NULL THEN 'operator' ELSE 'verified' END
		FROM memberships m JOIN users u ON u.id = m.user_id
		WHERE m.class_id = $1::uuid AND m.removed_at IS NULL AND u.role = 'ta'
		ORDER BY u.display_name, u.id
		LIMIT $2 OFFSET $3`, classID, limit+1, offset)
	if err != nil {
		return onboarding.TAPage{}, err
	}
	defer rows.Close()
	var page onboarding.TAPage
	for rows.Next() {
		var item onboarding.TAEntry
		if err := rows.Scan(&item.UserID, &item.Email, &item.DisplayName, &item.AssignedAt, &item.Verification); err != nil {
			return page, err
		}
		page.Items = append(page.Items, item)
	}
	if err := rows.Err(); err != nil {
		return page, err
	}
	if len(page.Items) > limit {
		page.Items = page.Items[:limit]
		page.HasMore = true
	}
	return page, nil
}

func requireAdmin(ctx context.Context, tx *Tx, actorID string) error {
	var role string
	if err := tx.QueryRow(ctx, `SELECT role FROM users WHERE id = $1::uuid`, actorID).Scan(&role); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return onboarding.ErrNotAuthorized
		}
		return err
	}
	if role != "admin" {
		return onboarding.ErrNotAuthorized
	}
	return nil
}

func (s *Store) AssignTA(ctx context.Context, in onboarding.AssignTAInput) (onboarding.TAAssignment, error) {
	var result onboarding.TAAssignment
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := requireAdmin(ctx, tx, in.ActorID); err != nil {
			return err
		}
		var className string
		if err := tx.QueryRow(ctx, `
			SELECT name FROM classes WHERE id = $1::uuid FOR UPDATE`, in.ClassID).Scan(&className); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrClassNotFound
			}
			return err
		}
		var targetID, role, email string
		var verifiedAt *time.Time
		err := tx.QueryRow(ctx, `
			SELECT id::text, role, email, email_verified_at
			FROM users WHERE lower(email) = lower($1) FOR UPDATE`, in.Email).Scan(
			&targetID, &role, &email, &verifiedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return onboarding.AssignmentRejection{Reason: "not-found"}
		}
		if err != nil {
			return err
		}
		if role == "admin" {
			return onboarding.AssignmentRejection{Reason: "admin-target"}
		}
		if role == "ta" {
			var assignedAt time.Time
			err := tx.QueryRow(ctx, `
				SELECT created_at FROM memberships
				WHERE user_id = $1::uuid AND class_id = $2::uuid AND removed_at IS NULL`,
				targetID, in.ClassID).Scan(&assignedAt)
			if err == nil {
				result = onboarding.TAAssignment{UserID: targetID, ClassID: in.ClassID, AssignedAt: assignedAt}
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			if err := tx.QueryRow(ctx, `
				INSERT INTO memberships (user_id, class_id) VALUES ($1::uuid, $2::uuid)
				RETURNING created_at`, targetID, in.ClassID).Scan(&assignedAt); err != nil {
				return err
			}
			source := "operator"
			if verifiedAt != nil {
				source = "verified"
			}
			if err := auditAssignment(ctx, tx, in.ClassID, targetID, in.ActorID, "assign", source); err != nil {
				return err
			}
			result = onboarding.TAAssignment{UserID: targetID, ClassID: in.ClassID, AssignedAt: assignedAt, Created: true}
			return nil
		}
		if role != "student" {
			return onboarding.AssignmentRejection{Reason: "not-a-student"}
		}
		if verifiedAt == nil {
			return onboarding.AssignmentRejection{Reason: "unverified"}
		}
		var history bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM memberships WHERE user_id = $1::uuid
				UNION ALL SELECT 1 FROM submissions WHERE author_user_id = $1::uuid
				UNION ALL SELECT 1 FROM counted_selections c JOIN submissions s ON s.id = c.submission_id
					WHERE s.author_user_id = $1::uuid
				UNION ALL SELECT 1 FROM published_grades WHERE user_id = $1::uuid
			)`, targetID).Scan(&history); err != nil {
			return err
		}
		if history {
			return onboarding.AssignmentRejection{Reason: "student-history"}
		}
		if err := tx.Exec(ctx, `UPDATE users SET role = 'ta' WHERE id = $1::uuid`, targetID); err != nil {
			return err
		}
		var assignedAt time.Time
		if err := tx.QueryRow(ctx, `
			INSERT INTO memberships (user_id, class_id) VALUES ($1::uuid, $2::uuid)
			RETURNING created_at`, targetID, in.ClassID).Scan(&assignedAt); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			UPDATE sessions SET revoked_at = $2
			WHERE user_id = $1::uuid AND revoked_at IS NULL`, targetID, in.Now.UTC()); err != nil {
			return err
		}
		if err := auditAssignment(ctx, tx, in.ClassID, targetID, in.ActorID, "assign", "verified"); err != nil {
			return err
		}
		result = onboarding.TAAssignment{UserID: targetID, ClassID: in.ClassID, AssignedAt: assignedAt, Created: true}
		return nil
	})
	return result, err
}

func auditAssignment(ctx context.Context, tx *Tx, classID, targetID, actorID, action, source string) error {
	return tx.Exec(ctx, `
		INSERT INTO ta_assignment_audit (class_id, target_user_id, actor_user_id, action, source)
		VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
		classID, targetID, actorID, action, source)
}

func (s *Store) RemoveTA(ctx context.Context, in onboarding.RemoveTAInput) (onboarding.TARemoval, error) {
	var result onboarding.TARemoval
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := requireAdmin(ctx, tx, in.ActorID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT name FROM classes WHERE id = $1::uuid FOR UPDATE`, in.ClassID).Scan(new(string)); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrClassNotFound
			}
			return err
		}
		var verifiedAt *time.Time
		if err := tx.QueryRow(ctx, `
			SELECT email_verified_at FROM users WHERE id = $1::uuid AND role = 'ta'`, in.UserID).Scan(&verifiedAt); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrClassNotFound
			}
			return err
		}
		var removedAt time.Time
		err := tx.QueryRow(ctx, `
			UPDATE memberships SET removed_at = $3
			WHERE user_id = $1::uuid AND class_id = $2::uuid AND removed_at IS NULL
			RETURNING removed_at`, in.UserID, in.ClassID, in.Now.UTC()).Scan(&removedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(ctx, `
				SELECT removed_at FROM memberships
				WHERE user_id = $1::uuid AND class_id = $2::uuid AND removed_at IS NOT NULL
				ORDER BY removed_at DESC LIMIT 1`, in.UserID, in.ClassID).Scan(&removedAt)
			if errors.Is(err, pgx.ErrNoRows) {
				return onboarding.ErrClassNotFound
			}
			if err != nil {
				return err
			}
			result = onboarding.TARemoval{UserID: in.UserID, ClassID: in.ClassID, RemovedAt: removedAt}
			return nil
		}
		if err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			UPDATE onboarding_tokens SET revoked_at = $4
			WHERE class_id = $1::uuid AND invited_by = $2::uuid AND purpose = $3
			  AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > $4`,
			in.ClassID, in.UserID, onboarding.PurposeInvitation, removedAt); err != nil {
			return err
		}
		source := "operator"
		if verifiedAt != nil {
			source = "verified"
		}
		if err := auditAssignment(ctx, tx, in.ClassID, in.UserID, in.ActorID, "remove", source); err != nil {
			return err
		}
		result = onboarding.TARemoval{UserID: in.UserID, ClassID: in.ClassID, RemovedAt: removedAt}
		return nil
	})
	return result, err
}
