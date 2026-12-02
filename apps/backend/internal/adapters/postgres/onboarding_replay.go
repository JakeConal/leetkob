package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

// FindOnboardingReplay loads one completed onboarding mutation response. Authorization
// is the caller's responsibility before calling this method.
func (s *Store) FindOnboardingReplay(ctx context.Context, actorID, operation, resource, key string) (onboarding.ReplayRecord, bool, error) {
	var record onboarding.ReplayRecord
	err := s.pool.QueryRow(ctx, `
		SELECT actor_user_id::text, operation, resource, idempotency_key,
		       request_fingerprint, status_code, response_body
		FROM replays
		WHERE actor_user_id = $1::uuid AND operation = $2 AND resource = $3
		  AND idempotency_key = $4`,
		actorID, operation, resource, key).Scan(
		&record.ActorID, &record.Operation, &record.Resource, &record.Key,
		&record.Fingerprint, &record.Status, &record.Body)
	if errors.Is(err, pgx.ErrNoRows) {
		return onboarding.ReplayRecord{}, false, nil
	}
	if err != nil {
		return onboarding.ReplayRecord{}, false, err
	}
	return record, true, nil
}

// SaveOnboardingReplay stores one successful response. A concurrent identical retry is
// harmless; a different fingerprint is surfaced by FindOnboardingReplay before mutation.
func (s *Store) SaveOnboardingReplay(ctx context.Context, record onboarding.ReplayRecord) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO replays (
			actor_user_id, operation, resource, idempotency_key,
			request_fingerprint, status_code, response_body
		) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb)
		ON CONFLICT (actor_user_id, operation, resource, idempotency_key) DO NOTHING`,
		record.ActorID, record.Operation, record.Resource, record.Key,
		record.Fingerprint, record.Status, string(record.Body))
	return err
}
