package judge

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/domain"
)

type memQueue struct {
	jobs     []domain.Job
	leased   int
	commits  []Result
	failures []string
	stale    bool
}

func (q *memQueue) LeaseJudgeJobs(context.Context, string, int, time.Time, time.Time) ([]domain.Job, error) {
	q.leased++
	if len(q.jobs) == 0 {
		return nil, nil
	}
	job := q.jobs[0]
	q.jobs = q.jobs[1:]
	return []domain.Job{job}, nil
}

func (q *memQueue) CommitVerdict(_ context.Context, _ domain.Job, result Result, _ time.Time) error {
	if q.stale {
		return ErrStaleAttempt
	}
	q.commits = append(q.commits, result)
	return nil
}

func (q *memQueue) FailJudge(_ context.Context, _ domain.Job, reason string) error {
	q.failures = append(q.failures, reason)
	return nil
}

type scriptExec struct {
	result Result
	err    error
	calls  int
}

func (s *scriptExec) Execute(context.Context, domain.Job) (Result, error) {
	s.calls++
	return s.result, s.err
}

func TestWorkerCallsJudgeAndCommits(t *testing.T) {
	exec := &scriptExec{result: Result{Verdict: VerdictAC, Tests: []TestResult{{ID: "t", Verdict: VerdictAC}}}}
	queue := &memQueue{jobs: []domain.Job{{JobID: "j", Attempt: 1, Kind: domain.KindJudge}}}
	worker := &Worker{Queue: queue, Exec: exec, ID: "w", LeaseFor: time.Second, Now: func() time.Time {
		return time.Date(2026, 11, 24, 1, 0, 0, 0, time.UTC)
	}}
	n, err := worker.Process(context.Background())
	if err != nil || n != 1 {
		t.Fatalf("process = %d, %v", n, err)
	}
	if exec.calls != 1 || len(queue.commits) != 1 || queue.commits[0].Verdict != VerdictAC {
		t.Fatalf("calls=%d commits=%+v", exec.calls, queue.commits)
	}
	n, err = worker.Process(context.Background())
	if err != nil || n != 0 || exec.calls != 1 {
		t.Fatalf("second process = %d calls=%d err=%v", n, exec.calls, err)
	}
}

func TestWorkerDoesNotTurnInfrastructureIntoAVerdict(t *testing.T) {
	exec := &scriptExec{err: ErrExecuteInfra}
	queue := &memQueue{jobs: []domain.Job{{JobID: "j", Attempt: 1}}}
	worker := &Worker{Queue: queue, Exec: exec, ID: "w", LeaseFor: time.Second}
	if _, err := worker.Process(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(queue.commits) != 0 || len(queue.failures) != 1 || queue.failures[0] != ErrExecuteInfra.Error() {
		t.Fatalf("commits=%d failures=%v", len(queue.commits), queue.failures)
	}
}

func TestWorkerDropsStaleAttempt(t *testing.T) {
	exec := &scriptExec{result: Result{Verdict: VerdictWA, Tests: []TestResult{{ID: "t", Verdict: VerdictWA}}}}
	queue := &memQueue{jobs: []domain.Job{{JobID: "j", Attempt: 1}}, stale: true}
	worker := &Worker{Queue: queue, Exec: exec, ID: "w", LeaseFor: time.Second}
	if _, err := worker.Process(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(queue.commits) != 0 {
		t.Fatal("stale attempt committed")
	}
}

func TestRunStopsWhenCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	worker := &Worker{
		Queue:    &memQueue{},
		Exec:     &scriptExec{},
		ID:       "w",
		LeaseFor: time.Second,
		Sleep:    time.Hour,
	}
	if err := worker.Run(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestFinishDoesNotCommitAfterCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	queue := &memQueue{}
	worker := &Worker{Queue: queue, Exec: &scriptExec{err: errors.New("should not be stored")}, ID: "w"}
	err := worker.finish(ctx, domain.Job{JobID: "j"}, time.Time{})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}
	if len(queue.commits) != 0 || len(queue.failures) != 0 {
		t.Fatal("cancelled attempt was stored")
	}
}

type renewingQueue struct {
	memQueue
	mu            sync.Mutex
	renewals      int
	lastExpires   time.Time
	afterCommit   atomic.Bool
	renewPostDone atomic.Bool
}

func (q *renewingQueue) RenewJobLease(_ context.Context, _ domain.Job, _ string, _, expires time.Time) (bool, error) {
	if q.afterCommit.Load() {
		q.renewPostDone.Store(true)
	}
	q.mu.Lock()
	q.renewals++
	q.lastExpires = expires
	q.mu.Unlock()
	return true, nil
}

func (q *renewingQueue) CommitVerdict(ctx context.Context, job domain.Job, result Result, now time.Time) error {
	q.afterCommit.Store(true)
	return q.memQueue.CommitVerdict(ctx, job, result, now)
}

type slowExec struct {
	delay  time.Duration
	result Result
}

func (s *slowExec) Execute(ctx context.Context, _ domain.Job) (Result, error) {
	timer := time.NewTimer(s.delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return Result{}, ctx.Err()
	case <-timer.C:
		return s.result, nil
	}
}

func TestWorkerRenewsLeaseWhileExecutingAndStopsBeforeCommit(t *testing.T) {
	queue := &renewingQueue{
		memQueue: memQueue{jobs: []domain.Job{{JobID: "j", Attempt: 1, Kind: domain.KindJudge}}},
	}
	worker := &Worker{
		Queue:    queue,
		Exec:     &slowExec{delay: 75 * time.Millisecond, result: Result{Verdict: VerdictAC, Tests: []TestResult{{ID: "t", Verdict: VerdictAC}}}},
		ID:       "w-renew",
		LeaseFor: 30 * time.Millisecond,
	}
	n, err := worker.Process(context.Background())
	if err != nil || n != 1 {
		t.Fatalf("process = %d, %v", n, err)
	}
	queue.mu.Lock()
	renewals := queue.renewals
	queue.mu.Unlock()
	if renewals < 2 {
		t.Fatalf("renewals = %d, want at least 2 during slow execution", renewals)
	}
	if queue.renewPostDone.Load() {
		t.Fatal("heartbeat renewed lease after commit started")
	}
	if len(queue.commits) != 1 || queue.commits[0].Verdict != VerdictAC {
		t.Fatalf("commits = %+v", queue.commits)
	}
}

type lostJudgeQueue struct {
	memQueue
	started  chan struct{}
	renewErr error
}

func (q *lostJudgeQueue) RenewJobLease(ctx context.Context, _ domain.Job, _ string, _, _ time.Time) (bool, error) {
	select {
	case <-q.started:
		return false, q.renewErr
	case <-ctx.Done():
		return false, ctx.Err()
	}
}

func TestWorkerCancelsAndDropsExpiredLease(t *testing.T) {
	for _, tc := range []struct {
		name     string
		renewErr error
	}{
		{"reclaimed or expired renewal", nil},
		{"renewals unavailable until expiry", errors.New("unavailable")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			q := &lostJudgeQueue{
				memQueue: memQueue{jobs: []domain.Job{{JobID: "j", Attempt: 1, Kind: domain.KindJudge}}},
				started:  make(chan struct{}),
				renewErr: tc.renewErr,
			}
			worker := &Worker{
				Queue:    q,
				ID:       "w-lost",
				LeaseFor: 120 * time.Millisecond,
				Exec: &blockingExec{onStart: func() {
					close(q.started)
				}},
			}
			n, err := worker.Process(ctx)
			if n != 1 || err != nil || ctx.Err() != nil || len(q.commits) != 0 || len(q.failures) != 0 {
				t.Fatalf("lease loss: jobs=%d err=%v parent=%v commits=%d failures=%d",
					n, err, ctx.Err(), len(q.commits), len(q.failures))
			}
		})
	}
}

type blockingExec struct {
	onStart func()
}

func (b *blockingExec) Execute(ctx context.Context, _ domain.Job) (Result, error) {
	if b.onStart != nil {
		b.onStart()
	}
	<-ctx.Done()
	return Result{}, ctx.Err()
}
