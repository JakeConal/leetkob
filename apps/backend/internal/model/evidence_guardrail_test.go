package model_test

import (
	"context"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/model"
)

func TestEvidenceRequiresExactSanitizedFullLineWithoutRetry(t *testing.T) {
	tests := []struct {
		name, source, evidence string
		line                   int
		wantCause              model.UnsureCause
	}{
		{name: "substring", source: "  int value = 1;  ", evidence: "value = 1;", line: 1, wantCause: model.CauseEvidenceInvalid},
		{name: "wrong line despite duplicate text", source: "int value = 1;\nint other = 2;", evidence: "int value = 1;", line: 2, wantCause: model.CauseEvidenceInvalid},
		{name: "comment-only sanitized line", source: "     ", evidence: "     ", line: 1, wantCause: model.CauseEvidenceInvalid},
		{name: "stripped comment portion", source: "int value = 1;        ", evidence: "int value = 1;", line: 1, wantCause: model.CauseEvidenceInvalid},
		{name: "leading whitespace omitted", source: "  int value = 1;", evidence: "int value = 1;", line: 1, wantCause: model.CauseEvidenceInvalid},
		{name: "CRLF-normalized full line", source: "int first;\r\nint second;", evidence: "int second;", line: 2},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var calls atomic.Int32
			server := newServer(t, func(w http.ResponseWriter, _ *http.Request) {
				calls.Add(1)
				content := fmt.Sprintf(`{"results":[{"constraintId":"C1","verdict":"violation","evidence":[{"line":%d,"text":%q}]}]}`, tc.line, tc.evidence)
				writeCompletion(t, w, "req-evidence", content)
			})
			checker := newChecker(t, server, model.Config{})
			result, err := checker.Check(context.Background(), model.Request{
				Statement: "statement", Source: tc.source,
				Constraints: []model.Constraint{{ID: "C1", Text: "constraint"}},
			})
			if err != nil {
				t.Fatalf("Check: %v", err)
			}
			if tc.wantCause != "" {
				if result.Cause != tc.wantCause || len(result.Constraints) != 1 ||
					result.Constraints[0].Verdict != model.VerdictUnsure ||
					result.Constraints[0].Cause != tc.wantCause {
					t.Fatalf("result = %+v, want evidence-caused unsure", result)
				}
			} else if result.Cause != "" || result.Constraints[0].Verdict != model.VerdictViolation {
				t.Fatalf("result = %+v, want accepted exact full-line evidence", result)
			}
			if result.Attempts != 1 || calls.Load() != 1 {
				t.Fatalf("attempts/calls = %d/%d, evidence failure must not retry", result.Attempts, calls.Load())
			}
		})
	}
}
