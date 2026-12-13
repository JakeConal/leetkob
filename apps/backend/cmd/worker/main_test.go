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
