package semantic

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type deadlineBody struct{ ctx context.Context }

func (b deadlineBody) Read([]byte) (int, error) {
	<-b.ctx.Done()
	return 0, b.ctx.Err()
}

func (deadlineBody) Close() error { return nil }

func TestProviderBodyStallPreservesDeadlineCause(t *testing.T) {
	adapter := &HTTPAdapter{
		URL: "https://provider.example/v1/chat/completions", Model: "fixture-model",
		Client: &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			return &http.Response{
				StatusCode: http.StatusOK, Header: make(http.Header),
				Body: deadlineBody{ctx: r.Context()},
			}, nil
		})},
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()
	_, err := adapter.Complete(ctx, CompletionRequest{System: SystemPrompt, UserJSON: `{}`, MaxOutputTokens: 64})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("err=%v; body timeout was reported as generic provider failure", err)
	}
}

func TestMiniMaxRequestUsesLowReasoningWithoutChangingOtherModels(t *testing.T) {
	for _, model := range []string{"minimaxai/minimax-m3.1-flash", "configured-model"} {
		t.Run(model, func(t *testing.T) {
			adapter := &HTTPAdapter{
				URL: "https://provider.example/v1/chat/completions", Model: model,
				Client: &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
					var payload map[string]json.RawMessage
					if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
						t.Fatal(err)
					}
					var effort string
					if raw, ok := payload["reasoning_effort"]; ok {
						if err := json.Unmarshal(raw, &effort); err != nil {
							t.Fatal(err)
						}
					}
					if model == "minimaxai/minimax-m3.1-flash" && effort != "low" {
						t.Fatalf("reasoning_effort = %q, want low", effort)
					}
					if model != "minimaxai/minimax-m3.1-flash" && effort != "" {
						t.Fatalf("unexpected provider-specific setting for %s", model)
					}
					var limit int64
					if err := json.Unmarshal(payload["max_tokens"], &limit); err != nil || limit != 2048 {
						t.Fatalf("max_tokens = %d, err = %v; token bound changed", limit, err)
					}
					return &http.Response{
						StatusCode: http.StatusOK, Header: make(http.Header),
						Body: io.NopCloser(strings.NewReader(`{"id":"fixture","choices":[{"message":{"content":"{}"}}]}`)),
					}, nil
				})},
			}
			if _, err := adapter.Complete(context.Background(), CompletionRequest{
				System: SystemPrompt, UserJSON: `{}`, MaxOutputTokens: 2048,
			}); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestRetryAfterLargeIntegerDoesNotOverflowDelay(t *testing.T) {
	for _, value := range []string{"31", "9223372036854775807"} {
		if got := retryAfterDelay(value); got != 30*time.Second {
			t.Fatalf("Retry-After %q = %v, want 30s", value, got)
		}
	}
}
