package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/mail"
)

func TestLocalSenderCapturesOnePrivateMessageAcrossDeliveryRetries(t *testing.T) {
	inbox := t.TempDir()
	if err := os.Chmod(inbox, 0o700); err != nil {
		t.Fatal(err)
	}
	send, err := configureSender(inbox)
	if err != nil {
		t.Fatal(err)
	}
	message, err := mail.VerificationMessage("http://127.0.0.1:3000", "synthetic-token", time.Unix(10, 0))
	if err != nil {
		t.Fatal(err)
	}
	item := mail.OutboxItem{ID: "synthetic-outbox-id", Recipient: "student@example.test"}
	for range 2 {
		if err := send(item, message); err != nil {
			t.Fatal(err)
		}
	}
	entries, err := os.ReadDir(inbox)
	if err != nil || len(entries) != 1 {
		t.Fatalf("inbox has %d entries, err %v", len(entries), err)
	}
	info, err := entries[0].Info()
	if err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("expected a private message file, got %+v, err %v", info, err)
	}
	content, err := os.ReadFile(filepath.Join(inbox, entries[0].Name()))
	if err != nil || !strings.Contains(string(content), "/onboarding/verify#token=synthetic-token") {
		t.Fatal("inbox message omitted the verification link")
	}
}

func TestDatabaseURLFromEnvironmentOrMountedFile(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://synthetic@example.test/db")
	t.Setenv("DATABASE_URL_FILE", "")
	got, err := databaseURLFromEnv()
	if err != nil || got != "postgres://synthetic@example.test/db" {
		t.Fatalf("environment URL = %q, %v", got, err)
	}

	path := filepath.Join(t.TempDir(), "database-url")
	if err := os.WriteFile(path, []byte("postgres://file-synthetic@example.test/db\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DATABASE_URL", "")
	t.Setenv("DATABASE_URL_FILE", path)
	got, err = databaseURLFromEnv()
	if err != nil || got != "postgres://file-synthetic@example.test/db" {
		t.Fatalf("file URL = %q, %v", got, err)
	}
}

func TestDatabaseURLConfigurationFailsClosedWithoutLeakingContents(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://synthetic@example.test/db")
	t.Setenv("DATABASE_URL_FILE", "synthetic-private-path")
	if got, err := databaseURLFromEnv(); err == nil || got != "" || strings.Contains(err.Error(), "synthetic") {
		t.Fatalf("ambiguous URL = %q, %v", got, err)
	}

	t.Setenv("DATABASE_URL", "")
	t.Setenv("DATABASE_URL_FILE", filepath.Join(t.TempDir(), "missing"))
	if got, err := databaseURLFromEnv(); err == nil || got != "" || strings.Contains(err.Error(), "missing") {
		t.Fatalf("missing file = %q, %v", got, err)
	}
}
