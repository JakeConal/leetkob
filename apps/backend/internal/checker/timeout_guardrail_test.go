package checker

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

// RunContext must use the same bounded HTTP call as the worker. The local
// provider blocks until the request context is canceled to expose deadline
// leaks in the real adapter/orchestration path.
func TestRunContextTotalSemanticDeadlineGuardrail(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	for _, tc := range []struct {
		name       string
		blockFirst bool
	}{
		{name: "blocked-initial-dispatch", blockFirst: true},
		{name: "blocked-repair-shares-deadline"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var dispatches atomic.Int32
			cancelled := make(chan struct{}, 1)
			doer := timeoutGuardrailDoer(func(r *http.Request) (*http.Response, error) {
				attempt := dispatches.Add(1)
				if attempt == 2 || tc.blockFirst {
					select {
					case <-r.Context().Done():
						select {
						case cancelled <- struct{}{}:
						default:
						}
					}
					return nil, r.Context().Err()
				}
				time.Sleep(230 * time.Millisecond)
				var body bytes.Buffer
				_ = json.NewEncoder(&body).Encode(map[string]any{
					"id": fmt.Sprintf("cli-timeout-%d", attempt),
					"choices": []any{map[string]any{"message": map[string]string{
						"content": `{"results":[`,
					}}},
					"usage": map[string]int{"prompt_tokens": 10, "completion_tokens": 2},
				})
				return &http.Response{
					StatusCode: http.StatusOK,
					Header:     make(http.Header),
					Body:       io.NopCloser(strings.NewReader(body.String())),
				}, nil
			})
			semantic, err := model.NewHTTPChecker(model.Config{
				BaseURL: "http://fake.invalid/v1", Model: "fake", Timeout: 300 * time.Millisecond, MaxOutputTokens: 64,
			}, model.WithHTTPClient(doer), model.WithAPIKeySource(func() (string, error) { return "fake", nil }))
			if err != nil {
				t.Fatal(err)
			}
			constraints := `[{"id":"S1","text":"Implement merge sort."}]`
			root := newDataset(t, constraints, "int main() { return 0; }\n")
			prices := budget.PriceSchedule{InputCentsPer1K: 1, OutputCentsPer1K: 1}
			output := filepath.Join(t.TempDir(), "predictions.jsonl")
			started := time.Now()
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			summary, err := RunContext(ctx, root, output, Options{
				Semantic: semantic, Budget: budget.NewService(newMemoryBudgetStore(), budget.SystemClock{}, prices),
				MaxOutputTokens: 64,
			})
			elapsed := time.Since(started)
			if err != nil {
				t.Fatalf("RunContext: %v", err)
			}
			if elapsed > 450*time.Millisecond {
				t.Fatalf("run took %s; configured total deadline is 300ms (+150ms scheduling tolerance)", elapsed)
			}
			wantDispatches := int32(2)
			if tc.blockFirst {
				wantDispatches = 1
			}
			if got := dispatches.Load(); got != wantDispatches {
				t.Fatalf("provider dispatches = %d; want %d (no extra provider retry)", got, wantDispatches)
			}
			select {
			case <-cancelled:
			case <-time.After(time.Second):
				t.Fatal("provider request was not canceled by the configured deadline")
			}
			if summary.Unsure != 1 || summary.UnsureCauses[string(model.CauseTimeout)] != 1 ||
				summary.Pass != 0 || summary.Violation != 0 || summary.ModelCalls != 1 {
				t.Fatalf("summary = %+v; want one timeout-caused unsure after one semantic call", summary)
			}
			predictions := readPredictions(t, output)
			if len(predictions) != 1 || predictions[0].Verdict != VerdictUnsure {
				t.Fatalf("predictions = %+v; want one unsure prediction", predictions)
			}
		})
	}
}

type timeoutGuardrailDoer func(*http.Request) (*http.Response, error)

func (d timeoutGuardrailDoer) Do(request *http.Request) (*http.Response, error) {
	return d(request)
}
