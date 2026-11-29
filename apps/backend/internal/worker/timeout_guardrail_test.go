package worker

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

// These exercise the real HTTP adapter through Pipeline.Check. A cancellation-
// aware local provider proves the deadline bounds transport, not just a mock.
func TestPipelineTotalSemanticDeadlineGuardrail(t *testing.T) {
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
					"id": fmt.Sprintf("worker-timeout-%d", attempt),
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
			prices := knownPrices()
			started := time.Now()
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			outcome, err := NewPipeline(CheckOptions{
				Semantic: semantic, Budget: budget.NewService(&memorySpend{}, budget.SystemClock{}, prices),
				Prices: prices,
			}).Check(ctx, checkInput(semanticConstraint()))
			elapsed := time.Since(started)
			if err != nil {
				t.Fatalf("Pipeline.Check: %v", err)
			}
			if elapsed > 450*time.Millisecond {
				t.Fatalf("call took %s; configured total deadline is 300ms (+150ms scheduling tolerance)", elapsed)
			}
			if got := dispatches.Load(); got != map[bool]int32{true: 1, false: 2}[tc.blockFirst] {
				t.Fatalf("provider dispatches = %d; want no dispatch beyond the blocked initial call or single repair", got)
			}
			select {
			case <-cancelled:
			case <-time.After(time.Second):
				t.Fatal("provider request was not canceled by the configured deadline")
			}
			if len(outcome.Findings) != 1 || outcome.Findings[0].Verdict != "unsure" ||
				outcome.Findings[0].UnsureCause == nil || *outcome.Findings[0].UnsureCause != string(model.CauseTimeout) {
				t.Fatalf("findings = %+v; want timeout-caused unsure", outcome.Findings)
			}
			if len(outcome.Calls) != 1 {
				t.Fatalf("call provenance = %+v; want one bounded call record", outcome.Calls)
			}
			wantRequestID := ""
			if !tc.blockFirst {
				wantRequestID = "worker-timeout-1"
			}
			if outcome.Calls[0].ProviderRequestID != wantRequestID {
				t.Fatalf("provider request ID = %q; want %q", outcome.Calls[0].ProviderRequestID, wantRequestID)
			}
		})
	}
}

type timeoutGuardrailDoer func(*http.Request) (*http.Response, error)

func (d timeoutGuardrailDoer) Do(request *http.Request) (*http.Response, error) {
	return d(request)
}
