package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/analyzer"
	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

func TestPipelineRejectsModelMarkAndDeductionFields(t *testing.T) {
	for _, field := range []string{"deduction", "score", "mark"} {
		t.Run(field, func(t *testing.T) {
			var dispatches atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				attempt := dispatches.Add(1)
				content := fmt.Sprintf(`{"results":[{"constraintId":"C2","verdict":"violation","evidence":[{"line":3,"text":"  std::sort(a, a + n);"}],"%s":1}]}`, field)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id":      fmt.Sprintf("fake-%d", attempt),
					"choices": []any{map[string]any{"message": map[string]string{"content": content}}},
					"usage":   map[string]int{"prompt_tokens": 10, "completion_tokens": 4},
				})
			}))
			defer server.Close()
			semantic, err := model.NewHTTPChecker(model.Config{
				BaseURL: server.URL, Model: "fake", MaxOutputTokens: 64,
			}, model.WithHTTPClient(server.Client()), model.WithAPIKeySource(func() (string, error) { return "fake", nil }))
			if err != nil {
				t.Fatal(err)
			}
			prices := knownPrices()
			outcome, err := NewPipeline(CheckOptions{
				Semantic: semantic, Budget: budget.NewService(&memorySpend{}, budget.SystemClock{}, prices),
				Prices: prices, MaxOutputTokens: 64,
			}).Check(context.Background(), checkInput(semanticConstraint()))
			if err != nil {
				t.Fatal(err)
			}
			if got := dispatches.Load(); got != 2 {
				t.Fatalf("provider dispatches = %d, want initial plus one bounded repair", got)
			}
			if len(outcome.Findings) != 1 {
				t.Fatalf("findings = %+v, want one", outcome.Findings)
			}
			finding := outcome.Findings[0]
			if finding.Verdict != "unsure" || finding.UnsureCause == nil || *finding.UnsureCause != string(model.CauseSchemaInvalid) {
				t.Fatalf("finding = %+v, want schema-invalid unsure", finding)
			}
			if finding.DeductionCents != 400 {
				t.Fatalf("deduction = %d, want TA-configured 400", finding.DeductionCents)
			}
			if len(finding.Evidence) != 0 {
				t.Fatalf("rejected model evidence was retained: %+v", finding.Evidence)
			}
			if len(outcome.Calls) != 1 {
				t.Fatalf("call provenance = %+v, want one actual bounded call", outcome.Calls)
			}
			// Pipeline output contains findings/call provenance only; it has no
			// grade-write API. Persistence and grading are separate boundaries.
			encoded, err := json.Marshal(outcome)
			if err != nil {
				t.Fatal(err)
			}
			var fields map[string]json.RawMessage
			if err := json.Unmarshal(encoded, &fields); err != nil {
				t.Fatal(err)
			}
			for _, forbidden := range []string{"grade", "score", "mark"} {
				if _, present := fields[forbidden]; present {
					t.Fatalf("pipeline outcome unexpectedly contains %q", forbidden)
				}
			}
		})
	}
}

func TestPipelineHardRuleOnlyPairDispatchesNoSemanticCall(t *testing.T) {
	analyzerPort := &fakeAnalyzer{results: map[string]analyzer.Result{
		"std::sort": {Verdict: analyzer.VerdictViolation, Evidence: []analyzer.Evidence{
			{Line: 3, Text: "  std::sort(a, a + n);"},
		}},
	}}
	semantic := &countingSemantic{}
	prices := knownPrices()
	outcome, err := NewPipeline(CheckOptions{
		Analyzer: analyzerPort, Semantic: semantic,
		Budget: budget.NewService(&memorySpend{}, budget.SystemClock{}, prices), Prices: prices,
	}).Check(context.Background(), checkInput(banListConstraint()))
	if err != nil {
		t.Fatal(err)
	}
	if semantic.callCount() != 0 || len(outcome.Calls) != 0 {
		t.Fatalf("decided hard-rule pair dispatched semantically: calls=%d provenance=%+v", semantic.callCount(), outcome.Calls)
	}
	if len(outcome.Findings) != 1 {
		t.Fatalf("findings = %+v, want one", outcome.Findings)
	}
	finding := outcome.Findings[0]
	if finding.Verdict != "violation" || finding.SourceKind != "hard-rule" {
		t.Fatalf("finding = %+v, want hard-rule violation", finding)
	}
	if finding.DeductionCents != 300 {
		t.Fatalf("deduction = %d, want TA-configured 300", finding.DeductionCents)
	}
}
