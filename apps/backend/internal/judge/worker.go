package judge

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

// DefaultLease bounds how long a crashed worker can hold a judge job before
// another worker reclaims it. Live workers renew the lease while executing.
const DefaultLease = 60 * time.Second

// LeaseRenewer optionally extends an active lease while judging continues.
type LeaseRenewer interface {
	RenewJobLease(ctx context.Context, job domain.Job, workerID string, now, expires time.Time) (bool, error)
}

// Queue is the durable judge-job lease. Commit and failure both carry the
// attempt fence the lease returned.
type Queue interface {
	LeaseJudgeJobs(ctx context.Context, workerID string, max int, now, expires time.Time) ([]domain.Job, error)
	CommitVerdict(ctx context.Context, job domain.Job, result Result, now time.Time) error
	FailJudge(ctx context.Context, job domain.Job, reason string) error
}

// Executor produces one verdict set or an infrastructure error.
type Executor interface {
	Execute(ctx context.Context, job domain.Job) (Result, error)
}

// Worker leases judge jobs and calls Executor. It does not judge inside
// the API process.
type Worker struct {
	Queue     Queue
	Exec      Executor
	ID        string
	LeaseFor  time.Duration
	Now       func() time.Time
	Sleep     time.Duration
	Log       *slog.Logger
	Telemetry *telemetry.Recorder
}

// Run leases until ctx is cancelled. An empty queue waits and tries again.
func (w *Worker) Run(ctx context.Context) error {
	for {
		if ctx.Err() != nil {
			return nil
		}
		if _, err := w.Process(ctx); err != nil {
			if ctx.Err() != nil {
				return nil
			}
			w.log().Error("judge batch failed")
		}
		if !sleep(ctx, w.sleep()) {
			return nil
		}
	}
}

// Process leases one batch, judges each job, and commits or records an
// infrastructure failure. It returns how many jobs were leased.
func (w *Worker) Process(ctx context.Context) (int, error) {
	if w == nil || w.Queue == nil || w.Exec == nil || w.ID == "" {
		return 0, errors.New("judge: worker is not configured")
	}
	now := w.now()
	expires := now.Add(w.leaseFor())
	jobs, err := w.Queue.LeaseJudgeJobs(ctx, w.ID, 1, now, expires)
	if err != nil {
		return 0, err
	}
	for _, job := range jobs {
		jobCtx := w.Telemetry.Claim(ctx, telemetry.JudgeQueue,
			telemetry.Link{TraceID: job.TraceID, SpanID: job.TraceParentSpanID},
			job.SubmissionID, job.LabID, job.JobID, job.Attempt, job.AvailableAt, job.LeasedAt)
		if err := w.finish(jobCtx, job, expires); err != nil {
			return len(jobs), err
		}
	}
	return len(jobs), nil
}

func (w *Worker) finish(ctx context.Context, job domain.Job, expires time.Time) error {
	if !expires.IsZero() && !w.now().Before(expires) {
		return nil
	}
	workCtx, cancelWork := context.WithCancelCause(ctx)
	defer cancelWork(nil)
	stopHeartbeat, currentExpiry := w.startHeartbeat(workCtx, job, expires, cancelWork)
	judging, span := telemetry.Start(workCtx, telemetry.JudgeRun)
	result, err := w.Exec.Execute(judging, job)
	stopHeartbeat()
	if ctx.Err() != nil {
		span.End(ctx, telemetry.Status(ctx.Err()), telemetry.Fields{})
		return ctx.Err()
	}
	leaseExpired := errors.Is(context.Cause(workCtx), ErrStaleAttempt)
	if !leaseExpired {
		if latest := currentExpiry(); !latest.IsZero() && !w.now().Before(latest) {
			leaseExpired = true
		}
	}
	if leaseExpired {
		span.End(ctx, telemetry.Stale, telemetry.Fields{})
		return nil
	}
	fields := telemetry.Fields{}
	if KnownVerdict(result.Verdict) {
		fields.Verdict = result.Verdict
	}
	span.End(ctx, telemetry.Status(err), fields)
	if err != nil {
		reason := "infrastructure failure"
		switch {
		case errors.Is(err, ErrCompileInfra):
			reason = ErrCompileInfra.Error()
		case errors.Is(err, ErrExecuteInfra):
			reason = ErrExecuteInfra.Error()
		case errors.Is(err, ErrNoTests):
			reason = ErrNoTests.Error()
		}
		if failErr := w.Queue.FailJudge(ctx, job, reason); failErr != nil && !errors.Is(failErr, ErrStaleAttempt) {
			return failErr
		}
		return nil
	}
	storing, stored := telemetry.Start(judging, telemetry.JudgeStore)
	err = w.Queue.CommitVerdict(storing, job, result, w.now())
	if errors.Is(err, ErrStaleAttempt) {
		stored.End(ctx, telemetry.Stale, telemetry.Fields{})
		return nil
	}
	if err != nil {
		fields.Verdict = ""
	}
	stored.End(ctx, telemetry.Status(err), fields)
	return err
}

func (w *Worker) now() time.Time {
	if w.Now != nil {
		return w.Now()
	}
	return time.Now().UTC()
}

func (w *Worker) leaseFor() time.Duration {
	if w.LeaseFor > 0 {
		return w.LeaseFor
	}
	return DefaultLease
}

func (w *Worker) startHeartbeat(ctx context.Context, job domain.Job, expires time.Time, cancelWork context.CancelCauseFunc) (func(), func() time.Time) {
	var mu sync.Mutex
	confirmed := expires
	currentExpiry := func() time.Time {
		mu.Lock()
		defer mu.Unlock()
		return confirmed
	}
	renewer, ok := w.Queue.(LeaseRenewer)
	if !ok {
		return func() {}, currentExpiry
	}
	lease := w.leaseFor()
	interval := lease / 3
	if interval < 10*time.Millisecond {
		interval = 10 * time.Millisecond
	}
	hbCtx, cancel := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-hbCtx.Done():
				return
			case <-ticker.C:
				// A transient connection error can be retried only while the
				// last confirmed lease is live. Never revive an expired attempt.
				now := w.now()
				if !expires.IsZero() {
					remaining := expires.Sub(now)
					if remaining <= 0 {
						cancelWork(ErrStaleAttempt)
						return
					}
					timeout := min(remaining, 5*time.Second, max(time.Second, interval))
					renewCtx, renewCancel := context.WithTimeout(hbCtx, timeout)
					next := now.Add(lease)
					renewed, err := renewer.RenewJobLease(renewCtx, job, w.ID, now, next)
					renewCancel()
					if err == nil && renewed {
						expires = next
						mu.Lock()
						confirmed = next
						mu.Unlock()
					} else if err == nil || !w.now().Before(expires) {
						cancelWork(ErrStaleAttempt)
						return
					}
					continue
				}
				timeout := min(5*time.Second, max(time.Second, interval))
				renewCtx, renewCancel := context.WithTimeout(hbCtx, timeout)
				next := now.Add(lease)
				renewed, err := renewer.RenewJobLease(renewCtx, job, w.ID, now, next)
				renewCancel()
				if err == nil && !renewed {
					cancelWork(ErrStaleAttempt)
					return
				}
			}
		}
	})
	return func() {
		cancel()
		wg.Wait()
	}, currentExpiry
}

func (w *Worker) sleep() time.Duration {
	if w.Sleep > 0 {
		return w.Sleep
	}
	return 200 * time.Millisecond
}

func (w *Worker) log() *slog.Logger {
	if w.Log != nil {
		return w.Log
	}
	return slog.Default()
}

func sleep(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
