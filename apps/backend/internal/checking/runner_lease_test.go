package checking

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/domain"
)

type lostCheckQueue struct {
	started           chan struct{}
	renewErr          error
	completed, failed bool
}

func (q *lostCheckQueue) LeaseCheckJobs(context.Context, string, int, time.Time, time.Time) ([]domain.Job, error) {
	return []domain.Job{{JobID: "job-1", Attempt: 1, SubmissionID: "sub-1"}}, nil
}

func (q *lostCheckQueue) RenewJobLease(ctx context.Context, _ domain.Job, _ string, _, _ time.Time) (bool, error) {
	select {
	case <-q.started:
		return false, q.renewErr
	case <-ctx.Done():
		return false, ctx.Err()
	}
}

func (q *lostCheckQueue) CompleteCheck(context.Context, domain.Job) error {
	q.completed = true
	return nil
}

func (q *lostCheckQueue) FailCheck(context.Context, domain.Job, string) error {
	q.failed = true
	return nil
}

func TestCheckLeaseLossCancelsWorkWithoutClosingNewAttempt(t *testing.T) {
	t.Run("reclaimed", func(t *testing.T) { checkLeaseCancellation(t, nil) })
	t.Run("renewals unavailable until expiry", func(t *testing.T) { checkLeaseCancellation(t, errors.New("unavailable")) })
}

func checkLeaseCancellation(t *testing.T, renewErr error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	q := &lostCheckQueue{started: make(chan struct{}), renewErr: renewErr}
	store := &memoryStore{sub: baseSubmission()}
	runner := Runner{ID: "worker-a", Queue: q, LeaseFor: 150 * time.Millisecond, Service: &Service{
		Store: store, Analyze: func(ctx context.Context, _ string) ([]byte, error) {
			close(q.started)
			<-ctx.Done()
			return nil, ctx.Err()
		},
	}}
	n, err := runner.Process(ctx)
	if n != 1 || err != nil || ctx.Err() != nil || q.completed || q.failed || store.saveCalls != 0 {
		t.Fatalf("lease loss: jobs=%d error=%v parent=%v completed=%v failed=%v saves=%d", n, err, ctx.Err(), q.completed, q.failed, store.saveCalls)
	}
}
