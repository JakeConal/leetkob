package onboarding

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestNormalizeEmail(t *testing.T) {
	valid := map[string]string{
		" Student@Example.TEST ": "student@example.test",
		"a+b@sub.example.test":   "a+b@sub.example.test",
		"x@y.co":                 "x@y.co",
	}
	for raw, want := range valid {
		got, err := NormalizeEmail(raw)
		if err != nil || got != want {
			t.Fatalf("NormalizeEmail(%q) = %q, %v; want %q", raw, got, err, want)
		}
	}
	invalid := []string{
		"", "a@b", "a@@b", "a b@example.test", ".a@example.test",
		"a..b@example.test", "a@-b.test", "a@b-.test", "a@b..test",
		"a@b.test.", "@example.test", "a@", "a@b_c.test",
		"a\x00@example.test", strings.Repeat("a", 250) + "@b.test",
	}
	for _, raw := range invalid {
		if got, err := NormalizeEmail(raw); !errors.Is(err, ErrEmailInvalid) || got != "" {
			t.Fatalf("NormalizeEmail(%q) = %q, %v; want invalid", raw, got, err)
		}
	}
	if got, _ := NormalizeEmail(strings.Repeat("a", 64) + "@" + strings.Repeat("b", 60) + ".test"); len(got) > 254 {
		t.Fatal("normalization must bound the total address")
	}
}

func TestValidatePassword(t *testing.T) {
	email := "student@example.test"
	if err := ValidatePassword(email, "elevenchars"); !errors.Is(err, ErrPasswordLength) {
		t.Fatalf("11 characters = %v, want length error", err)
	}
	if err := ValidatePassword(email, "twelve-chars"); err != nil {
		t.Fatalf("12 characters = %v", err)
	}
	if err := ValidatePassword(email, strings.Repeat("p", 128)); err != nil {
		t.Fatalf("128 characters = %v", err)
	}
	if err := ValidatePassword(email, strings.Repeat("p", 129)); !errors.Is(err, ErrPasswordLength) {
		t.Fatalf("129 characters = %v, want length error", err)
	}
	if err := ValidatePassword("student@example.test", "STUDENT@example.test"); !errors.Is(err, ErrPasswordEmail) {
		t.Fatalf("email-equal password = %v", err)
	}
	if err := ValidatePassword(email, strings.Repeat("界", 129)); !errors.Is(err, ErrPasswordLength) {
		t.Fatalf("129 multibyte characters = %v, want length error", err)
	}
	if err := ValidatePassword(email, strings.Repeat("界", 128)); err != nil {
		t.Fatalf("128 multibyte characters = %v", err)
	}
	if err := ValidatePassword(email, strings.Repeat("\U00010348", 128)); err != nil {
		t.Fatalf("128 four-byte characters (512 bytes) = %v", err)
	}
}

func TestValidDisplayName(t *testing.T) {
	if got, err := ValidDisplayName("  Synthetic Student  "); err != nil || got != "Synthetic Student" {
		t.Fatalf("display name = %q, %v", got, err)
	}
	for _, raw := range []string{"", " ", strings.Repeat("a", 101), "bad\x00name", "line\nbreak"} {
		if _, err := ValidDisplayName(raw); !errors.Is(err, ErrDisplayInvalid) {
			t.Fatalf("ValidDisplayName(%q) = %v, want invalid", raw, err)
		}
	}
	if _, err := ValidDisplayName(strings.Repeat("界", 100)); err != nil {
		t.Fatalf("100 runes = %v", err)
	}
}

func TestTokensAreSyntheticDigestsAndShapeBound(t *testing.T) {
	first, err := NewToken()
	if err != nil {
		t.Fatal(err)
	}
	second, err := NewToken()
	if err != nil {
		t.Fatal(err)
	}
	if !ValidToken(first.Secret) || !ValidToken(second.Secret) {
		t.Fatalf("generated tokens do not match the documented shape: %q %q", first.Secret, second.Secret)
	}
	if first.Secret == second.Secret || string(first.Hash) == string(second.Hash) {
		t.Fatal("two generated tokens must differ")
	}
	if string(HashToken(first.Secret)) != string(first.Hash) {
		t.Fatal("token digest must be stable")
	}
	if strings.Contains(string(first.Hash), first.Secret) {
		t.Fatal("stored digest must not contain the raw token")
	}
	for _, raw := range []string{
		"", strings.Repeat("A", 42), strings.Repeat("A", 44),
		strings.Repeat("A", 42) + " ", strings.Repeat("A", 42) + "!",
	} {
		if ValidToken(raw) {
			t.Fatalf("ValidToken(%q) = true, want false", raw)
		}
	}
}

func TestInvitationStatusPrecedenceAndBoundary(t *testing.T) {
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	expires := now.Add(time.Hour)
	consumed := now.Add(-time.Minute)
	revoked := now.Add(-time.Minute)
	cases := []struct {
		name     string
		now      time.Time
		consumed *time.Time
		revoked  *time.Time
		want     string
	}{
		{"pending", now, nil, nil, InvitationPending},
		{"expires exactly now", expires, nil, nil, InvitationExpired},
		{"expires a nanosecond later", expires.Add(-time.Nanosecond), nil, nil, InvitationPending},
		{"revoked", now, nil, &revoked, InvitationRevoked},
		{"accepted wins over revoked", now, &consumed, &revoked, InvitationAccepted},
		{"expired and revoked", now.Add(2 * time.Hour), nil, &revoked, InvitationRevoked},
	}
	for _, tc := range cases {
		got := InvitationStatus(tc.now, expires, tc.consumed, tc.revoked)
		if got != tc.want {
			t.Fatalf("%s: status = %q, want %q", tc.name, got, tc.want)
		}
	}
	if ClassCapacity != 100 {
		t.Fatalf("class capacity = %d, want 100", ClassCapacity)
	}
	if VerificationTTL != 24*time.Hour || InvitationTTL != 7*24*time.Hour {
		t.Fatal("token lifetimes changed without a contract update")
	}
}
