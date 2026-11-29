package checker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

func TestRunContextEvidenceGuardrailAndOriginalLineMapping(t *testing.T) {
	tests := []struct {
		name, source, citationMode string
		line                       int
		wantOriginal               string
	}{
		{
			name: "exact sanitized line maps to original", source: "  int value = student@example.test; // original comment\r\n",
			citationMode: "full", line: 1,
			wantOriginal: "  int value = student@example.test; // original comment",
		},
		{
			name: "substring rejected", source: "  int value = student@example.test; // original comment\n",
			citationMode: "trimmed", line: 1,
		},
		{
			name: "wrong line rejected", source: "int first = 1;\nint second = 2;\n",
			citationMode: "wrong-line", line: 2,
		},
		{
			name: "comment-only support rejected", source: "// comment only\nint value = 1;\n",
			citationMode: "full", line: 1,
		},
		{
			name: "stripped comment support rejected", source: "int value = 1; // trailing support\n",
			citationMode: "trimmed", line: 1,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			clearModelEnv(t)
			t.Setenv("MODEL_OFF", "0")
			root := newDataset(t, `[{"id":"S1","text":"Keep the implementation simple."}]`, tc.source)
			var calls atomic.Int32
			provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				var request struct {
					Messages []struct {
						Content string `json:"content"`
					} `json:"messages"`
				}
				if err := json.NewDecoder(r.Body).Decode(&request); err != nil || len(request.Messages) < 2 {
					t.Errorf("decode fake request: err=%v messages=%d", err, len(request.Messages))
					w.WriteHeader(http.StatusBadRequest)
					return
				}
				var prompt struct {
					Source string `json:"source"`
				}
				if err := json.Unmarshal([]byte(request.Messages[1].Content), &prompt); err != nil {
					t.Errorf("decode prompt: %v", err)
					w.WriteHeader(http.StatusBadRequest)
					return
				}
				lines := strings.Split(strings.TrimSuffix(strings.ReplaceAll(prompt.Source, "\r\n", "\n"), "\n"), "\n")
				citation := lines[tc.line-1]
				switch tc.citationMode {
				case "trimmed":
					citation = strings.TrimSpace(citation)
				case "wrong-line":
					citation = lines[0]
				}
				content := fmt.Sprintf(`{"results":[{"constraintId":"S1","verdict":"violation","evidence":[{"line":%d,"text":%q}]}]}`, tc.line, citation)
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id":      "req-cli-evidence",
					"choices": []any{map[string]any{"message": map[string]string{"content": content}}},
					"usage":   map[string]int{"prompt_tokens": 10, "completion_tokens": 5},
				})
			}))
			t.Cleanup(provider.Close)
			semantic, err := model.NewHTTPChecker(model.Config{
				BaseURL: provider.URL, Model: "fake", Timeout: time.Second, MaxOutputTokens: 64,
			}, model.WithHTTPClient(provider.Client()), model.WithAPIKeySource(func() (string, error) { return "synthetic", nil }))
			if err != nil {
				t.Fatal(err)
			}
			prices := budget.PriceSchedule{InputCentsPer1K: 1, OutputCentsPer1K: 1}
			output := filepath.Join(t.TempDir(), "predictions.jsonl")
			summary, err := RunContext(context.Background(), root, output, Options{
				Semantic: semantic, Budget: budget.NewService(newMemoryBudgetStore(), budget.SystemClock{}, prices),
				MaxOutputTokens: 64, Identities: []string{"student@example.test"},
			})
			if err != nil {
				t.Fatalf("RunContext: %v", err)
			}
			if calls.Load() != 1 || summary.ModelCalls != 1 {
				t.Fatalf("provider calls/summary = %d/%d, want one dispatch and no evidence repair", calls.Load(), summary.ModelCalls)
			}
			got := byPair(readPredictions(t, output))["sample/s01\x00S1"]
			if tc.wantOriginal != "" {
				if got.Verdict != VerdictViolation || len(got.Evidence) != 1 || got.Evidence[0].Line != 1 || got.Evidence[0].Text != tc.wantOriginal {
					t.Fatalf("prediction = %+v, want violation with exact original full line", got)
				}
			} else {
				if got.Verdict != VerdictUnsure || len(got.Evidence) != 0 {
					t.Fatalf("prediction = %+v, want unsure with empty evidence", got)
				}
				if summary.UnsureCauses[CauseEvidenceInvalid] != 1 {
					t.Fatalf("unsure causes = %v, want one evidence-invalid result", summary.UnsureCauses)
				}
			}
		})
	}
}
