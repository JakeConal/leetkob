package mail

import (
	"bytes"
	"strings"
	"testing"
	"time"
)

func testCipher(t *testing.T, fill byte) *Cipher {
	t.Helper()
	key := bytes.Repeat([]byte{fill}, KeyBytes)
	cipher, err := NewCipher(key)
	if err != nil {
		t.Fatal(err)
	}
	return cipher
}

func TestCipherRoundTripAndTamper(t *testing.T) {
	cipher := testCipher(t, 7)
	keyID, nonce, sealed, err := cipher.Seal([]byte("synthetic message"))
	if err != nil {
		t.Fatal(err)
	}
	if keyID == "" || len(nonce) == 0 || len(sealed) == 0 {
		t.Fatal("seal must return key id, nonce and ciphertext")
	}
	opened, err := cipher.Open(keyID, nonce, sealed)
	if err != nil || string(opened) != "synthetic message" {
		t.Fatalf("open = %q, %v", opened, err)
	}
	sealed[len(sealed)-1] ^= 0xff
	if _, err := cipher.Open(keyID, nonce, sealed); err == nil {
		t.Fatal("tampered ciphertext must fail")
	}
	other := testCipher(t, 8)
	if _, err := other.Open(keyID, nonce, sealed); err == nil {
		t.Fatal("another key must fail")
	}
}

func TestCipherRejectsWrongKeySize(t *testing.T) {
	if _, err := NewCipher(make([]byte, 31)); err == nil {
		t.Fatal("31-byte key must fail")
	}
}

func TestMessagesKeepTokenInFragmentAndEscapeNames(t *testing.T) {
	expires := time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)
	token := strings.Repeat("A", 43)
	verification, err := VerificationMessage("https://leetkob.example", token, expires)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(verification.Text, "/onboarding/verify#token="+token) ||
		!strings.Contains(verification.HTML, "#token="+token) {
		t.Fatal("verification link must put the token in the URL fragment")
	}
	invitation, err := InvitationMessage(
		"https://leetkob.example", token, "<script>alert(1)</script>", expires,
	)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(invitation.HTML, "<script>") || !strings.Contains(invitation.HTML, "&lt;script&gt;") {
		t.Fatal("class names must be HTML-escaped")
	}
	if !strings.Contains(invitation.Text, "expires 3 Dec 2026") {
		t.Fatal("text variant must state the expiry")
	}
}
