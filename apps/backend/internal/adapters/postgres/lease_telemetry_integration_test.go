package postgres

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/judge"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

func TestReclaimedCheckCannotSaveLateFindings(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	store, url := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	worker := openRestrictedWorkerForTest(t, ctx, store, url)
	repo := &FindingRepo{Store: worker}
	now := time.Now().UTC()
	world := seedLab(t, ctx, store, now.Add(-time.Hour), now.Add(time.Hour))
	if _, err := store.pool.Exec(ctx, `INSERT INTO lab_constraints (lab_id, revision, constraint_id, position, body, deduction_hundredths)
 VALUES ($1, 1, 'ban-sort', 1, 'Do not use std::sort', 100)`, world.labID); err != nil {
		t.Fatal(err)
	}
	rec := postSubmission(t, newHandler(store, &manualClock{t: now}, world), "student", world.labID, "check-takeover-0001", `{"source":"COMPLIANT\n"}`)
	subID := decodeAccept(t, rec.Body.Bytes()).ID
	j := judge.Worker{Queue: store, Exec: sourceJudge{store: store}, ID: "judge"}
	if n, err := j.Process(ctx); n != 1 || err != nil {
		t.Fatalf("judge: %d %v", n, err)
	}
	var replacement checking.Lease
	runner := checking.Runner{Queue: worker, ID: "checker-a", Now: func() time.Time { return now },
		Service: &checking.Service{Store: repo, Analyze: func(ctx context.Context, _ string) ([]byte, error) {
			// Simulate a second poller reclaiming the job before the first heartbeat.
			reclaimed, err := store.LeaseCheckJobs(ctx, "checker-b", 1, now.Add(2*time.Minute), now.Add(4*time.Minute))
			if err != nil || len(reclaimed) != 1 || reclaimed[0].Attempt != 2 {
				t.Fatalf("takeover: %+v %v", reclaimed, err)
			}
			replacement = checking.Lease{JobID: reclaimed[0].JobID, Attempt: reclaimed[0].Attempt, WorkerID: "checker-b", Now: func() time.Time { return now.Add(3 * time.Minute) }}
			return []byte(`{"version":1,"status":"ok","references":[]}`), nil
		}}}
	if n, err := runner.Process(ctx); n != 1 || err != nil {
		t.Fatalf("late worker: %d %v", n, err)
	}
	if n := countRows(t, ctx, store, "SELECT count(*) FROM findings WHERE submission_id=$1", subID); n != 0 {
		t.Fatalf("stale worker persisted %d findings", n)
	}
	if n := countRows(t, ctx, store, "SELECT count(*) FROM jobs WHERE submission_id=$1 AND kind='check' AND state='leased' AND worker_id='checker-b' AND attempt=2", subID); n != 1 {
		t.Fatal("new lease was disturbed")
	}
	sub, err := repo.Load(ctx, subID)
	if err != nil {
		t.Fatal(err)
	}
	findings := []checking.Finding{{ConstraintID: "ban-sort", SourceKind: checking.SourceHardRule, Verdict: checking.VerdictPass}}
	if err := repo.Save(ctx, sub, findings); !errors.Is(err, checking.ErrLeaseLost) {
		t.Fatalf("missing lease: %v", err)
	}
	for _, tc := range []struct {
		name   string
		change func(*checking.Lease)
	}{
		{"wrong owner", func(l *checking.Lease) { l.WorkerID = "checker-a" }},
		{"earlier attempt", func(l *checking.Lease) { l.Attempt-- }},
		{"old job ID", func(l *checking.Lease) { l.JobID = newUUID(t) }},
		{"expired", func(l *checking.Lease) { l.Now = func() time.Time { return now.Add(4 * time.Minute) } }},
	} {
		invalid := replacement
		tc.change(&invalid)
		sub.Lease = &invalid
		if err := repo.Save(ctx, sub, findings); !errors.Is(err, checking.ErrLeaseLost) {
			t.Fatalf("%s: %v", tc.name, err)
		}
	}
	sub.Lease = &replacement
	if err := repo.Save(ctx, sub, findings); err != nil {
		t.Fatalf("valid replacement: %v", err)
	}
	if n := countRows(t, ctx, store, "SELECT count(*) FROM findings WHERE submission_id=$1", subID); n != 1 {
		t.Fatalf("replacement persisted %d findings", n)
	}
}

func TestHTTPSpanSurvivesBusyApplicationPool(t *testing.T) {
	store, ctx := openSchema(t)
	// Keep every application connection busy beyond the recorder's 500 ms budget.
	func() {
		for range store.pool.Config().MaxConns {
			conn, err := store.pool.Acquire(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Release()
		}
		rec := telemetry.Recorder{Service: "api", Sink: store}
		handler := rec.HTTP(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			telemetry.BindHTTP(r.Context(), "c39f7001-7d79-4434-bee1-582267f60cf6", "953e6eac-f952-4447-b543-cc82429db925")
			w.WriteHeader(http.StatusAccepted)
		}))
		handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/v2/test", nil))
	}()
	if n := countRows(t, ctx, store, "SELECT count(*) FROM telemetry_spans WHERE operation='http.request' AND http_status=202"); n != 1 {
		t.Fatalf("persisted %d of 1 HTTP spans under contention", n)
	}
}
