package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

// Exercise the actual pipeline and HTTP adapter together. Each case uses a
// local fake provider and repeats its invalid response for the single repair.
func TestPipelineStrictSchemaFailureAfterOneRepair(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	const validC2 = `{"constraintId":"C2","verdict":"pass","evidence":[]}`
	const validC3 = `{"constraintId":"C3","verdict":"pass","evidence":[]}`
	cases := []struct {
		name, content string
	}{
		{"malformed-json", `{"results":[`},
		{"fenced-json", "```json\n" + `{"results":[` + validC2 + `,` + validC3 + `]}` + "\n```"},
		{"prose-prefixed", "The result is " + `{"results":[` + validC2 + `,` + validC3 + `]}`},
		{"trailing-json", `{"results":[` + validC2 + `,` + validC3 + `]}{}`},
		{"unknown-field", `{"results":[{"constraintId":"C2","verdict":"pass","evidence":[],"extra":true},` + validC3 + `]}`},
		{"unknown-verdict", `{"results":[{"constraintId":"C2","verdict":"maybe","evidence":[]},` + validC3 + `]}`},
		{"missing-constraint", `{"results":[` + validC2 + `]}`},
		{"duplicate-constraint", `{"results":[` + validC2 + `,` + validC2 + `]}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var dispatches atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				attempt := dispatches.Add(1)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id":      fmt.Sprintf("fake-%d", attempt),
					"choices": []any{map[string]any{"message": map[string]string{"content": tc.content}}},
					"usage":   map[string]int{"prompt_tokens": 12, "completion_tokens": 4},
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
				Prices: prices,
			}).Check(context.Background(), checkInput(semanticConstraint(), postgres.CheckConstraint{
				ID: "C3", Text: "Use a clear loop.", DeductionCents: 100, Revision: 1,
			}))
			if err != nil {
				t.Fatal(err)
			}
			if got := dispatches.Load(); got != 2 {
				t.Fatalf("provider dispatches = %d; want exactly 2 (initial + one repair)", got)
			}
			if len(outcome.Findings) != 2 {
				t.Fatalf("findings = %+v; want both requested constraints", outcome.Findings)
			}
			for _, finding := range outcome.Findings {
				if finding.Verdict != "unsure" || finding.UnsureCause == nil ||
					*finding.UnsureCause != string(model.CauseSchemaInvalid) {
					t.Fatalf("finding = %+v; want schema-caused unsure", finding)
				}
			}
			if len(outcome.Calls) != 1 || outcome.Calls[0].ProviderRequestID != "fake-2" {
				t.Fatalf("call provenance = %+v; want final bounded repair dispatch", outcome.Calls)
			}
		})
	}
}
