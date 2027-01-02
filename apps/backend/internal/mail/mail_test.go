package mail

import (
	"bytes"
	"encoding/base64"
	"os"
	"path/filepath"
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

func TestLoadKeyFileAcceptsRawWithWhitespaceAndBase64URL(t *testing.T) {
	raw := make([]byte, KeyBytes)
	raw[0] = '\n'
	raw[KeyBytes-1] = ' '
	for i := 1; i < KeyBytes-1; i++ {
		raw[i] = byte(i)
	}
	dir := t.TempDir()
	rawPath := filepath.Join(dir, "raw.key")
	if err := os.WriteFile(rawPath, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	stdPath := filepath.Join(dir, "std.key")
	if err := os.WriteFile(stdPath, []byte(base64.StdEncoding.EncodeToString(raw)+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	urlPath := filepath.Join(dir, "url.key")
	if err := os.WriteFile(urlPath, []byte(base64.RawURLEncoding.EncodeToString(raw)+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	cRaw, err := LoadKeyFile(rawPath)
	if err != nil {
		t.Fatalf("raw key failed: %v", err)
	}
	cStd, err := LoadKeyFile(stdPath)
	if err != nil {
		t.Fatalf("std base64 key failed: %v", err)
	}
	cURL, err := LoadKeyFile(urlPath)
	if err != nil {
		t.Fatalf("base64url key failed: %v", err)
	}
	if cRaw.KeyID() != cStd.KeyID() || cRaw.KeyID() != cURL.KeyID() {
		t.Fatalf("key IDs diverged: raw=%s std=%s url=%s", cRaw.KeyID(), cStd.KeyID(), cURL.KeyID())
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
	multiline, err := InvitationMessage("https://leetkob.example", token, "CS101\r\nBcc: evil@example.test", expires)
	if err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(multiline.Subject, "\r\n") {
		t.Fatalf("subject still contains CR/LF: %q", multiline.Subject)
	}
}
