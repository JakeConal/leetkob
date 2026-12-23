package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/semantic"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

type spanCollector []telemetry.Span

func (s *spanCollector) RecordSpan(ctx context.Context, span telemetry.Span) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	*s = append(*s, span)
	return nil
}

func TestWorkerTracesProviderAttemptsWithoutProviderPayloads(t *testing.T) {
	const labID = "00112233-4455-4677-8899-aabbccddeeff"
	const submissionID = "00112233-4455-4677-8899-aabbccddeefa"
	const jobID = "00112233-4455-4677-8899-aabbccddeefb"
	var logs bytes.Buffer
	var spans spanCollector
	settings := fixtureSettings(t, liveFixture(), &logs)
	model := settings.model.(*auditedModel)
	adapter := model.inner.(*semantic.HTTPAdapter)
	calls := 0
	adapter.Client = &http.Client{Transport: workerTransport(func(req *http.Request) (*http.Response, error) {
		calls++
		if calls == 2 {
			return nil, fmt.Errorf("TRANSPORT-CANARY: %w", context.DeadlineExceeded)
		}
		body := `{"id":"PROVIDER-ID-CANARY","choices":[{"message":{"content":"INVALID-RESPONSE-CANARY"}}],"usage":{"prompt_tokens":23,"completion_tokens":12}}`
		return &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	recorder := telemetry.Recorder{Service: "worker", Sink: &spans, Log: slog.New(slog.NewJSONHandler(&logs, nil))}
	now := time.Now()
	ctx := recorder.Claim(context.Background(), telemetry.CheckQueue, telemetry.Link{}, submissionID, labID, jobID, 3, now.Add(-time.Second), now)
	ctx, check := telemetry.Start(ctx, telemetry.CheckRun)
	checker := &semantic.Checker{Model: model, Store: semantic.NewMemoryStore(), Timeout: time.Second}
	result, err := checker.Check(ctx, semantic.Input{
		LabID: labID, Statement: "Use recursion STATEMENT-CANARY", Constraints: []semantic.Constraint{{ID: "C1", Text: "Use recursion CONSTRAINT-CANARY"}},
		Source: "int SOURCE_CANARY; // NAME-CANARY\n", Price: settings.price,
	})
	check.End(ctx, telemetry.Status(err), telemetry.Fields{})
	if err != nil || result.ModelCalls != 2 || calls != 2 || len(result.Findings) != 1 || result.Findings[0].UnsureCause != semantic.CauseTimeout {
		t.Fatalf("check: %+v, calls=%d, err=%v", result, calls, err)
	}
	if len(spans) != 4 {
		t.Fatalf("spans = %+v", spans)
	}
	if bytes.Count(logs.Bytes(), []byte(`"constraintIds":["C1"]`)) != 2 {
		t.Fatal("initial and repair model logs must each identify the requested constraint")
	}
	first, repair, parent := spans[1], spans[2], spans[3]
	for i, span := range []telemetry.Span{first, repair} {
		if span.TraceID != parent.TraceID || span.ParentSpanID != parent.SpanID || span.SubmissionID != submissionID || span.JobID != jobID ||
			span.Operation != telemetry.ModelCall || span.Model != "synthetic-model" || span.Attempt != 3 || span.ModelAttempt != i+1 {
			t.Fatalf("unexpected model span: %+v", span)
		}
	}
	if first.Status != telemetry.OK || first.InputTokens == nil || *first.InputTokens != 23 || first.OutputTokens == nil || *first.OutputTokens != 12 || first.CostMicros == nil || *first.CostMicros != 0 {
		t.Fatalf("successful provider usage was not recorded: %+v", first)
	}
	if repair.Status != telemetry.Timeout || repair.InputTokens != nil || repair.OutputTokens != nil || repair.CostMicros != nil {
		t.Fatalf("timed-out repair was not classified: %+v", repair)
	}
	for _, value := range []string{"SYNTHETIC-NOT-A-LIVE-TOKEN", "PROVIDER-ID-CANARY", "INVALID-RESPONSE-CANARY", "TRANSPORT-CANARY", "STATEMENT-CANARY", "CONSTRAINT-CANARY", "NAME-CANARY", "SOURCE_CANARY", "https://fixture.invalid"} {
		if strings.Contains(logs.String(), value) {
			t.Fatalf("private data %q entered logs", value)
		}
	}
}

func TestAuditFailureIdentifiesModelSpanWithoutPayload(t *testing.T) {
	const submissionID = "00112233-4455-4677-8899-aabbccddeefa"
	var logs bytes.Buffer
	var spans spanCollector
	model := fixtureSettings(t, liveFixture(), &logs).model.(*auditedModel)
	model.auditDir = filepath.Join(t.TempDir(), "audit-file-canary")
	if err := os.WriteFile(model.auditDir, nil, 0600); err != nil {
		t.Fatal(err)
	}
	model.inner.(*semantic.HTTPAdapter).Client = &http.Client{Transport: workerTransport(func(*http.Request) (*http.Response, error) {
		return nil, fmt.Errorf("transport-canary")
	})}
	recorder := telemetry.Recorder{Service: "worker", Sink: &spans}
	ctx := recorder.Claim(t.Context(), telemetry.CheckQueue, telemetry.Link{}, submissionID, "00112233-4455-4677-8899-aabbccddeeff", "00112233-4455-4677-8899-aabbccddeefb", 1, time.Now(), time.Now())
	_, err := model.Complete(ctx, semantic.CompletionRequest{System: "prompt-canary", UserJSON: "{}"})
	if err == nil || len(spans) != 2 || spans[1].Operation != telemetry.ModelCall {
		t.Fatalf("expected audit failure and a model span, got %v, %d spans", err, len(spans))
	}
	var event map[string]any
	if err := json.Unmarshal(logs.Bytes(), &event); err != nil {
		t.Fatal(err)
	}
	if event["msg"] != "semantic audit could not be persisted" || event["submissionId"] != submissionID || event["traceId"] != spans[1].TraceID || event["spanId"] != spans[1].SpanID || strings.Contains(logs.String(), "canary") {
		t.Fatal("audit failure must identify only the affected submission, trace and model span")
	}
}
