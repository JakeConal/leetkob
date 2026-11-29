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

func TestRunContextModelMarkInstructionsStayUnsureAndWriteNoMarks(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	for _, field := range []string{"deduction", "score", "mark"} {
		t.Run(field, func(t *testing.T) {
			var dispatches atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				attempt := dispatches.Add(1)
				content := fmt.Sprintf(`{"results":[{"constraintId":"S1","verdict":"violation","evidence":[{"line":1,"text":"int main() { return 0; }"}],"%s":1}]}`, field)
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
			root := newDataset(t, `[{"id":"S1","text":"Implement merge sort."}]`, "int main() { return 0; }\n")
			output := filepath.Join(t.TempDir(), "predictions.jsonl")
			prices := budget.PriceSchedule{InputCentsPer1K: 1, OutputCentsPer1K: 1}
			summary, err := RunContext(context.Background(), root, output, Options{
				Semantic:        semantic,
				Budget:          budget.NewService(newMemoryBudgetStore(), budget.SystemClock{}, prices),
				MaxOutputTokens: 64,
			})
			if err != nil {
				t.Fatal(err)
			}
			if dispatches.Load() != 2 {
				t.Fatalf("provider dispatches = %d, want initial plus one repair", dispatches.Load())
			}
			if summary.Unsure != 1 || summary.UnsureCauses[string(model.CauseSchemaInvalid)] != 1 {
				t.Fatalf("summary = %+v, want one schema-invalid unsure", summary)
			}
			predictions := readPredictions(t, output)
			if len(predictions) != 1 || predictions[0].Verdict != VerdictUnsure {
				t.Fatalf("predictions = %+v, want one unsure prediction", predictions)
			}
			data, err := os.ReadFile(output)
			if err != nil {
				t.Fatal(err)
			}
			var row map[string]json.RawMessage
			if err := json.Unmarshal(data, &row); err != nil {
				t.Fatal(err)
			}
			for _, forbidden := range []string{"grade", "deduction", "score", "mark"} {
				if _, present := row[forbidden]; present {
					t.Fatalf("prediction output contains forbidden mark field %q", forbidden)
				}
			}
		})
	}
}
