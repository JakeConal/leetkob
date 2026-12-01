package broker

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestProviderDispatchesArePacedAcrossConcurrentCandidates(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.MinRequestInterval = 30 * time.Millisecond
		cfg.RateLimitCooldown = time.Nanosecond
	})
	var mu sync.Mutex
	var starts []time.Time
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		mu.Lock()
		starts = append(starts, time.Now())
		mu.Unlock()
		return fakeProviderResponse(fixtureContent, 40, 15, true), nil
	}
	token := issue(t, b, "run-1", "lab-1")
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			_, err := b.Complete(ctx, token, fixtureRequest())
			results <- err
		}()
	}
	for i := 0; i < 2; i++ {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	mu.Lock()
	defer mu.Unlock()
	if len(starts) != 2 || starts[1].Sub(starts[0]) < 30*time.Millisecond {
		t.Fatalf("provider dispatches were not paced: %v", starts)
	}
	if b.RunCalls("run-1") != 2 || b.RunSpentMicroUSD("run-1") != 110 {
		t.Fatalf("calls=%d spend=%d", b.RunCalls("run-1"), b.RunSpentMicroUSD("run-1"))
	}
}

func TestRateLimitCooldownSurvivesCanceledRequest(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.MinRequestInterval = time.Nanosecond
		cfg.RateLimitCooldown = 80 * time.Millisecond
	})
	var starts []time.Time
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		starts = append(starts, time.Now())
		if len(starts) == 1 {
			return &http.Response{
				StatusCode: http.StatusTooManyRequests, Header: make(http.Header),
				Body: io.NopCloser(strings.NewReader("")),
			}, nil
		}
		return fakeProviderResponse(fixtureContent, 40, 15, true), nil
	}
	token := issue(t, b, "run-1", "lab-1")
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if _, err := b.Complete(ctx, token, fixtureRequest()); !errors.Is(err, ErrTimeout) {
		t.Fatalf("first request = %v, want timeout during cooldown", err)
	}
	if _, err := b.Complete(context.Background(), token, fixtureRequest()); err != nil {
		t.Fatal(err)
	}
	if len(starts) != 2 || starts[1].Sub(starts[0]) < 80*time.Millisecond {
		t.Fatalf("new request bypassed shared provider cooldown: %v", starts)
	}
	if b.RunCalls("run-1") != 2 || b.RunSpentMicroUSD("run-1") != 4215 {
		t.Fatalf("holds lost or phantom dispatch: calls=%d spend=%d", b.RunCalls("run-1"), b.RunSpentMicroUSD("run-1"))
	}
}

func TestCanceledPacingWaitDoesNotReserveOrDispatch(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	started, finish := make(chan struct{}), make(chan struct{})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		if provider.count() == 1 {
			close(started)
			<-finish
		}
		return fakeProviderResponse(fixtureContent, 40, 15, true), nil
	}
	token := issue(t, b, "run-1", "lab-1")
	result := make(chan error, 1)
	go func() {
		_, err := b.Complete(context.Background(), token, fixtureRequest())
		result <- err
	}()
	<-started
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	// Timing out while waiting for an in-flight provider attempt must not
	// reserve a call or spend hold for a request that never dispatches.
	_, err := b.Complete(ctx, token, fixtureRequest())
	calls, physical := b.RunCalls("run-1"), provider.count()
	close(finish)
	if firstErr := <-result; firstErr != nil {
		t.Fatal(firstErr)
	}
	if !errors.Is(err, ErrTimeout) || calls != 1 || physical != 1 {
		t.Fatalf("err=%v ledger=%d provider=%d", err, calls, physical)
	}
}

func TestLongerRetryAfterIsSharedWithoutAnotherReservation(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.MinRequestInterval = time.Nanosecond
		cfg.RateLimitCooldown = 20 * time.Millisecond
	})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusTooManyRequests,
			Header:     http.Header{"Retry-After": []string{"1"}},
			Body:       io.NopCloser(strings.NewReader("")),
		}, nil
	}
	token := issue(t, b, "run-1", "lab-1")
	firstCtx, firstCancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer firstCancel()
	_, firstErr := b.Complete(firstCtx, token, fixtureRequest())
	secondCtx, secondCancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer secondCancel()
	_, secondErr := b.Complete(secondCtx, token, fixtureRequest())
	if !errors.Is(firstErr, ErrTimeout) || !errors.Is(secondErr, ErrTimeout) ||
		provider.count() != 1 || b.RunCalls("run-1") != 1 ||
		b.RunSpentMicroUSD("run-1") != 4160 {
		t.Fatalf("first=%v second=%v physical=%d reserved=%d spend=%d",
			firstErr, secondErr, provider.count(), b.RunCalls("run-1"), b.RunSpentMicroUSD("run-1"))
	}
}
