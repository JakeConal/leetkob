package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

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
