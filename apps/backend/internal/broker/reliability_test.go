package broker

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestRetriesShareOneProviderDeadline(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.Timeout = 50 * time.Millisecond
		cfg.RunCapMicroUSD = 100_000
		cfg.LabCapMicroUSD = 100_000
	})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusTooManyRequests,
			Header:     http.Header{"Retry-After": []string{"1"}},
			Body:       io.NopCloser(strings.NewReader("")),
		}, nil
	}
	started := time.Now()
	_, err := b.Complete(context.Background(), issue(t, b, "run-1", "lab-1"), fixtureRequest())
	if err == nil {
		t.Fatal("rate-limited provider unexpectedly succeeded")
	}
	if elapsed := time.Since(started); elapsed > 500*time.Millisecond {
		t.Fatalf("retry backoff escaped the 50ms total deadline: %v", elapsed)
	}
	if provider.count() != 1 || b.RunCalls("run-1") != 1 || len(b.Attempts()) != 1 {
		t.Fatalf("dispatch after deadline: provider=%d ledger=%d provenance=%d",
			provider.count(), b.RunCalls("run-1"), len(b.Attempts()))
	}
	if b.RunSpentMicroUSD("run-1") != 4160 {
		t.Fatalf("uncertain usage hold lost: %d", b.RunSpentMicroUSD("run-1"))
	}
	if !errors.Is(err, ErrTimeout) {
		t.Fatalf("err = %v, want timeout", err)
	}
}

func TestRetryStopsAtCallCeilingWithoutAnotherDispatch(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.Timeout = 3 * time.Second
		cfg.MaxCallsPerRun = 1
	})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusTooManyRequests, Header: make(http.Header),
			Body: io.NopCloser(strings.NewReader("")),
		}, nil
	}
	_, err := b.Complete(context.Background(), issue(t, b, "run-1", "lab-1"), fixtureRequest())
	if !errors.Is(err, ErrCallCeiling) || provider.count() != 1 || b.RunCalls("run-1") != 1 {
		t.Fatalf("err=%v provider=%d ledger=%d", err, provider.count(), b.RunCalls("run-1"))
	}
}

func TestRetryStopsAtSpendingCeilingWithoutReleasingUnknownUsage(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.Timeout = 3 * time.Second
		cfg.RunCapMicroUSD = 4160
		cfg.LabCapMicroUSD = 4160
	})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusServiceUnavailable, Header: make(http.Header),
			Body: io.NopCloser(strings.NewReader("")),
		}, nil
	}
	_, err := b.Complete(context.Background(), issue(t, b, "run-1", "lab-1"), fixtureRequest())
	if !errors.Is(err, ErrBudgetExceeded) || provider.count() != 1 ||
		b.RunSpentMicroUSD("run-1") != 4160 || b.LabSpentMicroUSD("lab-1") != 4160 {
		t.Fatalf("err=%v provider=%d run=%d lab=%d",
			err, provider.count(), b.RunSpentMicroUSD("run-1"), b.LabSpentMicroUSD("lab-1"))
	}
}

func TestTransientRetriesAreFiniteAndEveryAttemptKeepsItsHold(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.Timeout = 10 * time.Second
		cfg.RunCapMicroUSD = 100_000
		cfg.LabCapMicroUSD = 100_000
	})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusBadGateway,
			Header:     http.Header{"Retry-After": []string{"1"}},
			Body:       io.NopCloser(strings.NewReader("")),
		}, nil
	}
	_, err := b.Complete(context.Background(), issue(t, b, "run-1", "lab-1"), fixtureRequest())
	// One initial attempt plus four retries, each reserving the fixture's
	// independent conservative price of 4096 + 64 micro-USD.
	if !errors.Is(err, ErrProvider) || provider.count() != 5 ||
		b.RunCalls("run-1") != 5 || len(b.Attempts()) != 5 ||
		b.RunSpentMicroUSD("run-1") != 20_800 {
		t.Fatalf("err=%v provider=%d ledger=%d provenance=%d spend=%d",
			err, provider.count(), b.RunCalls("run-1"), len(b.Attempts()), b.RunSpentMicroUSD("run-1"))
	}
}
