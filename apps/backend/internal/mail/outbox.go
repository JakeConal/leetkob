package mail

import (
	"context"
	"time"
)

// OutboxItem is one claimed, encrypted message. It contains no raw token:
// the link is inside the ciphertext.
type OutboxItem struct {
	ID          string
	Category    string
	Recipient   string
	KeyID       string
	Nonce       []byte
	Ciphertext  []byte
	Attempts    int
	MaxAttempts int
	Fence       int64
}

// OutboxStore is the dispatcher's narrow database boundary.
type OutboxStore interface {
	ClaimOutbox(ctx context.Context, owner string, now, lease time.Time) (OutboxItem, bool, error)
	SettleOutbox(ctx context.Context, item OutboxItem, outcome string, smtpStatus *int, errorCode string, now time.Time) (bool, error)
}

// Retry decides the next state for one failed attempt. A stale fence is
// refused by the store, not here.
func Retry(attempts, maxAttempts int, now time.Time) (state string, next time.Time) {
	if outcomeFailed(attempts, maxAttempts) {
		return "failed", time.Time{}
	}
	delay := time.Second
	for i := 1; i < attempts && delay < time.Hour; i++ {
		delay *= 2
	}
	if delay > time.Hour {
		delay = time.Hour
	}
	return "queued", now.Add(delay)
}

func outcomeFailed(attempts, maxAttempts int) bool {
	return attempts >= maxAttempts
}

// Backoff is exposed for tests and logs.
func Backoff(attempts int) time.Duration {
	_, next := Retry(attempts, 100, time.Unix(0, 0))
	return next.Sub(time.Unix(0, 0))
}
