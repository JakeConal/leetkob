package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

var _ onboarding.AtomicReplayStore = (*Store)(nil)

// WithOnboardingReplay serializes concurrent requests sharing the same
// idempotency key and commits the mutation and replay record atomically.
func (s *Store) WithOnboardingReplay(
	ctx context.Context,
	actorID, operation, resource, key, fingerprint string,
	mutate func(ctx context.Context) (int, []byte, error),
) (onboarding.ReplayRecord, error) {
	var out onboarding.ReplayRecord
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if _, err := tx.pg.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, advisoryKey(actorID, operation, resource, key)); err != nil {
			return err
		}
		var record onboarding.ReplayRecord
		err := tx.QueryRow(ctx, `
			SELECT actor_user_id::text, operation, resource, idempotency_key,
			       request_fingerprint, status_code, response_body
			FROM replays
			WHERE actor_user_id = $1::uuid AND operation = $2 AND resource = $3
			  AND idempotency_key = $4
			FOR UPDATE`,
			actorID, operation, resource, key).Scan(
			&record.ActorID, &record.Operation, &record.Resource, &record.Key,
			&record.Fingerprint, &record.Status, &record.Body)
		if err == nil {
			if record.Fingerprint != fingerprint {
				return onboarding.ErrReplayMismatch
			}
			out = record
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		status, payload, err := mutate(withTx(ctx, tx))
		if err != nil {
			return err
		}
		record = onboarding.ReplayRecord{
			ActorID: actorID, Operation: operation, Resource: resource, Key: key,
			Fingerprint: fingerprint, Status: status, Body: payload,
		}
		if err := tx.Exec(ctx, `
			INSERT INTO replays (
				actor_user_id, operation, resource, idempotency_key,
				request_fingerprint, status_code, response_body
			) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb)`,
			record.ActorID, record.Operation, record.Resource, record.Key,
			record.Fingerprint, record.Status, string(record.Body)); err != nil {
			return err
		}
		out = record
		return nil
	})
	return out, err
}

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
