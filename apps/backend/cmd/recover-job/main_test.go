package main

import (
	"bytes"
	"strings"
	"testing"
)

func TestRecoverJobRequiresDatabaseURLAndFlags(t *testing.T) {
	var out bytes.Buffer
	err := run([]string{"-submission-id", "not-a-uuid"}, func(string) string { return "" }, &out)
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("err = %v, want DATABASE_URL error", err)
	}
	err = run([]string{"extra"}, func(string) string { return "postgres://example.invalid/db" }, &out)
	if err == nil || !strings.Contains(err.Error(), "positional") {
		t.Fatalf("err = %v, want positional error", err)
	}
}
