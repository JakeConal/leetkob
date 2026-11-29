package checker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

// RunContext is the CLI's real orchestration path. Each local fake-provider
// case repeats the invalid response for its one schema repair.
func TestRunContextStrictSchemaFailureAfterOneRepair(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	const validS1 = `{"constraintId":"S1","verdict":"pass","evidence":[]}`
	const validS2 = `{"constraintId":"S2","verdict":"pass","evidence":[]}`
	cases := []struct {
		name, content string
	}{
		{"malformed-json", `{"results":[`},
		{"fenced-json", "```json\n" + `{"results":[` + validS1 + `,` + validS2 + `]}` + "\n```"},
		{"prose-prefixed", "The result is " + `{"results":[` + validS1 + `,` + validS2 + `]}`},
		{"trailing-json", `{"results":[` + validS1 + `,` + validS2 + `]}{}`},
		{"unknown-field", `{"results":[{"constraintId":"S1","verdict":"pass","evidence":[],"extra":true},` + validS2 + `]}`},
		{"unknown-verdict", `{"results":[{"constraintId":"S1","verdict":"maybe","evidence":[]},` + validS2 + `]}`},
		{"missing-constraint", `{"results":[` + validS1 + `]}`},
		{"duplicate-constraint", `{"results":[` + validS1 + `,` + validS1 + `]}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var dispatches atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				attempt := dispatches.Add(1)
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id":      fmt.Sprintf("cli-%d", attempt),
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
			constraints := `[{"id":"S1","text":"Implement merge sort."},{"id":"S2","text":"Use a clear loop."}]`
			root := newDataset(t, constraints, "int main() { return 0; }\n")
			prices := budget.PriceSchedule{InputCentsPer1K: 1, OutputCentsPer1K: 1}
			output := filepath.Join(t.TempDir(), "predictions.jsonl")
			summary, err := RunContext(context.Background(), root, output, Options{
				Semantic: semantic, Budget: budget.NewService(newMemoryBudgetStore(), budget.SystemClock{}, prices),
				MaxOutputTokens: 64,
			})
			if err != nil {
				t.Fatal(err)
			}
			if got := dispatches.Load(); got != 2 {
				t.Fatalf("provider dispatches = %d; want exactly 2 (initial + one repair)", got)
			}
			if summary.Unsure != 2 || summary.UnsureCauses[string(model.CauseSchemaInvalid)] != 2 {
				t.Fatalf("summary = %+v; want two schema-caused unsure results", summary)
			}
			predictions := readPredictions(t, output)
			if len(predictions) != 2 {
				t.Fatalf("predictions = %+v; want both constraints", predictions)
			}
			for _, prediction := range predictions {
				if prediction.Verdict != VerdictUnsure {
					t.Fatalf("prediction = %+v; want unsure", prediction)
				}
			}
			if _, err := os.Stat(output); err != nil {
				t.Fatalf("prediction output missing: %v", err)
			}
		})
	}
}
