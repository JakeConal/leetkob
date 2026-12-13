package checking

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

// DefaultLease bounds how long a crashed worker can hold a check job before
// another worker reclaims it. Live workers renew the lease while checking.
const DefaultLease = 90 * time.Second

// LeaseRenewer optionally extends an active lease while checking continues.
type LeaseRenewer interface {
	RenewJobLease(ctx context.Context, job domain.Job, workerID string, expires time.Time) (bool, error)
}

// JobQueue leases check jobs created after an Accepted verdict.
type JobQueue interface {
	LeaseCheckJobs(ctx context.Context, workerID string, max int, now, expires time.Time) ([]domain.Job, error)
	CompleteCheck(ctx context.Context, job domain.Job) error
	FailCheck(ctx context.Context, job domain.Job, reason string) error
}

// Runner drains check jobs. It does not compile or execute student code.
type Runner struct {
	Queue     JobQueue
	Service   *Service
	ID        string
	LeaseFor  time.Duration
	Now       func() time.Time
	Telemetry *telemetry.Recorder
}

// Process leases one batch and stores findings for each current Accepted
// submission. A stale or already-checked submission still closes its job.
func (r *Runner) Process(ctx context.Context) (int, error) {
	if r == nil || r.Queue == nil || r.Service == nil || r.ID == "" {
		return 0, errors.New("checking: runner is not configured")
	}
	now := r.now()
	jobs, err := r.Queue.LeaseCheckJobs(ctx, r.ID, 1, now, now.Add(r.leaseFor()))
	if err != nil {
		return 0, err
	}
	for _, job := range jobs {
		jobCtx := r.Telemetry.Claim(ctx, telemetry.CheckQueue,
			telemetry.Link{TraceID: job.TraceID, SpanID: job.TraceParentSpanID},
			job.SubmissionID, job.LabID, job.JobID, job.Attempt, job.AvailableAt, job.LeasedAt)
		if err := r.finish(jobCtx, job); err != nil {
			return len(jobs), err
		}
	}
	return len(jobs), nil
}

func (r *Runner) finish(ctx context.Context, job domain.Job) error {
	ctx, span := telemetry.Start(ctx, telemetry.CheckRun)
	status := telemetry.OK
	defer func() { span.End(ctx, status, telemetry.Fields{}) }()
	stopHeartbeat := r.startHeartbeat(ctx, job)
	_, err := r.Service.Run(ctx, job.SubmissionID)
	stopHeartbeat()
	if err != nil {
		status = telemetry.Status(err)
		if ctx.Err() != nil {
			status = telemetry.Status(ctx.Err())
			return ctx.Err()
		}
		if !errors.Is(err, ErrStale) && !errors.Is(err, ErrAlreadyChecked) && !errors.Is(err, ErrPublished) {
			if failErr := r.Queue.FailCheck(ctx, job, "constraint check failed"); failErr != nil && !errors.Is(failErr, ErrStale) {
				return failErr
			}
			return nil
		}
		status = telemetry.Stale
	}
	err = r.Queue.CompleteCheck(ctx, job)
	if errors.Is(err, ErrStale) {
		status = telemetry.Stale
		return nil
	}
	if err != nil {
		status = telemetry.Status(err)
	}
	return err
}

func (r *Runner) now() time.Time {
	if r.Now != nil {
		return r.Now()
	}
	return time.Now().UTC()
}

func (r *Runner) leaseFor() time.Duration {
	if r.LeaseFor > 0 {
		return r.LeaseFor
	}
	return DefaultLease
}

func (r *Runner) startHeartbeat(ctx context.Context, job domain.Job) func() {
	renewer, ok := r.Queue.(LeaseRenewer)
	if !ok {
		return func() {}
	}
	lease := r.leaseFor()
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
				timeout := min(5*time.Second, max(time.Second, interval))
				renewCtx, renewCancel := context.WithTimeout(hbCtx, timeout)
				renewed, err := renewer.RenewJobLease(renewCtx, job, r.ID, r.now().Add(lease))
				renewCancel()
				if err == nil && !renewed {
					return
				}
			}
		}
	})
	return func() {
		cancel()
		wg.Wait()
	}
}
