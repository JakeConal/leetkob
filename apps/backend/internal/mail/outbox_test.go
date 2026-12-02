package mail

import (
	"strings"
	"testing"
	"time"
)

func TestRetryBacksOffAndTerminates(t *testing.T) {
	now := time.Unix(1000, 0).UTC()
	for attempts, want := range map[int]time.Duration{1: time.Second, 2: 2 * time.Second, 3: 4 * time.Second} {
		state, next := Retry(attempts, 8, now)
		if state != "queued" || next.Sub(now) != want {
			t.Fatalf("attempt %d = %s %s", attempts, state, next.Sub(now))
		}
	}
	if state, _ := Retry(8, 8, now); state != "failed" {
		t.Fatalf("exhausted state = %s", state)
	}
	if Backoff(20) > time.Hour {
		t.Fatal("backoff must be capped")
	}
}

func TestSMTPConfigRequiresTLSInputsAndBuildsMultipart(t *testing.T) {
	if _, err := NewSMTP(SMTPConfig{Host: "", Port: 587, From: "a@example.test"}); err == nil {
		t.Fatal("missing host must fail")
	}
	if _, err := NewSMTP(SMTPConfig{Host: "smtp.example.test", Port: 587, From: "a@example.test\r\nBcc: x@example.test"}); err == nil {
		t.Fatal("header injection must fail")
	}
	if _, err := NewSMTP(SMTPConfig{Host: "smtp.example.test", Port: 587, From: "a@example.test"}); err != nil {
		t.Fatal(err)
	}
	message := Message{Subject: "Synthetic subject", Text: "plain body", HTML: "<p>html body</p>"}
	raw, err := buildRFC822("from@example.test", "to@example.test", message)
	if err != nil {
		t.Fatal(err)
	}
	for _, needle := range []string{"multipart/alternative", "text/plain", "text/html", "plain body", "<p>html body</p>"} {
		if !strings.Contains(string(raw), needle) {
			t.Fatalf("message missing %q", needle)
		}
	}
	if _, err := buildRFC822("from@example.test", "to@example.test", Message{Subject: "bad\r\nsubject"}); err == nil {
		t.Fatal("subject injection must fail")
	}
}
