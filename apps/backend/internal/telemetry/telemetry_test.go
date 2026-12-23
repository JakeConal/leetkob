package telemetry

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestSubmissionIDRejectsEmptyLabID(t *testing.T) {
	const (
		validLab = "c39f7001-7d79-4434-bee1-582267f60cf6"
		validSub = "953e6eac-f952-4447-b543-cc82429db925"
	)

	rec := Recorder{Service: "api"}
	var gotInvalid, gotValid, gotOther string
	handler := rec.HTTP(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		BindHTTP(r.Context(), "not-a-uuid", validSub)
		gotInvalid = SubmissionID(r.Context(), "")

		BindHTTP(r.Context(), validLab, validSub)
		gotValid = SubmissionID(r.Context(), validLab)
		gotOther = SubmissionID(r.Context(), "")
		w.WriteHeader(http.StatusOK)
	}))
	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/v2/test", nil))

	if gotInvalid != "" {
		t.Fatalf("empty labID matched invalid bound lab: got %q, want empty", gotInvalid)
	}
	if gotValid != validSub {
		t.Fatalf("matching labID returned %q, want %q", gotValid, validSub)
	}
	if gotOther != "" {
		t.Fatalf("empty labID matched valid bound lab: got %q, want empty", gotOther)
	}
}

func TestSpanLogsPartialModelTokenCounts(t *testing.T) {
	var buf bytes.Buffer
	rec := &Recorder{
		Service: "worker",
		Log:     slog.New(slog.NewJSONHandler(&buf, nil)),
	}
	ctx := rec.Claim(context.Background(), CheckQueue, Link{}, "", "", "", 1, time.Time{}, time.Time{})
	buf.Reset()

	inputOnly := int64(42)
	_, span := Start(ctx, ModelCall)
	span.End(ctx, OK, Fields{Model: "test-model", ModelAttempt: 1, InputTokens: &inputOnly})

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("decode log: %v (%s)", err, buf.String())
	}
	if got, ok := entry["inputTokens"].(float64); !ok || int64(got) != inputOnly {
		t.Fatalf("inputTokens = %v, want %d", entry["inputTokens"], inputOnly)
	}
	if _, ok := entry["outputTokens"]; ok {
		t.Fatalf("unexpected outputTokens in log: %v", entry["outputTokens"])
	}

	buf.Reset()
	outputOnly := int64(17)
	_, span2 := Start(ctx, ModelCall)
	span2.End(ctx, OK, Fields{Model: "test-model", ModelAttempt: 2, OutputTokens: &outputOnly})

	entry = nil
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("decode log: %v (%s)", err, buf.String())
	}
	if got, ok := entry["outputTokens"].(float64); !ok || int64(got) != outputOnly {
		t.Fatalf("outputTokens = %v, want %d", entry["outputTokens"], outputOnly)
	}
	if _, ok := entry["inputTokens"]; ok {
		t.Fatalf("unexpected inputTokens in log: %v", entry["inputTokens"])
	}
}

func TestConstraintIDsAreLimitedToWorkerDecisionLogs(t *testing.T) {
	var logs bytes.Buffer
	rec := Recorder{Service: "worker", Log: slog.New(slog.NewJSONHandler(&logs, nil))}
	ctx := rec.Claim(t.Context(), CheckQueue, Link{}, "", "", "", 1, time.Now(), time.Now())
	for _, tc := range []struct {
		operation string
		ids       []string
		want      bool
	}{
		{HardRules, []string{"C1", "ban-sort_2"}, true},
		{ModelOffline, []string{"C2"}, true},
		{ModelCall, []string{"C2", "name@example.test"}, false},
		{HardRules, []string{"C1", "secret\ntext"}, false},
		{ModelCall, []string{"ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567"}, false},
		{CheckStore, []string{"C1"}, false},
	} {
		logs.Reset()
		_, span := Start(ctx, tc.operation)
		span.End(WithConstraintIDs(ctx, tc.ids), OK, Fields{})
		var event map[string]json.RawMessage
		if err := json.Unmarshal(logs.Bytes(), &event); err != nil {
			t.Fatal(err)
		}
		ids, present := event["constraintIds"]
		expected, _ := json.Marshal(tc.ids)
		if present != tc.want || (present && !bytes.Equal(ids, expected)) {
			t.Errorf("invalid constraint disclosure for %s: %s", tc.operation, ids)
		}
	}
}
