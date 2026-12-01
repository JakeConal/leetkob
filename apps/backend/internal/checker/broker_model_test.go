package checker

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/broker"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

func TestBrokerModelSendsOnlyClosedSanitizedRequestAndCapability(t *testing.T) {
	var gotPath, gotAuth, gotContentType string
	var got broker.Request
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		gotContentType = r.Header.Get("Content-Type")
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Fatalf("read broker body: %v", err)
		}
		if err := json.Unmarshal(body, &got); err != nil {
			t.Fatalf("decode broker body: %v", err)
		}
		_, _ = io.WriteString(w, `{"requestId":"brk_fixture","content":"{\"results\":[]}","usageKnown":true,"inputTokens":11,"outputTokens":7}`)
	}))
	defer server.Close()

	model, err := newBrokerModel(server.URL+"/v1/semantic", "fixture.capability", true, time.Second)
	if err != nil {
		t.Fatalf("newBrokerModel: %v", err)
	}
	response, err := model.Complete(context.Background(), semantic.CompletionRequest{
		System:          semantic.SystemPrompt,
		UserJSON:        `{"statement":"Return 1.","constraints":[{"id":"C1","text":"Use recursion"}],"source":"1|int main() { return 1; }\n"}`,
		MaxOutputTokens: 64,
	})
	if err != nil {
		t.Fatalf("Complete: %v", err)
	}
	if gotPath != "/v1/semantic" || gotAuth != "Bearer fixture.capability" || gotContentType != "application/json" {
		t.Fatalf("unexpected broker request: path=%q auth=%q content-type=%q", gotPath, gotAuth, gotContentType)
	}
	if got.Statement != "Return 1." || len(got.Constraints) != 1 || got.Constraints[0].ID != "C1" ||
		!strings.HasSuffix(got.Source, "\n") {
		t.Fatalf("broker received an unexpected request: %#v", got)
	}
	if response.Content != `{"results":[]}` || !response.TokensKnown || response.InputTokens != 11 ||
		response.OutputTokens != 7 || response.RequestID != "brk_fixture" {
		t.Fatalf("unexpected broker response: %#v", response)
	}
}

func TestBrokerModelForwardsRepairAsAControlFlag(t *testing.T) {
	var got broker.Request
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Fatalf("read broker body: %v", err)
		}
		if err := json.Unmarshal(body, &got); err != nil {
			t.Fatalf("decode broker body: %v", err)
		}
		_, _ = io.WriteString(w, `{"requestId":"brk_fixture","content":"{}","usageKnown":true}`)
	}))
	defer server.Close()

	model, err := newBrokerModel(server.URL+"/v1/semantic", "fixture.capability", true, time.Second)
	if err != nil {
		t.Fatalf("newBrokerModel: %v", err)
	}
	if _, err := model.Complete(context.Background(), semantic.CompletionRequest{
		UserJSON:        `{"statement":"x","constraints":[{"id":"C1","text":"y"}],"source":"1|x\n"}`,
		Repair:          true,
		MaxOutputTokens: 64,
	}); err != nil {
		t.Fatalf("Complete: %v", err)
	}
	if !got.Repair {
		t.Fatal("repair retry flag was not forwarded to the trusted broker")
	}
	if got.Statement != "x" || len(got.Constraints) != 1 || got.Constraints[0].ID != "C1" {
		t.Fatalf("broker received an unexpected repair request: %#v", got)
	}
}

func TestBrokerModelRejectsUnsafeEndpointAndPayload(t *testing.T) {
	if _, err := newBrokerModel("http://broker:8090/v1/semantic", "capability", false, time.Second); err == nil {
		t.Fatal("plaintext broker endpoint must require the isolated-network opt-in")
	}
	if _, err := newBrokerModel("https://user:pass@example.invalid/v1/semantic", "capability", true, time.Second); err == nil {
		t.Fatal("credential-bearing broker endpoint must be rejected")
	}
	if _, err := newBrokerModel("https://example.invalid/v1/semantic?target=other", "capability", true, time.Second); err == nil {
		t.Fatal("broker endpoint query must be rejected")
	}
	if _, err := newBrokerModel("https://example.invalid/v1/semantic", "not a capability", true, time.Second); err == nil {
		t.Fatal("whitespace-bearing capability must be rejected")
	}

	model, err := newBrokerModel("https://example.invalid/v1/semantic", "capability", true, time.Second)
	if err != nil {
		t.Fatalf("newBrokerModel: %v", err)
	}
	if _, err := model.Complete(context.Background(), semantic.CompletionRequest{
		UserJSON: `{"statement":"x","constraints":[],"source":"1|x\n","model":"other"}`,
	}); err == nil {
		t.Fatal("unknown broker request fields must be rejected before dispatch")
	}
}

func TestBrokerModeDoesNotReadProviderCredential(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	t.Setenv("CHECKER_ISOLATED_ANALYZER", "")
	t.Setenv("MODEL_URL", "")
	t.Setenv("MODEL_TOKEN", "")
	t.Setenv("MODEL_NAME", "fixture-model")
	t.Setenv("MODEL_BROKER_URL", "http://broker:8090/v1/semantic")
	t.Setenv("MODEL_BROKER_CAPABILITY", "fixture.capability")
	t.Setenv("MODEL_BROKER_ALLOW_PLAINTEXT", "1")
	t.Setenv("MODEL_INPUT_MICRO_USD_PER_TOKEN", "0")
	t.Setenv("MODEL_OUTPUT_MICRO_USD_PER_TOKEN", "0")
	t.Setenv("MODEL_MAX_INPUT_TOKENS", "120000")
	t.Setenv("MODEL_MAX_OUTPUT_TOKENS", "1500")

	engine, err := NewSemanticEngineFromEnv(nil)
	if err != nil {
		t.Fatalf("broker mode must not require a provider credential: %v", err)
	}
	if engine == nil {
		t.Fatal("broker mode returned no engine")
	}
}

func TestBrokerModeRequiresCapabilityAndModel(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	t.Setenv("MODEL_BROKER_URL", "https://broker.invalid/v1/semantic")
	t.Setenv("MODEL_BROKER_CAPABILITY", "")
	t.Setenv("MODEL_NAME", "")
	t.Setenv("MODEL_INPUT_MICRO_USD_PER_TOKEN", "0")
	t.Setenv("MODEL_OUTPUT_MICRO_USD_PER_TOKEN", "0")
	t.Setenv("MODEL_MAX_INPUT_TOKENS", "120000")
	t.Setenv("MODEL_MAX_OUTPUT_TOKENS", "1500")
	if _, err := NewSemanticEngineFromEnv(nil); err == nil {
		t.Fatal("broker mode must fail closed without a capability and model")
	}
}
