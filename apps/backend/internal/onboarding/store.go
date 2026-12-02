package onboarding

import (
	"context"
	"errors"
	"time"
)

// ErrVerificationUnavailable is the single safe result for an unknown,
// expired, consumed, revoked, cross-purpose or already-account token.
var ErrVerificationUnavailable = errors.New("onboarding: verification is unavailable")

// Sealer encrypts one outbox payload and returns the key ID, nonce and
// ciphertext. The trusted mail cipher implements this.
type Sealer interface {
	Seal(plaintext []byte) (keyID string, nonce, ciphertext []byte, err error)
}

// OutboxMessage is the encrypted payload written in the same transaction as
// its challenge or invitation. It never contains a raw token.
type OutboxMessage struct {
	Category   string
	Recipient  string
	KeyID      string
	Nonce      []byte
	Ciphertext []byte
}

// SessionInsert is the opaque session written with a verified account.
type SessionInsert struct {
	TokenHash []byte
	CSRFHash  []byte
	ExpiresAt time.Time
}

// CreateVerificationInput is one registration or resend request.
type CreateVerificationInput struct {
	Email     string
	TokenHash []byte
	ExpiresAt time.Time
	Now       time.Time
	Message   OutboxMessage
}

// CreatedVerification reports whether an account already used the email.
// It changes no public response.
type CreatedVerification struct {
	AccountExists bool
}

// CompleteVerificationInput finishes an email-first registration.
type CompleteVerificationInput struct {
	TokenHash    []byte
	PasswordHash string
	DisplayName  string
	Session      SessionInsert
	Now          time.Time
}

// VerifiedUser is the safe account projection returned after completion.
type VerifiedUser struct {
	ID          string
	Email       string
	DisplayName string
	Role        string
}

// VerificationResult is the verified account and its session expiry.
type VerificationResult struct {
	User      VerifiedUser
	ExpiresAt time.Time
}

// Store is the durable onboarding boundary. Implementations own transactions,
// locks and idempotent replay; callers never see raw tokens.
type Store interface {
	CreateVerification(ctx context.Context, in CreateVerificationInput) (CreatedVerification, error)
	VerificationEmail(ctx context.Context, tokenHash []byte, now time.Time) (string, bool, error)
	CompleteVerification(ctx context.Context, in CompleteVerificationInput) (VerificationResult, error)
	TakeRateLimit(ctx context.Context, bucket, subject string, windowStart time.Time) (int, error)
}
