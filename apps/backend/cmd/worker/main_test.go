package main

import (
	"context"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestRunRequiresDatabaseURL(t *testing.T) {
	err := run(context.Background(), slog.New(slog.DiscardHandler), func(string) string { return "  " })
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("err = %v", err)
	}
}

func TestSlowCheckDoesNotBlockJudgePoller(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	checking := make(chan struct{})
	judged := make(chan struct{})
	stopped := make(chan struct{})
	var judgedOnce sync.Once
	judgeNext := func(ctx context.Context) (int, error) {
		select {
		case <-checking:
			judgedOnce.Do(func() { close(judged) })
			return 1, nil
		case <-ctx.Done():
			return 0, ctx.Err()
		}
	}
	checkNext := func(ctx context.Context) (int, error) {
		close(checking)
		<-ctx.Done()
		return 0, ctx.Err()
	}
	go func() {
		runQueues(ctx, slog.New(slog.DiscardHandler), judgeNext, checkNext)
		close(stopped)
	}()
	select {
	case <-judged:
	case <-ctx.Done():
		t.Fatal("judging waited for the running check")
	}
	cancel()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("worker did not stop after cancellation")
	}
}

func TestParseLeaseSeconds(t *testing.T) {
	got, err := parseLeaseSeconds(func(string) string { return "" }, "WORKER_JUDGE_LEASE_SECONDS", 60*time.Second)
	if err != nil || got != 60*time.Second {
		t.Fatalf("default = %v, %v", got, err)
	}
	got, err = parseLeaseSeconds(func(string) string { return "15" }, "WORKER_JUDGE_LEASE_SECONDS", 60*time.Second)
	if err != nil || got != 15*time.Second {
		t.Fatalf("override = %v, %v", got, err)
	}
	for _, bad := range []string{"0", "4", "901", "abc"} {
		if _, err := parseLeaseSeconds(func(string) string { return bad }, "WORKER_JUDGE_LEASE_SECONDS", 60*time.Second); err == nil {
			t.Fatalf("expected error for %q", bad)
		}
	}
}

func TestParseConcurrency(t *testing.T) {
	got, err := parseConcurrency(func(string) string { return "" }, "WORKER_JUDGE_CONCURRENCY", 2, 1, 8)
	if err != nil || got != 2 {
		t.Fatalf("default = %v, %v", got, err)
	}
	got, err = parseConcurrency(func(string) string { return "4" }, "WORKER_JUDGE_CONCURRENCY", 2, 1, 8)
	if err != nil || got != 4 {
		t.Fatalf("override = %v, %v", got, err)
	}
	for _, bad := range []string{"0", "-1", "9", "abc"} {
		if _, err := parseConcurrency(func(string) string { return bad }, "WORKER_JUDGE_CONCURRENCY", 2, 1, 8); err == nil {
			t.Fatalf("expected error for %q", bad)
		}
	}
}

func TestMultipleJudgePollersRunInParallel(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	firstEntered := make(chan struct{})
	secondEntered := make(chan struct{})
	stopped := make(chan struct{})
	var firstOnce, secondOnce sync.Once
	poller1 := func(ctx context.Context) (int, error) {
		firstOnce.Do(func() { close(firstEntered) })
		<-ctx.Done()
		return 0, ctx.Err()
	}
	poller2 := func(ctx context.Context) (int, error) {
		select {
		case <-firstEntered:
			secondOnce.Do(func() { close(secondEntered) })
		case <-ctx.Done():
			return 0, ctx.Err()
		}
		<-ctx.Done()
		return 0, ctx.Err()
	}
	checkNext := func(ctx context.Context) (int, error) {
		<-ctx.Done()
		return 0, ctx.Err()
	}
	go func() {
		runWorkerQueues(ctx, slog.New(slog.DiscardHandler), []func(context.Context) (int, error){poller1, poller2}, checkNext)
		close(stopped)
	}()
	select {
	case <-secondEntered:
	case <-ctx.Done():
		t.Fatal("second judge poller waited for the first judge poller")
	}
	cancel()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("worker did not stop after cancellation")
	}
}
