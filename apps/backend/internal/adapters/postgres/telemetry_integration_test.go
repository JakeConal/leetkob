package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/judge"
	"github.com/JakeConal/leetkob/backend/internal/operations"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

func TestOperationalTraceAcrossDurableJudgeAndCheckJobs(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	store, databaseURL := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	worker := openRestrictedWorkerForTest(t, ctx, store, databaseURL)
	now := time.Now().UTC()
	world := seedLab(t, ctx, store, now.Add(-time.Hour), now.Add(time.Hour))
	if _, err := store.pool.Exec(ctx, `
		INSERT INTO lab_constraints (lab_id, revision, constraint_id, position, body, deduction_hundredths)
		VALUES ($1, 1, 'ban-sort', 1, 'Do not use std::sort', 100)`, world.labID); err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	apiRecorder := telemetry.Recorder{Service: "api", Sink: store, Log: logger}
	workerRecorder := telemetry.Recorder{Service: "worker", Sink: worker, Log: logger}
	mux := http.NewServeMux()
	newHandler(store, &manualClock{t: now}, world).Register(mux)
	api := apiRecorder.HTTP(mux)
	submitHTTP := func() string {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/v2/labs/"+world.labID+"/submissions?ignored=QUERY-CANARY",
			strings.NewReader(`{"source":"int main(){return 0;} // COMPLIANT SOURCE-CANARY"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Idempotency-Key", "REQUEST-KEY-CANARY")
		req.Header.Set("X-CSRF-Token", csrfToken)
		req.Header.Set("Origin", webOrigin)
		req.Header.Set("X-Trace-Id", "TRACE-CANARY")
		req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: "student"})
		rec := httptest.NewRecorder()
		api.ServeHTTP(rec, req)
		if rec.Code != http.StatusAccepted {
			t.Fatalf("submit status %d: %s", rec.Code, rec.Body.String())
		}
		return decodeAccept(t, rec.Body.Bytes()).ID
	}
	submissionID := submitHTTP()
	if replay := submitHTTP(); replay != submissionID {
		t.Fatal("replay returned a different submission")
	}
	judgeWorker := &judge.Worker{Queue: worker, Exec: sourceJudge{store: worker}, ID: "trace-judge", Telemetry: &workerRecorder}
	if n, err := judgeWorker.Process(ctx); err != nil || n != 1 {
		t.Fatalf("judge: %d jobs, %v", n, err)
	}
	checkWorker := &checking.Runner{
		Queue: worker, ID: "trace-check", Telemetry: &workerRecorder,
		Service: &checking.Service{Store: &FindingRepo{Store: worker}, Analyze: func(context.Context, string) ([]byte, error) {
			return []byte(`{"version":1,"status":"ok","references":[]}`), nil
		}},
	}
	if n, err := checkWorker.Process(ctx); err != nil || n != 1 {
		t.Fatalf("checker: %d jobs, %v", n, err)
	}

	if got := countRows(t, ctx, store, `SELECT count(*) FROM jobs WHERE submission_id = $1 AND completed_at IS NOT NULL`, submissionID); got != 2 {
		t.Fatalf("terminal jobs with timestamps: %d", got)
	}
	reader, err := New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	rows, err := reader.pool.Query(ctx, `
		SELECT span_id::text, trace_id::text, COALESCE(parent_span_id::text, ''), operation, status, duration_ms,
		       COALESCE(route, ''), COALESCE(attempt, 0), COALESCE(verdict, '')
		FROM telemetry_spans WHERE submission_id = $1 ORDER BY started_at`, submissionID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var traceID string
	seen := map[string]string{}
	seenParents := map[string]string{}
	seenTraces := map[string]string{}
	var httpRows int
	parents := map[string]string{
		telemetry.JudgeQueue: telemetry.HTTPRequest, telemetry.JudgeRun: telemetry.JudgeQueue,
		telemetry.JudgeStore: telemetry.JudgeRun, telemetry.CheckQueue: telemetry.JudgeStore,
		telemetry.CheckRun: telemetry.CheckQueue, telemetry.Analyzer: telemetry.CheckRun,
		telemetry.HardRules: telemetry.CheckRun, telemetry.CheckStore: telemetry.CheckRun,
	}
	for rows.Next() {
		var id, trace, parent, operation, status, route, verdict string
		var attempt int
		var duration int64
		if err := rows.Scan(&id, &trace, &parent, &operation, &status, &duration, &route, &attempt, &verdict); err != nil {
			t.Fatal(err)
		}
		if status != telemetry.OK || duration < 0 {
			t.Fatalf("bad span %s status=%s duration=%d; logs %s", operation, status, duration, &logs)
		}
		if operation == telemetry.HTTPRequest {
			httpRows++
			if route != "/v2/labs/{labId}/submissions" || parent != "" || attempt != 0 {
				t.Fatalf("unexpected HTTP span %s parent=%s attempt=%d", route, parent, attempt)
			}
			if traceID == "" {
				traceID = trace
			} else if traceID == trace {
				t.Fatal("HTTP replay reused the request trace ID")
			} else {
				continue
			}
		} else if attempt != 1 {
			t.Fatalf("%s attempts = %d", operation, attempt)
		}
		if operation == telemetry.JudgeStore && verdict != judge.VerdictAC {
			t.Fatalf("stored verdict span = %q", verdict)
		}
		seen[operation] = id
		seenParents[operation] = parent
		seenTraces[operation] = trace
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if httpRows != 2 || len(seen) != len(parents)+1 {
		t.Fatalf("missing or extra spans (HTTP=%d): %v; %s", httpRows, seen, &logs)
	}
	for operation, expectedParent := range parents {
		if seenTraces[operation] != traceID || seenParents[operation] == "" || seenParents[operation] != seen[expectedParent] {
			t.Fatalf("broken trace link from %s to %s", expectedParent, operation)
		}
	}
	t.Run("observer_matches_structured_logs_after_reconnect", func(t *testing.T) {
		trace, err := (&OperationsRepo{Store: reader}).Trace(ctx, submissionID)
		if err != nil {
			t.Fatal(err)
		}
		if trace.SubmissionID != submissionID || len(trace.Spans) != len(parents)+httpRows || len(trace.Logs) != len(trace.Spans) {
			t.Fatalf("observer saw %d spans and %d logs", len(trace.Spans), len(trace.Logs))
		}
		type logKey struct {
			traceID, event, status, service string
			at                              time.Time
		}
		expected := make(map[logKey]int)
		remaining := make(map[string]operations.Span)
		for _, span := range trace.Spans {
			remaining[span.SpanID] = span
			expected[logKey{span.TraceID, span.Name, span.Status, span.Service, span.EndedAt}]++
		}
		decoder := json.NewDecoder(bytes.NewReader(logs.Bytes()))
		for {
			var event struct{ SubmissionID, TraceID, SpanID, Operation, Status, Service string }
			err := decoder.Decode(&event)
			if err == io.EOF {
				break
			}
			if err != nil {
				t.Fatal(err)
			}
			span, found := remaining[event.SpanID]
			if !found || event.SubmissionID != submissionID || event.TraceID != span.TraceID || event.Operation != span.Name || event.Status != span.Status || event.Service != span.Service {
				t.Fatalf("uncorrelated process log for %s", event.Operation)
			}
			delete(remaining, event.SpanID)
		}
		if len(remaining) != 0 {
			t.Fatalf("%d spans have no process log", len(remaining))
		}
		for i, entry := range trace.Logs {
			if entry.SubmissionID != submissionID || i > 0 && entry.Time.Before(trace.Logs[i-1].Time) {
				t.Fatalf("wrong submission or time order at observer log %d", i)
			}
			key := logKey{entry.TraceID, entry.Event, entry.Status, entry.Service, entry.Time}
			if expected[key] == 0 {
				t.Fatalf("observer log without a matching span: %s", entry.Event)
			}
			expected[key]--
		}
	})
	for _, secret := range []string{"SOURCE-CANARY", "TRACE-CANARY", "QUERY-CANARY", "REQUEST-KEY-CANARY", csrfToken, world.studentID, hiddenInput, hiddenExpected} {
		if strings.Contains(logs.String(), secret) {
			t.Fatalf("private data entered structured logs: %q", secret)
		}
	}
}
