// Package onboarding holds the pure rules for verified student registration,
// class invitations and TA-assignment eligibility. It does not import HTTP,
// PostgreSQL, mail transport or sessions; callers inject clocks and stores.
package onboarding

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Token purposes are bound to the link that carries them.
const (
	PurposeVerification = "account-verification"
	PurposeInvitation   = "class-invitation"
)

// Lifetimes and limits are the approved contract values.
const (
	VerificationTTL = 24 * time.Hour
	InvitationTTL   = 7 * 24 * time.Hour
	ClassCapacity   = 100
)

// Invitation states are computed from stored timestamps at read time.
const (
	InvitationPending  = "pending"
	InvitationAccepted = "accepted"
	InvitationRevoked  = "revoked"
	InvitationExpired  = "expired"
)

// Password policy errors. Callers map them to the documented 400 problem.
var (
	ErrEmailInvalid    = errors.New("onboarding: email is not valid")
	ErrDisplayInvalid  = errors.New("onboarding: display name is not valid")
	ErrPasswordLength  = errors.New("onboarding: password length is not acceptable")
	ErrPasswordEmail   = errors.New("onboarding: password must not equal the email")
	ErrPasswordTooLong = errors.New("onboarding: password is too long")
	ErrTokenInvalid    = errors.New("onboarding: token is not valid")
)

// Token is one generated link secret and the digest stored in the database.
// The raw Secret is returned to the caller once and is never persisted.
type Token struct {
	Secret string
	Hash   []byte
}

// NewToken draws 32 random bytes and returns a 43-character base64url secret
// with its SHA-256 digest.
func NewToken() (Token, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return Token{}, err
	}
	secret := base64.RawURLEncoding.EncodeToString(raw)
	return Token{Secret: secret, Hash: HashToken(secret)}, nil
}

// HashToken is the digest stored for a presented onboarding link.
func HashToken(secret string) []byte {
	sum := sha256.Sum256([]byte(secret))
	hash := make([]byte, sha256.Size)
	copy(hash, sum[:])
	return hash
}

// ValidToken reports whether a presented secret has the documented shape.
func ValidToken(secret string) bool {
	if len(secret) != 43 {
		return false
	}
	for _, char := range secret {
		if !(char >= 'A' && char <= 'Z') &&
			!(char >= 'a' && char <= 'z') &&
			!(char >= '0' && char <= '9') &&
			char != '-' && char != '_' {
			return false
		}
	}
	return true
}

// NormalizeEmail trims surrounding whitespace, lowercases ASCII letters and
// validates a bounded addr-spec. It never collapses plus tags or aliases.
func NormalizeEmail(raw string) (string, error) {
	email := strings.ToLower(strings.TrimSpace(raw))
	if len(email) < 3 || len(email) > 254 {
		return "", ErrEmailInvalid
	}
	if strings.Count(email, "@") != 1 {
		return "", ErrEmailInvalid
	}
	local, domain, _ := strings.Cut(email, "@")
	if local == "" || len(local) > 64 || domain == "" || len(domain) > 253 {
		return "", ErrEmailInvalid
	}
	if strings.HasPrefix(local, ".") || strings.HasSuffix(local, ".") || strings.Contains(local, "..") {
		return "", ErrEmailInvalid
	}
	for _, char := range email {
		if char <= 0x20 || char == 0x7f || unicode.IsControl(char) || unicode.IsSpace(char) {
			return "", ErrEmailInvalid
		}
	}
	if strings.HasPrefix(domain, ".") || strings.HasSuffix(domain, ".") || strings.Contains(domain, "..") {
		return "", ErrEmailInvalid
	}
	if !strings.Contains(domain, ".") {
		return "", ErrEmailInvalid
	}
	for _, label := range strings.Split(domain, ".") {
		if label == "" || len(label) > 63 || strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return "", ErrEmailInvalid
		}
		for _, char := range label {
			if !(char >= 'a' && char <= 'z') && !(char >= '0' && char <= '9') && char != '-' {
				return "", ErrEmailInvalid
			}
		}
	}
	return email, nil
}

// ValidDisplayName trims and bounds a display name and rejects control
// characters. The caller stores the trimmed value.
func ValidDisplayName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	count := utf8.RuneCountInString(name)
	if count < 1 || count > 100 {
		return "", ErrDisplayInvalid
	}
	for _, char := range name {
		if unicode.IsControl(char) {
			return "", ErrDisplayInvalid
		}
	}
	return name, nil
}

// ValidatePassword applies the documented password policy. It counts Unicode
// code points for the visible range and bounds the encoded size separately.
func ValidatePassword(email, password string) error {
	if err := ValidatePasswordShape(password); err != nil {
		return err
	}
	if strings.EqualFold(strings.TrimSpace(email), strings.TrimSpace(password)) {
		return ErrPasswordEmail
	}
	return nil
}

// ValidatePasswordShape checks only the password's own bounds, before a token
// lookup can reveal the account email.
func ValidatePasswordShape(password string) error {
	count := utf8.RuneCountInString(password)
	if count < 12 || count > 128 {
		return ErrPasswordLength
	}
	if len(password) > 512 {
		return ErrPasswordTooLong
	}
	return nil
}

// InvitationStatus computes the read-time state. Accepted wins over revoked
// so a consumed link cannot be presented as merely revoked.
func InvitationStatus(now, expiresAt time.Time, consumedAt, revokedAt *time.Time) string {
	switch {
	case consumedAt != nil:
		return InvitationAccepted
	case revokedAt != nil:
		return InvitationRevoked
	case !now.Before(expiresAt.UTC()):
		return InvitationExpired
	default:
		return InvitationPending
	}
}

// Expired reports whether now is at or after the token expiry instant.
func Expired(now, expiresAt time.Time) bool {
	return !now.UTC().Before(expiresAt.UTC())
}
