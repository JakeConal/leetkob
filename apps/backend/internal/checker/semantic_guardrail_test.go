package checker

import (
	"context"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

func TestLoggingModelBoundsCompleteSerializedRequestBeforeDispatch(t *testing.T) {
	inner := &countingSemanticModel{}
	model := &loggingModel{inner: inner, maxInput: int64(len("sys{}"))}
	request := semantic.CompletionRequest{System: "sys", UserJSON: "{}", MaxOutputTokens: 10}
	if _, err := model.Complete(context.Background(), request); err != nil {
		t.Fatalf("request exactly at configured byte bound: %v", err)
	}
	if inner.calls != 1 {
		t.Fatalf("dispatches at exact bound = %d, want 1", inner.calls)
	}

	request.UserJSON += " "
	if _, err := model.Complete(context.Background(), request); err == nil {
		t.Fatal("serialized request above priced input bound was accepted")
	}
	if inner.calls != 1 {
		t.Fatalf("oversized request reached transport; dispatches = %d, want 1", inner.calls)
	}
}

type countingSemanticModel struct{ calls int }

func (m *countingSemanticModel) Complete(context.Context, semantic.CompletionRequest) (semantic.ModelResponse, error) {
	m.calls++
	return semantic.ModelResponse{Content: `{"results":[]}`, TokensKnown: true, InputTokens: 1, OutputTokens: 1}, nil
}
