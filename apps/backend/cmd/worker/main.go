// Command worker leases durable judge jobs and runs them outside the API
// process. A stop, a later submission, and a restart leave the queued job
// to be judged here. Acknowledgement of a submission does not wait for this
// process, and a stale attempt cannot commit.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/judge"
	"github.com/JakeConal/leetkob/backend/internal/sandbox"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("command", "worker")
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, logger, os.Getenv); err != nil {
		logger.Error("worker exited with error", "error", err)
		os.Exit(1)
	}
	logger.Info("shutdown signal received; worker stopped")
}

func run(ctx context.Context, logger *slog.Logger, getenv func(string) string) error {
	databaseURL := strings.TrimSpace(getenv("DATABASE_URL"))
	if databaseURL == "" {
		return errors.New("worker: DATABASE_URL is required")
	}
	model, err := configureModel(getenv, readModelToken, logger)
	if err != nil {
		return err
	}
	judgeLease, err := parseLeaseSeconds(getenv, "WORKER_JUDGE_LEASE_SECONDS", judge.DefaultLease)
	if err != nil {
		return err
	}
	checkLease, err := parseLeaseSeconds(getenv, "WORKER_CHECK_LEASE_SECONDS", checking.DefaultLease)
	if err != nil {
		return err
	}
	judgeConcurrency, err := parseConcurrency(getenv, "WORKER_JUDGE_CONCURRENCY", defaultJudgeConcurrency, 1, 8)
	if err != nil {
		return err
	}
	store, err := postgres.OpenWorker(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer store.Close()
	logger.Info("worker leasing judge and check jobs",
		"judgeConcurrency", judgeConcurrency,
		"judgeLeaseSeconds", int(judgeLease/time.Second),
		"checkLeaseSeconds", int(checkLease/time.Second),
	)
	recorder := &telemetry.Recorder{Service: "worker", Sink: store, Log: logger}
	id := workerID()
	now := func() time.Time { return time.Now().UTC() }
	judgePollers := make([]func(context.Context) (int, error), judgeConcurrency)
	for i := range judgeConcurrency {
		judgeWorker := &judge.Worker{
			Queue: store,
			Exec: &judge.SandboxJudge{
				Runtime: sandbox.New(),
				Log:     logger,
				Loader:  store,
			},
			ID:        fmt.Sprintf("%s-j%d", id, i+1),
			LeaseFor:  judgeLease,
			Now:       now,
			Log:       logger,
			Telemetry: recorder,
		}
		judgePollers[i] = judgeWorker.Process
	}
	checks := &checking.Runner{
		Queue:     store,
		Service:   checkService(store, getenv, model),
		ID:        id + "-check",
		LeaseFor:  checkLease,
		Now:       now,
		Telemetry: recorder,
	}
	runWorkerQueues(ctx, logger, judgePollers, checks.Process)
	return nil
}

const defaultJudgeConcurrency = 2

// Each poller keeps one in-flight lease with a distinct worker ID so concurrent
// sandbox judging does not share lease ownership and slow model checks cannot
// block judging. Shutdown waits for every poller to stop.
func runQueues(ctx context.Context, log *slog.Logger, judgeNext, checkNext func(context.Context) (int, error)) {
	runWorkerQueues(ctx, log, []func(context.Context) (int, error){judgeNext}, checkNext)
}

func runWorkerQueues(ctx context.Context, log *slog.Logger, judgePollers []func(context.Context) (int, error), checkNext func(context.Context) (int, error)) {
	var pollers sync.WaitGroup
	for _, judgeNext := range judgePollers {
		pollers.Go(func() { pollJobs(ctx, log, "judge", judgeNext) })
	}
	pollJobs(ctx, log, "check", checkNext)
	pollers.Wait()
}

func pollJobs(ctx context.Context, log *slog.Logger, queue string, next func(context.Context) (int, error)) {
	for ctx.Err() == nil {
		// Keep a busy queue moving. Back off only when idle or after an error.
		processed, err := next(ctx)
		if err == nil && processed > 0 {
			continue
		}
		if err != nil && ctx.Err() == nil {
			log.Error("job batch failed", "service", "worker", "queue", queue)
		}
		timer := time.NewTimer(200 * time.Millisecond)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func checkService(store *postgres.Store, getenv func(string) string, model modelSettings) *checking.Service {
	analyze := func(context.Context, string) ([]byte, error) {
		return []byte(`{"version":1,"status":"unsure","reason":"analyzer-not-configured","references":[]}`), nil
	}
	if getenv("WORKER_ISOLATED_ANALYZER") == "1" {
		boundary := sandbox.New()
		boundary.Image = "leetkob-local-analyzer:pa3"
		analyze = boundary.Analyze
	}
	return &checking.Service{
		Store:   &postgres.FindingRepo{Store: store},
		Analyze: analyze,
		Checker: &semantic.Checker{
			Model: model.model,
			Store: &postgres.Budget{
				Store: store, MaxLabCalls: model.maxLabCalls, MaxDailyCalls: model.maxDailyCalls,
			},
			Timeout: model.timeout,
		},
		Price: model.price,
	}
}

// offlineModel keeps the pipeline complete without a paid provider. Invalid
// output becomes unsure after the checker's one repair attempt.
type offlineModel struct{}

func (offlineModel) Complete(ctx context.Context, _ semantic.CompletionRequest) (semantic.ModelResponse, error) {
	_, span := telemetry.Start(ctx, telemetry.ModelOffline)
	span.End(ctx, telemetry.OK, telemetry.CurrentModelFields(ctx))
	return semantic.ModelResponse{Content: `{}`, TokensKnown: true, InputTokens: 1, OutputTokens: 1, RequestID: "model-off"}, nil
}

func parseLeaseSeconds(getenv func(string) string, name string, fallback time.Duration) (time.Duration, error) {
	raw := strings.TrimSpace(getenv(name))
	if raw == "" {
		return fallback, nil
	}
	seconds, err := strconv.Atoi(raw)
	if err != nil || seconds < 5 || seconds > 900 {
		return 0, errors.New("worker: " + name + " must be an integer between 5 and 900")
	}
	return time.Duration(seconds) * time.Second, nil
}

func parseConcurrency(getenv func(string) string, name string, fallback, minVal, maxVal int) (int, error) {
	raw := strings.TrimSpace(getenv(name))
	if raw == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < minVal || n > maxVal {
		return 0, fmt.Errorf("worker: %s must be an integer between %d and %d", name, minVal, maxVal)
	}
	return n, nil
}

func workerID() string {
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "worker"
	}
	host, err := os.Hostname()
	if err != nil || host == "" {
		host = "worker"
	}
	return host + "-" + hex.EncodeToString(buf[:])
}
