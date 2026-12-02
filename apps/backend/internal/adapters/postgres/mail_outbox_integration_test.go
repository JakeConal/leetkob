package postgres

import (
	"context"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/mail"
)

func TestOutboxClaimAndFenceSettlement(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	var outboxID string
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.QueryRow(ctx, `
			INSERT INTO email_outbox (category, recipient, key_id, nonce, ciphertext, max_attempts, next_attempt_at)
			VALUES ('account-verification', 'synthetic@example.test', 'synthetic-key',
			        'synthetic-nonce', 'synthetic-ciphertext', 2, $1)
			RETURNING id::text`, now).Scan(&outboxID)
	}); err != nil {
		t.Fatal(err)
	}
	first, ok, err := store.ClaimOutbox(ctx, "worker-a", now, now.Add(time.Minute))
	if err != nil || !ok || first.ID != outboxID || first.Attempts != 1 || first.Fence != 1 {
		t.Fatalf("claim = %+v %v %v", first, ok, err)
	}
	settled, err := store.SettleOutbox(ctx, first, "retryable", nil, "smtp-connect", now)
	if err != nil || !settled {
		t.Fatalf("settle retryable = %v %v", settled, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM email_outbox WHERE id = $1 AND state = 'queued'`, outboxID); got != 1 {
		t.Fatal("retryable settlement did not queue the message")
	}
	if _, ok, _ := store.ClaimOutbox(ctx, "worker-a", now, now.Add(time.Minute)); ok {
		t.Fatal("message must wait for its backoff")
	}
	second, ok, err := store.ClaimOutbox(ctx, "worker-b", now.Add(time.Second), now.Add(time.Minute))
	if err != nil || !ok || second.Fence != 2 || second.Attempts != 2 {
		t.Fatalf("second claim = %+v %v %v", second, ok, err)
	}
	if settled, err := store.SettleOutbox(ctx, first, "accepted", nil, "", now); err != nil || settled {
		t.Fatalf("stale fence = %v %v", settled, err)
	}
	if settled, err := store.SettleOutbox(ctx, second, "retryable", nil, "smtp-connect", now.Add(time.Second)); err != nil || !settled {
		t.Fatalf("terminal settle = %v %v", settled, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM email_outbox WHERE id = $1 AND state = 'failed'`, outboxID); got != 1 {
		t.Fatal("retry budget exhaustion did not fail the message")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM email_delivery_attempts WHERE outbox_id = $1`, outboxID); got != 2 {
		t.Fatalf("delivery attempts = %d, want 2", got)
	}
}

func TestOutboxReclaimsExpiredLease(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO email_outbox (category, recipient, key_id, nonce, ciphertext, state,
			                          lease_owner, lease_expires_at, attempts)
			VALUES ('class-invitation', 'synthetic@example.test', 'synthetic-key',
			        'synthetic-nonce', 'synthetic-ciphertext', 'sending',
			        'dead-worker', $1, 1)`, now.Add(-time.Minute))
	}); err != nil {
		t.Fatal(err)
	}
	claimed, ok, err := store.ClaimOutbox(ctx, "new-worker", now, now.Add(time.Minute))
	if err != nil || !ok || claimed.Fence != 1 || claimed.Attempts != 2 {
		t.Fatalf("reclaim = %+v %v %v", claimed, ok, err)
	}
}

var _ mail.OutboxStore = (*Store)(nil)
