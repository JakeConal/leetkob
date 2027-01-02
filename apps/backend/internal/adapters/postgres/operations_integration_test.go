package postgres

import (
	"context"
	"encoding/json"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/operations"
)

func TestOperationsMetricsAndTraceUseScopedDiagnosticData(t *testing.T) {
	store, ctx := openSchema(t)
	repo := &OperationsRepo{Store: store}
	at := time.Date(2026, 12, 13, 8, 0, 0, 0, time.UTC)
	window := at.Add(-time.Minute)
	lab := insertLab(t, ctx, store)
	otherLab := insertLab(t, ctx, store)
	submission := operationsSubmission(t, ctx, store, lab, window, nil)
	other := operationsSubmission(t, ctx, store, otherLab, window, nil)
	root, queue, judge, model := newUUID(t), newUUID(t), newUUID(t), newUUID(t)
	reservation := newUUID(t)

	opsExec(t, ctx, store, `
		INSERT INTO telemetry_spans
		    (span_id, trace_id, parent_span_id, submission_id, lab_id, service, operation,
		     level, status, started_at, ended_at, duration_ms, http_status, method, route, attempt, model_attempt,
		     model, input_tokens, output_tokens, cost_micros, reservation_id, verdict)
		VALUES
		    ($1, $1, NULL, $5, $6, 'api', 'http.request', 'info', 'ok', $9::timestamptz, $9 + interval '10 ms', 10,
		     202, 'POST', 'POST /v2/labs/{labId}/submissions', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
		    ($2, $1, $1, $5, $6, 'worker', 'judge.queue', 'info', 'ok', $9 + interval '10 ms', $9 + interval '50 ms', 40,
		     NULL, NULL, NULL, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
		    ($3, $1, $2, $5, $6, 'worker', 'judge.sandbox', 'info', 'ok', $9 + interval '50 ms', $9 + interval '70 ms', 20,
		     NULL, NULL, NULL, 1, NULL, NULL, NULL, NULL, NULL, NULL, 'AC'),
		    ($4, $1, $3, $5, $6, 'worker', 'model.call', 'info', 'ok', $9 + interval '71 ms', $9 + interval '82 ms', 11,
		     NULL, NULL, NULL, 1, 1, 'synthetic-model', 100, 15, 9, $10, NULL),
		    (gen_random_uuid(), $1, $3, $5, $6, 'worker', 'model.call', 'error', 'timeout', $9 + interval '90 ms', $9 + interval '121 ms', 31,
		     NULL, NULL, NULL, 2, 1, 'synthetic-model', NULL, NULL, NULL, NULL, NULL),
		    (gen_random_uuid(), $1, $3, $5, $6, 'worker', 'model.budget', 'warn', 'rejected', $9, $9 + interval '1 ms', 1,
		     NULL, NULL, NULL, 2, 2, 'synthetic-model', NULL, NULL, NULL, NULL, NULL),
		    (gen_random_uuid(), $1, NULL, NULL, $6, 'api', 'http.request', 'error', 'error', $9, $9 + interval '5 ms', 5,
		     503, 'GET', 'GET /v2/labs/{labId}', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
		    (gen_random_uuid(), gen_random_uuid(), NULL, $7, $8, 'api', 'http.request', 'warn', 'rejected', $9, $9, 0,
		     429, 'POST', 'POST /v2/labs/{labId}/submissions', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
		    (gen_random_uuid(), gen_random_uuid(), NULL, NULL, $6, 'api', 'http.request', 'warn', 'rejected', $9 - interval '1 day', $9 - interval '1 day', 0,
		     400, 'GET', 'GET /v2/labs/{labId}', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`,
		root, queue, judge, model, submission, lab, other, otherLab, window, reservation)
	opsExec(t, ctx, store, `
		INSERT INTO jobs (id, submission_id, lab_id, kind, attempt, generation, test_revision, constraint_revision,
		    source_sha256, state, created_at, completed_at, last_error)
		VALUES (gen_random_uuid(), $1, $2, 'judge', 1, 1, 1, 1, 'synthetic-hash', 'done', $3::timestamptz, $3 + interval '20 ms', 'hidden-error-marker'),
		       (gen_random_uuid(), $1, $2, 'check', 1, 1, 1, 1, 'synthetic-hash', 'leased', $3 + interval '1 second', NULL, NULL),
		       (gen_random_uuid(), $4, $5, 'judge', 0, 1, 1, 1, 'synthetic-hash', 'pending', $3 - interval '1 second', NULL, NULL)`,
		submission, lab, window, other, otherLab)
	opsExec(t, ctx, store, `
		INSERT INTO findings (submission_id, lab_id, constraint_id, generation, test_revision, constraint_revision,
		    source_sha256, source_kind, verdict, deduction_hundredths, required_review, created_at)
		VALUES ($1, $2, 'first', 1, 1, 1, 'synthetic-hash', 'model', 'unsure', 0, false, $5),
		       ($1, $2, 'second', 1, 1, 1, 'synthetic-hash', 'hard-rule', 'pass', 0, false, $5),
		       ($3, $4, 'first', 1, 1, 1, 'synthetic-hash', 'model', 'unsure', 0, false, $5)`,
		submission, lab, other, otherLab, window)
	opsExec(t, ctx, store, `
		INSERT INTO budget_reservations (id, lab_id, reserved_micros, settled_micros, state, created_at)
		VALUES ($3, $1, 10, 9, 'settled', $4::timestamptz),
		       (gen_random_uuid(), $1, 20, 20, 'kept', $4),
		       (gen_random_uuid(), $1, 30, NULL, 'open', $4),
		       (gen_random_uuid(), $1, 40, NULL, 'released', $4),
		       (gen_random_uuid(), $1, 50, 50, 'settled', $4 - interval '1 day'),
		       (gen_random_uuid(), $2, 1000, 999, 'settled', $4)`,
		lab, otherLab, reservation, window)

	q := operations.Query{From: window, To: at, ObservedAt: at, LabID: &lab}
	metrics, err := repo.Metrics(ctx, q)
	if err != nil {
		t.Fatal(err)
	}
	if rq := metrics.Requests; rq.Count != 2 || rq.RatePerSecond != 2.0/60 || rq.ClientErrors != 0 || rq.ServerErrors != 1 {
		t.Fatalf("request metrics = %+v", rq)
	}
	if jq, cq := metrics.Queue.Judge, metrics.Queue.Check; jq.Depth != 0 || jq.OldestAgeSeconds != nil ||
		jq.DrainedAt == nil || !jq.DrainedAt.Equal(window.Add(20*time.Millisecond)) || cq.Depth != 1 ||
		cq.OldestAgeSeconds == nil || *cq.OldestAgeSeconds != 59 || cq.DrainedAt != nil {
		t.Fatalf("queue metrics = %+v", metrics.Queue)
	}
	if j := metrics.Judge; j.Count != 1 || j.P50MS == nil || *j.P50MS != 20 || j.P95MS == nil || *j.P95MS != 20 {
		t.Fatalf("judge metrics = %+v", j)
	}
	if m := metrics.Model; m.Calls != 2 || m.Submissions != 1 || m.Errors != 1 || m.Timeouts != 1 || m.CapBlockedSubmissions != 1 ||
		m.CostMicros != 9 || m.ReservedMicros != 30 || m.PendingReservations != 1 || m.UnknownCostReservations != 1 ||
		m.UnknownCostMicros != 20 || m.SettledToDateMicros != 59 || m.ChargedMicros != 109 || m.CapMicros == nil || *m.CapMicros != 250_000 ||
		m.P50MS == nil || *m.P50MS != 21 || m.P95MS == nil || math.Abs(*m.P95MS-30) > 0.0001 {
		t.Fatalf("model metrics = %+v", m)
	}
	if f := metrics.Findings; f.Total != 2 || f.Unsure != 1 || f.UnsureShare == nil || *f.UnsureShare != 0.5 {
		t.Fatalf("finding metrics = %+v", f)
	}

	q.LabID = nil
	global, err := repo.Metrics(ctx, q)
	if err != nil || global.Model.CapMicros != nil || global.Model.CostMicros != 1008 || global.Model.SettledToDateMicros != 1058 ||
		global.Requests.ClientErrors != 1 || global.Queue.Judge.Depth != 1 || global.Queue.Judge.DrainedAt != nil {
		t.Fatalf("global metrics = %+v, err %v", global, err)
	}
	trace, err := repo.Trace(ctx, submission)
	if err != nil || trace.SubmissionID != submission || len(trace.Spans) != 6 || len(trace.Logs) != 6 {
		t.Fatalf("trace = %+v err %v", trace, err)
	}
	var modelSpan operations.Span
	for _, span := range trace.Spans {
		if span.SpanID == model {
			modelSpan = span
		}
	}
	if modelSpan.ParentSpanID == nil || *modelSpan.ParentSpanID != judge || modelSpan.InputTokens == nil || *modelSpan.InputTokens != 100 ||
		modelSpan.CostMicros == nil || *modelSpan.CostMicros != 9 || trace.Logs[0].Event != "model.budget" {
		t.Fatalf("trace projection = %+v", trace)
	}
	body, err := json.Marshal(trace)
	if err != nil {
		t.Fatal(err)
	}
	for _, marker := range []string{"hidden-source-marker", "hidden-error-marker", reservation, other, otherLab, "@example.test", "passwordHash", "authorUserId"} {
		if strings.Contains(string(body), marker) {
			t.Fatalf("unexpected diagnostic value %q in %s", marker, body)
		}
	}
}

func TestOperationsSLORecordsOneDurableAlertAndResolvesAfterRecovery(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	store, databaseURL := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	repo := &OperationsRepo{Store: store}
	at := time.Date(2026, 12, 13, 8, 0, 0, 0, time.UTC)
	lab := insertLab(t, ctx, store)
	start, end := operations.SLOBounds(at)
	// The lower bound is inclusive and a result at exactly 60s is timely.
	// Late, unjudged, and immature submissions exercise the other paths.
	fastAt := start.Add(60 * time.Second)
	lateAt := start.Add(61 * time.Second)
	operationsSubmission(t, ctx, store, lab, start, &fastAt)
	operationsSubmission(t, ctx, store, lab, start, &lateAt)
	operationsSubmission(t, ctx, store, lab, end.Add(-time.Minute), nil)
	operationsSubmission(t, ctx, store, lab, end, nil)
	queuedAt := start.Add(30 * time.Second)
	completedAt := queuedAt.Add(65 * time.Second)
	lateCommit := operationsSubmission(t, ctx, store, lab, start, &queuedAt)
	opsExec(t, ctx, store, `
		INSERT INTO jobs (id, submission_id, lab_id, kind, attempt, generation, test_revision, constraint_revision,
		    source_sha256, state, created_at, completed_at)
		VALUES (gen_random_uuid(), $1, $2, 'judge', 1, 1, 1, 1, 'synthetic-hash', 'done', $3, $4)`,
		lateCommit, lab, start, completedAt)

	fired, err := repo.EvaluateSLO(ctx, at)
	if err != nil || fired == nil || fired.State != operations.StateFiring || fired.Alert.Good != 1 || fired.Alert.Total != 4 || fired.Alert.Ratio != .25 {
		t.Fatalf("firing = %+v err %v", fired, err)
	}
	if repeated, err := repo.EvaluateSLO(ctx, at.Add(30*time.Second)); err != nil || repeated != nil {
		t.Fatalf("same minute produced alert %+v err %v", repeated, err)
	}
	if repeated, err := repo.EvaluateSLO(ctx, at.Add(time.Minute)); err != nil || repeated != nil {
		t.Fatalf("ongoing breach produced another alert %+v err %v", repeated, err)
	}
	store.Close()
	restarted, err := New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(restarted.Close)
	repo = &OperationsRepo{Store: restarted}
	history, err := repo.Alerts(ctx)
	if err != nil || len(history.History) != 1 || history.History[0].ID != fired.Alert.ID || history.History[0].ResolvedAt != nil ||
		history.SLO.State != operations.StateFiring {
		t.Fatalf("restart read = %+v err %v", history, err)
	}
	noDataAt := at.Add(20 * time.Minute)
	if transition, err := repo.EvaluateSLO(ctx, noDataAt); err != nil || transition != nil {
		t.Fatalf("empty window changed alert %+v err %v", transition, err)
	}
	history, err = repo.Alerts(ctx)
	if err != nil || history.SLO.State != operations.StateNoData || history.SLO.Ratio != nil || history.History[0].ResolvedAt != nil {
		t.Fatalf("no-data read = %+v err %v", history, err)
	}
	recoveryAt := noDataAt.Add(3 * time.Minute)
	resultAt := recoveryAt.Add(-time.Minute)
	operationsSubmission(t, ctx, restarted, lab, recoveryAt.Add(-2*time.Minute), &resultAt)
	resolved, err := repo.EvaluateSLO(ctx, recoveryAt)
	if err != nil || resolved == nil || resolved.State != "resolved" || resolved.Alert.ID != fired.Alert.ID ||
		resolved.Alert.ResolvedAt == nil || !resolved.Alert.ResolvedAt.Equal(recoveryAt) {
		t.Fatalf("recovery = %+v err %v", resolved, err)
	}
	history, err = repo.Alerts(ctx)
	if err != nil || history.SLO.State != operations.StateHealthy || len(history.History) != 1 || !history.History[0].FiredAt.Equal(at) {
		t.Fatalf("resolved read = %+v err %v", history, err)
	}
}

func operationsSubmission(t *testing.T, ctx context.Context, store *Store, lab string, received time.Time, resultAt *time.Time) string {
	t.Helper()
	var submissionID string
	err := store.pool.QueryRow(ctx, `
		INSERT INTO submissions (lab_id, author_user_id, source, source_sha256, state, received_at, generation, test_revision, constraint_revision)
		SELECT id, created_by, 'hidden-source-marker', 'synthetic-hash', 'queued', $2, 1, 1, 1 FROM labs WHERE id = $1
		RETURNING id::text`, lab, received).Scan(&submissionID)
	if err != nil {
		t.Fatal(err)
	}
	if resultAt != nil {
		opsExec(t, ctx, store, `
			INSERT INTO judge_verdicts (submission_id, test_revision, constraint_revision, attempt, aggregate_verdict, created_at)
			VALUES ($1, 1, 1, 1, 'WA', $2)`, submissionID, *resultAt)
	}
	return submissionID
}

func opsExec(t *testing.T, ctx context.Context, store *Store, sql string, args ...any) {
	t.Helper()
	if _, err := store.pool.Exec(ctx, sql, args...); err != nil {
		t.Fatal(err)
	}
}
