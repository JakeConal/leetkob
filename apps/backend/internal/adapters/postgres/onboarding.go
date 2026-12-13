package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

var _ onboarding.Store = (*Store)(nil)

// VerificationEmail returns the normalized email bound to an unexpired,
// unconsumed verification token. It is used only to apply the password policy
// before hashing; the completion transaction rechecks every condition.
func (s *Store) VerificationEmail(ctx context.Context, tokenHash []byte, now time.Time) (string, bool, error) {
	var email, purpose string
	var expiresAt time.Time
	var consumedAt, revokedAt *time.Time
	err := s.pool.QueryRow(ctx, `
		SELECT email, purpose, expires_at, consumed_at, revoked_at
		FROM onboarding_tokens
		WHERE token_hash = $1`, tokenHash).Scan(&email, &purpose, &expiresAt, &consumedAt, &revokedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	if purpose != onboarding.PurposeVerification || consumedAt != nil || revokedAt != nil ||
		onboarding.Expired(now, expiresAt) {
		return "", false, nil
	}
	return email, true, nil
}

// TakeRateLimit atomically increments one durable fixed-window counter and
// returns the new attempt count. The caller compares it with its limit.
func (s *Store) TakeRateLimit(ctx context.Context, bucket, subject string, windowStart time.Time) (int, error) {
	var attempts int
	err := s.pool.QueryRow(ctx, `
		INSERT INTO auth_rate_limits (bucket, subject, window_started_at, attempts)
		VALUES ($1, $2, $3, 1)
		ON CONFLICT (bucket, subject, window_started_at)
		DO UPDATE SET attempts = auth_rate_limits.attempts + 1
		RETURNING attempts`, bucket, subject, windowStart.UTC()).Scan(&attempts)
	return attempts, err
}

// CreateVerification writes one challenge and its encrypted outbox message in
// one transaction. An existing account returns AccountExists without writing
// a challenge, mail or credential.
func (s *Store) CreateVerification(ctx context.Context, in onboarding.CreateVerificationInput) (onboarding.CreatedVerification, error) {
	var result onboarding.CreatedVerification
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1))`, in.Email).Scan(&exists); err != nil {
			return err
		}
		if exists {
			result.AccountExists = true
			return nil
		}
		var outboxID string
		if err := tx.QueryRow(ctx, `
			INSERT INTO email_outbox (category, recipient, key_id, nonce, ciphertext)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING id::text`,
			in.Message.Category, in.Message.Recipient, in.Message.KeyID,
			in.Message.Nonce, in.Message.Ciphertext).Scan(&outboxID); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO onboarding_tokens (
				purpose, email, token_hash, outbox_id, created_at, expires_at
			) VALUES ($1, $2, $3, $4::uuid, $5, $6)`,
			onboarding.PurposeVerification, in.Email, in.TokenHash, outboxID,
			in.Now.UTC(), in.ExpiresAt.UTC()); err != nil {
			return err
		}
		return nil
	})
	return result, err
}

// CompleteVerification consumes the matching challenge, creates exactly one
// verified student and session, and consumes all sibling verification
// challenges for the email. Every failure returns the same safe error.
func (s *Store) CompleteVerification(ctx context.Context, in onboarding.CompleteVerificationInput) (onboarding.VerificationResult, error) {
	var result onboarding.VerificationResult
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		// Sibling challenges create the same user and consume the same rows.
		// Serialize them before locking any individual token. Otherwise a
		// concurrent INSERT can wait on the winner while holding a sibling
		// row the winner needs to consume. Recheck the token under lock below.
		if err := tx.Exec(ctx, `
			SELECT pg_advisory_xact_lock(hashtextextended('verify-email:' || lower(email), 0))
			FROM onboarding_tokens WHERE token_hash = $1 AND purpose = $2`,
			in.TokenHash, onboarding.PurposeVerification); err != nil {
			return err
		}
		var id, purpose, email string
		var expiresAt time.Time
		var consumedAt, revokedAt *time.Time
		err := tx.QueryRow(ctx, `
			SELECT id::text, purpose, email, expires_at, consumed_at, revoked_at
			FROM onboarding_tokens
			WHERE token_hash = $1
			FOR UPDATE`, in.TokenHash).Scan(&id, &purpose, &email, &expiresAt, &consumedAt, &revokedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return onboarding.ErrVerificationUnavailable
		}
		if err != nil {
			return err
		}
		if purpose != onboarding.PurposeVerification || consumedAt != nil || revokedAt != nil ||
			onboarding.Expired(in.Now, expiresAt) {
			return onboarding.ErrVerificationUnavailable
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1))`, email).Scan(&exists); err != nil {
			return err
		}
		if exists {
			return onboarding.ErrVerificationUnavailable
		}
		var user onboarding.VerifiedUser
		err = tx.QueryRow(ctx, `
			INSERT INTO users (email, display_name, role, password_hash, email_verified_at)
			VALUES ($1, $2, 'student', $3, $4)
			RETURNING id::text, email, display_name, role`,
			email, in.DisplayName, in.PasswordHash, in.Now.UTC()).Scan(
			&user.ID, &user.Email, &user.DisplayName, &user.Role)
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return onboarding.ErrVerificationUnavailable
			}
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO sessions (user_id, token_hash, csrf_token_hash, expires_at)
			VALUES ($1::uuid, $2, $3, $4)`,
			user.ID, in.Session.TokenHash, in.Session.CSRFHash, in.Session.ExpiresAt.UTC()); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			UPDATE onboarding_tokens
			SET consumed_at = $2, consumed_by = $3::uuid
			WHERE purpose = $1
			  AND lower(email) = lower($4)
			  AND consumed_at IS NULL
			  AND revoked_at IS NULL`, onboarding.PurposeVerification, in.Now.UTC(), user.ID, email); err != nil {
			return err
		}
		result = onboarding.VerificationResult{User: user, ExpiresAt: in.Session.ExpiresAt.UTC()}
		return nil
	})
	if err != nil {
		return onboarding.VerificationResult{}, err
	}
	return result, nil
}
