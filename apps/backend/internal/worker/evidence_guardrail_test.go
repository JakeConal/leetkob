package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/checker"
	"github.com/JakeConal/leetkob/backend/internal/model"
	"github.com/JakeConal/leetkob/backend/internal/sanitize"
)

func TestWorkerMapsOnlyExactSanitizedLineToOriginal(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	original := "  int value = student@example.test; // preserve original comment\r\n"
	originalLine := strings.TrimSuffix(strings.TrimSuffix(original, "\n"), "\r")
	tests := []struct {
		name, source, citationMode string
		line                       int
		want                       string
	}{
		{name: "exact sanitized full line maps to original", source: original, citationMode: "full", line: 1, want: originalLine},
		{name: "substring rejected", source: original, citationMode: "trimmed", line: 1},
		{name: "wrong line rejected", source: "int first = 1;\nint second = 2;\n", citationMode: "wrong-line", line: 2},
		{name: "comment-only line rejected", source: "// only a comment\nint value = 1;\n", citationMode: "full", line: 1},
		{name: "stripped comment support rejected", source: "int value = 1; // only comment support\n", citationMode: "trimmed", line: 1},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			sanitizedResult, err := sanitize.Source(tc.source, []string{"student@example.test"})
			if err != nil || sanitizedResult.Unsafe {
				t.Fatalf("sanitize fixture: result=%+v err=%v", sanitizedResult, err)
			}
			lines := strings.Split(strings.TrimSuffix(strings.ReplaceAll(sanitizedResult.Source, "\r\n", "\n"), "\n"), "\n")
			citation := lines[tc.line-1]
			if tc.citationMode == "wrong-line" {
				citation = lines[0]
			} else if tc.citationMode == "trimmed" {
				citation = strings.TrimSpace(citation)
			}
			var calls atomic.Int32
			provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				calls.Add(1)
				content := fmt.Sprintf(`{"results":[{"constraintId":"semantic","verdict":"violation","evidence":[{"line":%d,"text":%q}]}]}`, tc.line, citation)
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id":      "req-worker-evidence",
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
			pipeline := NewPipeline(CheckOptions{
				Semantic: semantic, Budget: budget.NewService(&memorySpend{}, budget.SystemClock{}, prices),
				Prices: prices, Identities: []string{"student@example.test"},
			})
			outcome, err := pipeline.Check(context.Background(), postgres.CheckInput{
				LabID: "lab-evidence", Statement: "Implement value.", Source: tc.source,
				Constraints: []postgres.CheckConstraint{{ID: "semantic", Text: "Use an integer."}},
			})
			if err != nil {
				t.Fatalf("pipeline check: %v", err)
			}
			if calls.Load() != 1 {
				t.Fatalf("provider dispatches = %d, want one (no evidence retry)", calls.Load())
			}
			finding := outcome.Findings[0]
			if tc.want == "" {
				if finding.Verdict != string(checker.VerdictUnsure) {
					t.Fatalf("verdict = %q, want unsure; finding=%+v", finding.Verdict, finding)
				}
				if finding.UnsureCause == nil || *finding.UnsureCause != checker.CauseEvidenceInvalid {
					t.Fatalf("unsure cause = %v, want %q", finding.UnsureCause, checker.CauseEvidenceInvalid)
				}
				if len(finding.Evidence) != 0 {
					t.Fatalf("unsupported evidence was persisted: %+v", finding.Evidence)
				}
			} else if finding.Verdict != string(checker.VerdictViolation) || len(finding.Evidence) != 1 || finding.Evidence[0].Text != tc.want || strings.Contains(finding.Evidence[0].Text, "account_redacted") {
				t.Fatalf("mapped evidence = %+v, want exact original line %q", finding.Evidence, tc.want)
			}
		})
	}
}
