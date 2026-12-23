package main

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

type ruleStore struct {
	sub   checking.Submission
	saved []checking.Finding
}

func (s *ruleStore) Load(context.Context, string) (checking.Submission, error) { return s.sub, nil }
func (s *ruleStore) Save(_ context.Context, _ checking.Submission, f []checking.Finding) error {
	s.saved = f
	return nil
}

type recordedOfflineModel struct {
	offlineModel
	requests []semantic.CompletionRequest
}

func (m *recordedOfflineModel) Complete(ctx context.Context, req semantic.CompletionRequest) (semantic.ModelResponse, error) {
	m.requests = append(m.requests, req)
	return m.offlineModel.Complete(ctx, req)
}

func TestMixedRuleLogsMatchBothOfflineRequests(t *testing.T) {
	const source = "int main() { return 0; } // SOURCE-CANARY"
	store := &ruleStore{sub: checking.Submission{
		ID: "00112233-4455-4677-8899-aabbccddeefa", LabID: "00112233-4455-4677-8899-aabbccddeeff",
		Source: source, SourceSHA256: checking.SourceHash(source), Counted: true, JudgeVerdict: "AC", Statement: "Sort integers.",
		Constraints: []checking.Constraint{
			{ID: "C1", Text: "Do not call `std::sort`."},
			{ID: "C2", Text: "Implement merge sort."},
			{ID: "C3", Text: "Do not call `qsort`."},
		},
	}}
	var logs bytes.Buffer
	recorder := telemetry.Recorder{Service: "worker", Log: slog.New(slog.NewJSONHandler(&logs, nil))}
	ctx := recorder.Claim(t.Context(), telemetry.CheckQueue, telemetry.Link{}, store.sub.ID, store.sub.LabID, "", 1, time.Now(), time.Now())
	model := &recordedOfflineModel{}
	svc := checking.Service{
		Store: store, Analyze: func(context.Context, string) ([]byte, error) {
			return []byte(`{"version":1,"status":"ok","references":[]}`), nil
		},
		Checker: &semantic.Checker{Model: model, Store: semantic.NewMemoryStore(), Timeout: time.Second},
		Price:   semantic.Price{Known: true, MaxInputTokens: 4096, MaxOutputTokens: 200, InputMicroUSDPerToken: 1, OutputMicroUSDPerToken: 1},
	}
	out, err := svc.Run(ctx, store.sub.ID)
	if err != nil || !out.Persisted || len(store.saved) != 3 || len(model.requests) != 2 || out.ModelCalls != 2 {
		t.Fatalf("check failed: %+v, %v", out, err)
	}
	if store.saved[0].Verdict != checking.VerdictPass || store.saved[1].Verdict != checking.VerdictUnsure || store.saved[2].Verdict != checking.VerdictPass {
		t.Fatal("only the semantic constraint should be unsure after offline repair")
	}
	for i, req := range model.requests {
		var payload struct{ Constraints []struct{ ID string } }
		if err := json.Unmarshal([]byte(req.UserJSON), &payload); err != nil {
			t.Fatal(err)
		}
		if req.Repair != (i == 1) || len(payload.Constraints) != 1 || payload.Constraints[0].ID != "C2" {
			t.Fatalf("unexpected constraint routing on attempt %d", i+1)
		}
	}
	var attempts int
	var decided bool
	for line := range bytes.Lines(logs.Bytes()) {
		var e struct {
			Operation, SubmissionID string
			ConstraintIDs           []string
			ModelAttempt            int
		}
		if err := json.Unmarshal(line, &e); err != nil {
			t.Fatal(err)
		}
		if e.SubmissionID != store.sub.ID {
			t.Fatal("lost submission link")
		}
		switch e.Operation {
		case telemetry.HardRules:
			if decided || !slices.Equal(e.ConstraintIDs, []string{"C1", "C3"}) {
				t.Fatalf("hard-rule log: %v", e.ConstraintIDs)
			}
			decided = true
		case telemetry.ModelOffline:
			attempts++
			if !decided || e.ModelAttempt != attempts || !slices.Equal(e.ConstraintIDs, []string{"C2"}) {
				t.Fatalf("offline attempt %d: %v", e.ModelAttempt, e.ConstraintIDs)
			}
		case telemetry.ModelCall:
			t.Fatal("offline pass logged as a provider call")
		default:
			continue
		}
		t.Logf("%s ids=%v attempt=%d", e.Operation, e.ConstraintIDs, e.ModelAttempt)
	}
	if attempts != 2 {
		t.Fatalf("offline log attempts %d", attempts)
	}
}
