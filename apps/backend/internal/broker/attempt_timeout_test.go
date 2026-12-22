package broker

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"testing/synctest"
	"time"
)

// Use a virtual clock and an injected transport. No provider traffic.
func TestStalledFirstAttemptLeavesTimeForOneRecovery(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		b, provider, _ := newTestBroker(t, func(cfg *Config) {
			cfg.Timeout = 90 * time.Second
			cfg.MinRequestInterval = 6500 * time.Millisecond
		})
		provider.respond = func(req *http.Request, _ string) (*http.Response, error) {
			if provider.count() == 1 {
				<-req.Context().Done()
				return nil, req.Context().Err()
			}
			return fakeProviderResponse(fixtureContent, 40, 15, true), nil
		}
		start := time.Now()
		got, err := b.Complete(context.Background(), issue(t, b, "run-1", "lab-1"), fixtureRequest())
		if err != nil || got.Content != fixtureContent || provider.count() != 2 {
			t.Fatalf("expected recovery after first stall, calls=%d err=%v", provider.count(), err)
		}
		attempts := b.Attempts()
		if len(attempts) != 2 || attempts[0].Outcome != "timeout" || attempts[1].Outcome != "completed" || b.RunSpentMicroUSD("run-1") != 4160+55 {
			t.Fatalf("lost attempt or charge: %+v, spent=%d", attempts, b.RunSpentMicroUSD("run-1"))
		}
		if duration := time.Since(start); duration != 35*time.Second+6500*time.Millisecond {
			t.Fatalf("first deadline and pacing: %v", duration)
		}
	})
}

func TestStalledRecoveryHonorsDeadlineAndLimits(t *testing.T) {
	for _, tc := range []struct {
		name     string
		calls    int
		cap      int64
		deadline time.Duration
		expected error
	}{
		{"shared deadline", 2, 10000, 90 * time.Second, ErrTimeout},
		{"short parent", 1, 10000, 10 * time.Second, ErrTimeout},
		{"no budget for retry", 1, 4160, 90 * time.Second, ErrBudgetExceeded},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				b, provider, _ := newTestBroker(t, func(cfg *Config) {
					cfg.Timeout = 90 * time.Second
					cfg.RunCapMicroUSD = tc.cap
					cfg.MinRequestInterval = 6500 * time.Millisecond
				})
				provider.respond = func(req *http.Request, _ string) (*http.Response, error) {
					<-req.Context().Done()
					return nil, req.Context().Err()
				}
				start := time.Now()
				ctx, cancel := context.WithTimeout(context.Background(), tc.deadline)
				defer cancel()
				_, err := b.Complete(ctx, issue(t, b, "run-1", "lab-1"), fixtureRequest())
				if !errors.Is(err, tc.expected) || time.Since(start) > tc.deadline || provider.count() != tc.calls ||
					b.RunSpentMicroUSD("run-1") != 4160*int64(tc.calls) || len(b.Attempts()) != tc.calls {
					t.Fatalf("err=%v elapsed=%v calls=%d spent=%d", err, time.Since(start), provider.count(), b.RunSpentMicroUSD("run-1"))
				}
			})
		})
	}
}

func TestEarlyTransportTimeoutDoesNotRetryInShortWindow(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return nil, context.DeadlineExceeded
	}
	_, err := b.Complete(context.Background(), issue(t, b, "run-1", "lab-1"), fixtureRequest())
	if !errors.Is(err, ErrTimeout) || provider.count() != 1 || b.RunSpentMicroUSD("run-1") != 4160 {
		t.Fatalf("short window: err=%v calls=%d spent=%d", err, provider.count(), b.RunSpentMicroUSD("run-1"))
	}
}
