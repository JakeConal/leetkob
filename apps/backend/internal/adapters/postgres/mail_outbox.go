package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/mail"
)

var _ mail.OutboxStore = (*Store)(nil)

// ClaimOutbox leases one eligible message with a fenced attempt. Expired
// leases become eligible again up to max_attempts; expired leases that have
// already exhausted max_attempts transition to failed.
func (s *Store) ClaimOutbox(ctx context.Context, owner string, now, lease time.Time) (mail.OutboxItem, bool, error) {
	var item mail.OutboxItem
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `
			UPDATE email_outbox
			SET state = 'failed',
			    lease_owner = NULL,
			    lease_expires_at = NULL,
			    last_error_code = 'lease-expired',
			    updated_at = $1
			WHERE id IN (
				SELECT id FROM email_outbox
				WHERE state = 'sending'
				  AND lease_expires_at < $1
				  AND attempts >= max_attempts
				FOR UPDATE SKIP LOCKED
			)`, now.UTC()); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `
			WITH candidate AS (
				SELECT id FROM email_outbox
				WHERE attempts < max_attempts
				  AND (
					(state = 'queued' AND next_attempt_at <= $1)
					OR (state = 'sending' AND lease_expires_at < $1)
				  )
				ORDER BY next_attempt_at, created_at
				FOR UPDATE SKIP LOCKED
				LIMIT 1
			)
			UPDATE email_outbox o
			SET state = 'sending',
			    attempts = o.attempts + 1,
			    fence = o.fence + 1,
			    lease_owner = $2,
			    lease_expires_at = $3,
			    updated_at = $1
			FROM candidate c
			WHERE o.id = c.id
			RETURNING o.id::text, o.category, o.recipient, o.key_id, o.nonce,
			          o.ciphertext, o.attempts, o.max_attempts, o.fence`,
			now.UTC(), owner, lease.UTC()).Scan(
			&item.ID, &item.Category, &item.Recipient, &item.KeyID, &item.Nonce,
			&item.Ciphertext, &item.Attempts, &item.MaxAttempts, &item.Fence)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	if err != nil || item.ID == "" {
		return mail.OutboxItem{}, false, err
	}
	return item, true, nil
}

// SettleOutbox records the attempt and settles only the current fence.
func (s *Store) SettleOutbox(ctx context.Context, item mail.OutboxItem, outcome string, smtpStatus *int, errorCode string, now time.Time) (bool, error) {
	settled := false
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		state := "failed"
		var next *time.Time
		switch outcome {
		case "accepted":
			state = "accepted"
		case "retryable":
			retryState, retryAt := mail.Retry(item.Attempts, item.MaxAttempts, now.UTC())
			state = retryState
			if state == "queued" {
				next = &retryAt
			}
		case "failed":
			state = "failed"
		default:
			return errors.New("mail: unknown settlement outcome")
		}
		var acceptedAt *time.Time
		if state == "accepted" {
			acceptedAt = &now
		}
		command, err := tx.pg.Exec(ctx, `
			UPDATE email_outbox
			SET state = $4, next_attempt_at = COALESCE($5, next_attempt_at),
			    lease_owner = NULL, lease_expires_at = NULL,
			    last_error_code = $6, accepted_at = $7, updated_at = $3
			WHERE id = $1::uuid AND fence = $2 AND state = 'sending'`,
			item.ID, item.Fence, now.UTC(), state, next, nullIfEmpty(errorCode), acceptedAt)
		if err != nil {
			return err
		}
		if command.RowsAffected() != 1 {
			return nil
		}
		settled = true
		if err := tx.Exec(ctx, `
			INSERT INTO email_delivery_attempts (
				outbox_id, attempt, fence, started_at, finished_at, outcome, smtp_status, error_code
			) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
			item.ID, item.Attempts, item.Fence, now.UTC(), now.UTC(),
			attemptOutcome(state, outcome), smtpStatus, nullIfEmpty(errorCode)); err != nil {
			if isIdempotencyUnique(err) {
				return nil
			}
			return err
		}
		return nil
	})
	return settled, err
}

func attemptOutcome(state, requested string) string {
	if requested == "accepted" {
		return "accepted"
	}
	if state == "failed" {
		return "failed"
	}
	return "retryable"
}

func nullIfEmpty(value string) any {
	if value == "" {
		return nil
	}
	return value
}
