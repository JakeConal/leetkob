package checker

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

func TestBrokerGatewayTimeoutKeepsTheTimeoutCause(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusGatewayTimeout)
	}))
	defer server.Close()
	model, err := newBrokerModel(server.URL, "fixture.capability", true, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	_, err = model.Complete(context.Background(), semantic.CompletionRequest{
		UserJSON: `{"statement":"x","constraints":[{"id":"C1","text":"y"}],"source":"1|x\n"}`,
	})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("err = %v; want timeout rather than generic provider failure", err)
	}
}
