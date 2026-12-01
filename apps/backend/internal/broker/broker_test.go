package broker

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

const (
	fixtureToken      = "SYNTHETIC-PROVIDER-KEY-NOT-A-LIVE-CREDENTIAL"
	fixtureCapability = "0123456789abcdef0123456789abcdef"
	fixtureModel      = "fixture-model"
	fixtureEndpoint   = "https://provider.example/v1/chat/completions"
	fixtureSource     = "1|int f(int x) { return x ? f(x-1) : 0; }\n"
	fixtureContent    = `{"results":[{"constraintId":"C1","verdict":"pass","evidence":[]}]}`
	fixtureRequestID  = "synthetic-provider-request"
	promptCanary      = "SYNTHETIC-PROMPT-CANARY"
	providerURLPrefix = "https://provider.example"
)

var fixtureNow = time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)

type fakeProvider struct {
	mu       sync.Mutex
	calls    int
	requests []*http.Request
	bodies   []string
	respond  func(*http.Request, string) (*http.Response, error)
}

func (f *fakeProvider) RoundTrip(req *http.Request) (*http.Response, error) {
	f.mu.Lock()
	f.calls++
	raw, err := io.ReadAll(req.Body)
	if err != nil {
		f.mu.Unlock()
		return nil, err
	}
	f.requests = append(f.requests, req)
	f.bodies = append(f.bodies, string(raw))
	respond := f.respond
	f.mu.Unlock()
	if respond != nil {
		return respond(req, string(raw))
	}
	return fakeProviderResponse(fixtureContent, 40, 15, true), nil
}

func (f *fakeProvider) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls
}

func (f *fakeProvider) request(index int) (*http.Request, string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if index < 0 || index >= len(f.requests) {
		return nil, ""
	}
	return f.requests[index], f.bodies[index]
}

func newTestBroker(t *testing.T, mutate func(*Config)) (*Broker, *fakeProvider, *bytes.Buffer) {
	t.Helper()
	logs := &bytes.Buffer{}
	provider := &fakeProvider{}
	cfg := Config{
		ProviderURL:   fixtureEndpoint,
		AllowedHosts:  []string{"provider.example"},
		Model:         fixtureModel,
		AllowedModels: []string{fixtureModel},
		Token:         fixtureToken,
		CapabilityKey: []byte(fixtureCapability),
		Transport:     provider,
		Price:         semantic.Price{Known: true, MaxInputTokens: 4096, MaxOutputTokens: 64, InputMicroUSDPerToken: 1, OutputMicroUSDPerToken: 1},
		Timeout:       time.Second,
		// General broker tests use a nanosecond pacing interval. Dedicated
		// pacing tests exercise meaningful delays and cancellation bounds.
		MinRequestInterval:     time.Nanosecond,
		RateLimitCooldown:      time.Nanosecond,
		MaxRequestBytes:        8192,
		MaxStatementBytes:      4096,
		MaxSourceBytes:         4096,
		MaxConstraintTextBytes: 512,
		MaxConstraints:         8,
		LabCapMicroUSD:         20_000,
		RunCapMicroUSD:         10_000,
		MaxCallsPerLab:         20,
		MaxCallsPerRun:         10,
		ProvenanceLimit:        16,
		CapabilityTTL:          time.Hour,
		Logger:                 slog.New(slog.NewJSONHandler(logs, nil)),
		Now:                    func() time.Time { return fixtureNow },
	}
	if mutate != nil {
		mutate(&cfg)
	}
	b, err := New(cfg)
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return b, provider, logs
}

func fixtureRequest() Request {
	return Request{
		Statement:   "Keep the function linear.",
		Constraints: []Constraint{{ID: "C1", Text: "Keep the function linear."}},
		Source:      fixtureSource,
	}
}

func encodedRequest(t *testing.T, request any) []byte {
	t.Helper()
	raw, err := json.Marshal(request)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func issue(t *testing.T, b *Broker, run, lab string) string {
	t.Helper()
	token, err := b.IssueRun(Grant{RunID: run, LabID: lab})
	if err != nil {
		t.Fatalf("IssueRun: %v", err)
	}
	return token
}

func perform(b *Broker, token string, body []byte) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/v1/semantic", bytes.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	recorder := httptest.NewRecorder()
	b.Handler().ServeHTTP(recorder, request)
	return recorder
}

func performWithHeaders(b *Broker, token string, body []byte, headers map[string]string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/v1/semantic", bytes.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	recorder := httptest.NewRecorder()
	b.Handler().ServeHTTP(recorder, request)
	return recorder
}

func fakeProviderResponse(content string, input, output int64, usage bool) *http.Response {
	payload := map[string]any{
		"id":      fixtureRequestID,
		"choices": []any{map[string]any{"message": map[string]string{"content": content}}},
	}
	if usage {
		payload["usage"] = map[string]int64{"prompt_tokens": input, "completion_tokens": output}
	}
	raw, _ := json.Marshal(payload)
	return &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(raw))}
}

func TestBrokerForwardsOneFixedSanitizedRequest(t *testing.T) {
	b, provider, logs := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")
	recorder := perform(b, token, encodedRequest(t, fixtureRequest()))
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if provider.count() != 1 {
		t.Fatalf("provider calls = %d, want 1", provider.count())
	}
	request, raw := provider.request(0)
	if request.Method != http.MethodPost || request.URL.String() != fixtureEndpoint {
		t.Fatalf("provider request = %s %s, want POST %s", request.Method, request.URL, fixtureEndpoint)
	}
	if got := request.Header.Get("Authorization"); got != "Bearer "+fixtureToken {
		t.Fatalf("provider authorization = %q", got)
	}
	if strings.Contains(raw, fixtureToken) {
		t.Fatal("provider key was placed in the provider request body")
	}
	var envelope map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &envelope); err != nil || len(envelope) != 3 {
		t.Fatalf("provider envelope = %s err=%v, want exactly model, messages and max_tokens", raw, err)
	}
	for _, key := range []string{"model", "messages", "max_tokens"} {
		if _, ok := envelope[key]; !ok {
			t.Fatalf("provider envelope missing %s", key)
		}
	}
	var model string
	if err := json.Unmarshal(envelope["model"], &model); err != nil || model != fixtureModel {
		t.Fatalf("provider model = %q err=%v, want configured model", model, err)
	}
	var maxTokens int64
	if err := json.Unmarshal(envelope["max_tokens"], &maxTokens); err != nil || maxTokens != 64 {
		t.Fatalf("max_tokens = %d err=%v", maxTokens, err)
	}
	var messages []struct {
		Role    string `json:"role"`
		Content string `json:"content"`
	}
	if err := json.Unmarshal(envelope["messages"], &messages); err != nil || len(messages) != 2 {
		t.Fatalf("messages = %+v err=%v", messages, err)
	}
	if messages[0].Role != "system" || messages[0].Content != semantic.SystemPrompt {
		t.Fatal("the fixed system prompt was not used")
	}
	var user map[string]json.RawMessage
	if err := json.Unmarshal([]byte(messages[1].Content), &user); err != nil || len(user) != 3 {
		t.Fatalf("user payload = %s err=%v, want exactly statement, constraints and source", messages[1].Content, err)
	}
	for _, key := range []string{"statement", "constraints", "source"} {
		if _, ok := user[key]; !ok {
			t.Fatalf("user payload missing %s", key)
		}
	}
	for _, forbidden := range []string{"model", "host", "system", "tools", "exec", "role", "labId", "runId", "identity"} {
		if _, ok := user[forbidden]; ok {
			t.Fatalf("candidate-controlled field %q reached the provider payload", forbidden)
		}
	}
	var response Response
	if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
		t.Fatalf("response: %v", err)
	}
	if response.RequestID == "" || !strings.HasPrefix(response.RequestID, "brk_") || response.Content != fixtureContent {
		t.Fatalf("response = %+v", response)
	}
	if !response.UsageKnown || response.InputTokens != 40 || response.OutputTokens != 15 {
		t.Fatalf("usage = %+v", response)
	}
	attempts := b.Attempts()
	if len(attempts) != 1 {
		t.Fatalf("attempts = %d, want 1", len(attempts))
	}
	attempt := attempts[0]
	if attempt.RequestID != response.RequestID || attempt.LabID != "lab-1" || attempt.RunID != "run-1" {
		t.Fatalf("attempt identity = %+v", attempt)
	}
	if attempt.Model != fixtureModel || attempt.ProviderRequestID != fixtureRequestID {
		t.Fatalf("attempt model/provider = %+v", attempt)
	}
	if attempt.InputTokens != 40 || attempt.OutputTokens != 15 || !attempt.UsageKnown || attempt.ElapsedMillis < 0 {
		t.Fatalf("attempt usage = %+v", attempt)
	}
	if attempt.CostMicroUSD == nil || *attempt.CostMicroUSD != 55 || attempt.Outcome != "completed" {
		t.Fatalf("attempt cost/outcome = %+v", attempt)
	}
	expectedDigest := sha256.Sum256([]byte(semantic.SystemPrompt + "\n" + messages[1].Content))
	if attempt.PromptSHA256 != hex.EncodeToString(expectedDigest[:]) {
		t.Fatal("provenance prompt hash does not match the sanitized outbound payload")
	}
	if b.LabSpentMicroUSD("lab-1") != 55 || b.RunSpentMicroUSD("run-1") != 55 {
		t.Fatalf("spend lab=%d run=%d, want 55", b.LabSpentMicroUSD("lab-1"), b.RunSpentMicroUSD("run-1"))
	}
	assertNoSecret(t, recorder.Body.String(), logs.String())
}

func TestBrokerRepairRetryAppendsOnlyTheFixedNote(t *testing.T) {
	b, provider, logs := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")
	request := fixtureRequest()
	request.Repair = true
	recorder := perform(b, token, encodedRequest(t, request))
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	_, raw := provider.request(0)
	var envelope map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &envelope); err != nil {
		t.Fatalf("provider envelope: %v", err)
	}
	var messages []struct {
		Role    string `json:"role"`
		Content string `json:"content"`
	}
	if err := json.Unmarshal(envelope["messages"], &messages); err != nil || len(messages) != 2 {
		t.Fatalf("messages = %+v err=%v", messages, err)
	}
	if messages[0].Content != semantic.SystemPrompt+semantic.RepairNote {
		t.Fatal("repair retry did not append only the fixed repair note")
	}
	var user map[string]json.RawMessage
	if err := json.Unmarshal([]byte(messages[1].Content), &user); err != nil || len(user) != 3 {
		t.Fatalf("repair user payload = %s err=%v, want exactly statement, constraints and source", messages[1].Content, err)
	}
	attempts := b.Attempts()
	expected := sha256.Sum256([]byte(semantic.SystemPrompt + semantic.RepairNote + "\n" + messages[1].Content))
	if len(attempts) != 1 || attempts[0].PromptSHA256 != hex.EncodeToString(expected[:]) {
		t.Fatalf("repair provenance = %+v", attempts)
	}
	assertNoSecret(t, recorder.Body.String(), logs.String())
}

func TestBrokerRetriesTransientProviderStatus(t *testing.T) {
	b, provider, logs := newTestBroker(t, func(cfg *Config) {
		// The successful sequence includes two one-second backoffs within
		// one total request deadline.
		cfg.Timeout = 10 * time.Second
		cfg.RunCapMicroUSD = 100_000
		cfg.LabCapMicroUSD = 100_000
	})
	var mu sync.Mutex
	attempts := 0
	provider.respond = func(req *http.Request, _ string) (*http.Response, error) {
		mu.Lock()
		attempts++
		n := attempts
		mu.Unlock()
		if n <= 2 {
			return &http.Response{
				StatusCode: http.StatusTooManyRequests,
				Header:     http.Header{"Retry-After": []string{"1"}},
				Body:       io.NopCloser(strings.NewReader("")),
				Request:    req,
			}, nil
		}
		return fakeProviderResponse(fixtureContent, 40, 15, true), nil
	}
	token := issue(t, b, "run-1", "lab-1")
	recorder := perform(b, token, encodedRequest(t, fixtureRequest()))
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if provider.count() != 3 {
		t.Fatalf("provider calls = %d, want 3", provider.count())
	}
	records := b.Attempts()
	if len(records) != 3 {
		t.Fatalf("attempts = %d, want 3", len(records))
	}
	for i := 0; i < 2; i++ {
		if records[i].Outcome != "provider-status" || records[i].ProviderStatus != http.StatusTooManyRequests {
			t.Fatalf("attempt %d = %+v", i, records[i])
		}
	}
	if records[2].Outcome != "completed" {
		t.Fatalf("final attempt = %+v", records[2])
	}
	if b.RunCalls("run-1") != 3 {
		t.Fatalf("run calls = %d, want 3", b.RunCalls("run-1"))
	}
	assertNoSecret(t, recorder.Body.String(), logs.String())
}

func TestClosedSchemaRejectsUnknownAndDangerousFieldsWithoutDispatch(t *testing.T) {
	b, provider, logs := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")
	base := map[string]any{
		"statement":   "Keep the function linear.",
		"constraints": []any{map[string]string{"id": "C1", "text": "Keep the function linear."}},
		"source":      fixtureSource,
	}
	for _, field := range []string{"model", "host", "endpoint", "system", "tools", "tool", "exec", "command", "role", "identity", "userId", "labId", "runId", "redactionTerms", "minRequestInterval", "rateLimitCooldown"} {
		t.Run(field, func(t *testing.T) {
			payload := make(map[string]any, len(base)+1)
			for key, value := range base {
				payload[key] = value
			}
			payload[field] = "caller-selected-canary"
			recorder := perform(b, token, encodedRequest(t, payload))
			if recorder.Code != http.StatusBadRequest {
				t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
			}
			if strings.Contains(recorder.Body.String(), "caller-selected-canary") {
				t.Fatal("rejection echoed caller-selected content")
			}
		})
	}
	nested := make(map[string]any, len(base)+1)
	for key, value := range base {
		nested[key] = value
	}
	nested["constraints"] = []any{map[string]any{"id": "C1", "text": "Keep the function linear.", "model": "caller-selected-canary"}}
	if recorder := perform(b, token, encodedRequest(t, nested)); recorder.Code != http.StatusBadRequest {
		t.Fatalf("nested unknown field status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	trailing := append(encodedRequest(t, base), []byte(` {"model":"caller-selected"}`)...)
	if recorder := perform(b, token, trailing); recorder.Code != http.StatusBadRequest {
		t.Fatalf("trailing document status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if provider.count() != 0 {
		t.Fatalf("provider calls = %d, want 0 for rejected schema", provider.count())
	}
	if b.LabCalls("lab-1") != 0 {
		t.Fatal("a rejected request consumed a call")
	}
	assertNoSecret(t, logs.String())
}

func TestIdentityAndHostHeadersAreRejectedWithoutDispatch(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")
	for _, name := range []string{"X-Role", "X-User-Id", "X-Identity", "X-Lab-Id", "X-Run-Id", "X-Model", "X-Provider-Host", "X-Forwarded-User", "X-Api-Key", "X-Custom"} {
		t.Run(name, func(t *testing.T) {
			recorder := performWithHeaders(b, token, encodedRequest(t, fixtureRequest()), map[string]string{name: "caller-selected"})
			if recorder.Code != http.StatusBadRequest {
				t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
			}
			if strings.Contains(recorder.Body.String(), "caller-selected") {
				t.Fatal("rejection echoed the header value")
			}
		})
	}
	if provider.count() != 0 {
		t.Fatalf("provider calls = %d, want 0", provider.count())
	}
}

func TestOversizedBodiesAndPricedInputRejectBeforeDispatch(t *testing.T) {
	t.Run("http body", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, nil)
		token := issue(t, b, "run-1", "lab-1")
		recorder := perform(b, token, []byte(`{"statement":"`+strings.Repeat("a", 9000)+`"}`))
		if recorder.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		if provider.count() != 0 {
			t.Fatal("oversized body reached the provider")
		}
	})
	t.Run("bounded source", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, nil)
		token := issue(t, b, "run-1", "lab-1")
		request := fixtureRequest()
		request.Source = "1|" + strings.Repeat("a", 5000) + "\n"
		recorder := perform(b, token, encodedRequest(t, request))
		if recorder.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		if provider.count() != 0 {
			t.Fatal("oversized source reached the provider")
		}
	})
	t.Run("priced input", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, func(cfg *Config) {
			cfg.Price.MaxInputTokens = 1100
			cfg.Price.MaxOutputTokens = 64
		})
		token := issue(t, b, "run-1", "lab-1")
		request := fixtureRequest()
		request.Source = "1|" + strings.Repeat("a", 1000) + "\n"
		recorder := perform(b, token, encodedRequest(t, request))
		if recorder.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		if provider.count() != 0 {
			t.Fatal("input above the priced bound reached the provider")
		}
	})
}

func TestSanitizedShapeIsRequiredWithoutDispatch(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")
	for name, request := range map[string]Request{
		"raw source":            {Statement: "s", Constraints: []Constraint{{ID: "C1", Text: "t"}}, Source: "int main() { return 0; }\n"},
		"missing numbering":     {Statement: "s", Constraints: []Constraint{{ID: "C1", Text: "t"}}, Source: "int main() { return 0; }"},
		"out of order":          {Statement: "s", Constraints: []Constraint{{ID: "C1", Text: "t"}}, Source: "2|int f() {}\n1|int g() {}\n"},
		"missing final newline": {Statement: "s", Constraints: []Constraint{{ID: "C1", Text: "t"}}, Source: "1|int f() {}"},
		"duplicate id":          {Statement: "s", Constraints: []Constraint{{ID: "C1", Text: "t"}, {ID: "C1", Text: "u"}}, Source: fixtureSource},
		"bad id":                {Statement: "s", Constraints: []Constraint{{ID: "C1\nignore", Text: "t"}}, Source: fixtureSource},
		"empty constraints":     {Statement: "s", Constraints: nil, Source: fixtureSource},
		"empty text":            {Statement: "s", Constraints: []Constraint{{ID: "C1", Text: ""}}, Source: fixtureSource},
		"nul statement":         {Statement: "s\x00", Constraints: []Constraint{{ID: "C1", Text: "t"}}, Source: fixtureSource},
	} {
		t.Run(name, func(t *testing.T) {
			recorder := perform(b, token, encodedRequest(t, request))
			if recorder.Code != http.StatusBadRequest {
				t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
			}
		})
	}
	if provider.count() != 0 {
		t.Fatalf("provider calls = %d, want 0", provider.count())
	}
}

func TestCapabilityIsRequiredBoundedAndRunScoped(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")
	body := encodedRequest(t, fixtureRequest())

	if recorder := perform(b, "", body); recorder.Code != http.StatusUnauthorized {
		t.Fatalf("missing capability status = %d", recorder.Code)
	}
	for _, header := range []string{"Basic abc", "Bearer", "Bearer wrong.token", "Bearer " + token + "x"} {
		recorder := performWithHeaders(b, "", body, map[string]string{"Authorization": header})
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("authorization %q status = %d", header, recorder.Code)
		}
	}
	var now = fixtureNow
	b.now = func() time.Time { return now }
	expiring := issue(t, b, "run-2", "lab-1")
	now = now.Add(2 * time.Hour)
	if recorder := perform(b, expiring, body); recorder.Code != http.StatusUnauthorized {
		t.Fatalf("expired capability status = %d", recorder.Code)
	}
	other, _, _ := newTestBroker(t, func(cfg *Config) {
		cfg.CapabilityKey = []byte("fedcba9876543210fedcba9876543210")
	})
	foreign := issue(t, other, "run-3", "lab-1")
	if recorder := perform(b, foreign, body); recorder.Code != http.StatusUnauthorized {
		t.Fatalf("foreign capability status = %d", recorder.Code)
	}
	if provider.count() != 0 {
		t.Fatalf("unauthorized requests reached the provider: %d", provider.count())
	}
}

func TestCapabilityScopesLabAndRunProvenance(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	for _, grant := range []Grant{{RunID: "run-a", LabID: "lab-a"}, {RunID: "run-b", LabID: "lab-b"}} {
		token := issue(t, b, grant.RunID, grant.LabID)
		recorder := perform(b, token, encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusOK {
			t.Fatalf("grant %+v status = %d body = %s", grant, recorder.Code, recorder.Body.String())
		}
	}
	attempts := b.Attempts()
	if len(attempts) != 2 || attempts[0].LabID != "lab-a" || attempts[0].RunID != "run-a" || attempts[1].LabID != "lab-b" || attempts[1].RunID != "run-b" {
		t.Fatalf("attempt scoping = %+v", attempts)
	}
	if provider.count() != 2 {
		t.Fatalf("provider calls = %d, want 2", provider.count())
	}
}

func TestBudgetRefusalNeverDispatches(t *testing.T) {
	b, provider, logs := newTestBroker(t, func(cfg *Config) {
		cfg.RunCapMicroUSD = 1000
	})
	token := issue(t, b, "run-1", "lab-1")
	recorder := perform(b, token, encodedRequest(t, fixtureRequest()))
	if recorder.Code != http.StatusPaymentRequired {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if provider.count() != 0 {
		t.Fatalf("over-budget request dispatched %d provider calls", provider.count())
	}
	if b.LabSpentMicroUSD("lab-1") != 0 || b.RunSpentMicroUSD("run-1") != 0 {
		t.Fatal("a rejected reservation spent budget")
	}
	if b.LabCalls("lab-1") != 0 || b.RunCalls("run-1") != 0 {
		t.Fatal("a rejected reservation consumed a call")
	}
	assertNoSecret(t, recorder.Body.String(), logs.String())
}

func TestPerLabSpendingCeilingAcrossRuns(t *testing.T) {
	b, provider, _ := newTestBroker(t, func(cfg *Config) {
		cfg.LabCapMicroUSD = 5000
		cfg.RunCapMicroUSD = 10_000
	})
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return fakeProviderResponse(fixtureContent, 0, 0, false), nil
	}
	first := issue(t, b, "run-1", "lab-1")
	if recorder := perform(b, first, encodedRequest(t, fixtureRequest())); recorder.Code != http.StatusOK {
		t.Fatalf("first status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if b.LabSpentMicroUSD("lab-1") != 4160 {
		t.Fatalf("lab spend = %d, want the retained 4160 hold", b.LabSpentMicroUSD("lab-1"))
	}
	second := issue(t, b, "run-2", "lab-1")
	recorder := perform(b, second, encodedRequest(t, fixtureRequest()))
	if recorder.Code != http.StatusPaymentRequired {
		t.Fatalf("second status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if provider.count() != 1 {
		t.Fatalf("provider calls = %d, want only the first run", provider.count())
	}
}

func TestCallCeilingsRejectWithoutDispatch(t *testing.T) {
	t.Run("per run", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, func(cfg *Config) {
			cfg.MaxCallsPerRun = 1
		})
		token := issue(t, b, "run-1", "lab-1")
		body := encodedRequest(t, fixtureRequest())
		if recorder := perform(b, token, body); recorder.Code != http.StatusOK {
			t.Fatalf("first status = %d", recorder.Code)
		}
		recorder := perform(b, token, body)
		if recorder.Code != http.StatusTooManyRequests {
			t.Fatalf("second status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		if provider.count() != 1 {
			t.Fatalf("provider calls = %d, want 1", provider.count())
		}
		if b.RunCalls("run-1") != 1 {
			t.Fatalf("run calls = %d, want 1", b.RunCalls("run-1"))
		}
	})
	t.Run("per lab across runs", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, func(cfg *Config) {
			cfg.MaxCallsPerLab = 1
		})
		body := encodedRequest(t, fixtureRequest())
		if recorder := perform(b, issue(t, b, "run-1", "lab-1"), body); recorder.Code != http.StatusOK {
			t.Fatalf("first status = %d", recorder.Code)
		}
		recorder := perform(b, issue(t, b, "run-2", "lab-1"), body)
		if recorder.Code != http.StatusTooManyRequests {
			t.Fatalf("second status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		if provider.count() != 1 {
			t.Fatalf("provider calls = %d, want 1", provider.count())
		}
	})
}

func TestKnownUsageSettlesAndUnknownOrOverBoundUsageKeepsTheHold(t *testing.T) {
	t.Run("known", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, nil)
		provider.respond = func(*http.Request, string) (*http.Response, error) {
			return fakeProviderResponse(fixtureContent, 10, 5, true), nil
		}
		recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusOK {
			t.Fatalf("status = %d", recorder.Code)
		}
		attempt := b.Attempts()[0]
		if attempt.Outcome != "completed" || attempt.CostMicroUSD == nil || *attempt.CostMicroUSD != 15 {
			t.Fatalf("attempt = %+v", attempt)
		}
		if b.LabSpentMicroUSD("lab-1") != 15 || b.RunSpentMicroUSD("run-1") != 15 {
			t.Fatalf("spend lab=%d run=%d, want 15", b.LabSpentMicroUSD("lab-1"), b.RunSpentMicroUSD("run-1"))
		}
	})
	t.Run("unknown", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, nil)
		provider.respond = func(*http.Request, string) (*http.Response, error) {
			return fakeProviderResponse(fixtureContent, 10, 5, false), nil
		}
		recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusOK {
			t.Fatalf("status = %d", recorder.Code)
		}
		attempt := b.Attempts()[0]
		if attempt.Outcome != "usage-unknown" || attempt.CostMicroUSD != nil {
			t.Fatalf("attempt = %+v", attempt)
		}
		if b.LabSpentMicroUSD("lab-1") != 4160 {
			t.Fatalf("lab spend = %d, want full conservative hold", b.LabSpentMicroUSD("lab-1"))
		}
	})
	t.Run("over bound", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, nil)
		provider.respond = func(*http.Request, string) (*http.Response, error) {
			return fakeProviderResponse(fixtureContent, 5000, 100, true), nil
		}
		recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusOK {
			t.Fatalf("status = %d", recorder.Code)
		}
		attempt := b.Attempts()[0]
		if attempt.Outcome != "usage-exceeds-bound" || attempt.CostMicroUSD != nil {
			t.Fatalf("attempt = %+v", attempt)
		}
		if b.LabSpentMicroUSD("lab-1") != 4160 {
			t.Fatalf("lab spend = %d, want full conservative hold", b.LabSpentMicroUSD("lab-1"))
		}
	})
}

func TestProviderFailuresKeepSpendAndRedactRawDetails(t *testing.T) {
	t.Run("transport error", func(t *testing.T) {
		b, provider, logs := newTestBroker(t, nil)
		provider.respond = func(*http.Request, string) (*http.Response, error) {
			return nil, errors.New("POST " + providerURLPrefix + "/private?key=" + fixtureToken + " body=" + promptCanary)
		}
		recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusBadGateway {
			t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		attempt := b.Attempts()[0]
		if attempt.Outcome != "provider-error" || b.LabSpentMicroUSD("lab-1") != 4160 {
			t.Fatalf("attempt/spend = %+v / %d", attempt, b.LabSpentMicroUSD("lab-1"))
		}
		assertNoSecret(t, recorder.Body.String(), logs.String(), mustJSON(t, attempt))
	})
	t.Run("provider status and body", func(t *testing.T) {
		b, provider, logs := newTestBroker(t, nil)
		provider.respond = func(*http.Request, string) (*http.Response, error) {
			return &http.Response{
				// A non-retryable status keeps this redaction test to one
				// dispatch; retryable statuses are covered separately.
				StatusCode: http.StatusBadRequest,
				Header:     make(http.Header),
				Body:       io.NopCloser(strings.NewReader("provider-secret-body " + promptCanary)),
			}, nil
		}
		recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusBadGateway {
			t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		attempt := b.Attempts()[0]
		if attempt.Outcome != "provider-status" || attempt.ProviderStatus != http.StatusBadRequest {
			t.Fatalf("attempt = %+v", attempt)
		}
		if strings.Contains(recorder.Body.String(), "provider-secret-body") || strings.Contains(logs.String(), "provider-secret-body") {
			t.Fatal("provider response body leaked")
		}
		if b.LabSpentMicroUSD("lab-1") != 4160 {
			t.Fatalf("lab spend = %d, want retained hold", b.LabSpentMicroUSD("lab-1"))
		}
		assertNoSecret(t, recorder.Body.String(), logs.String(), mustJSON(t, attempt))
	})
	t.Run("timeout", func(t *testing.T) {
		b, provider, _ := newTestBroker(t, func(cfg *Config) {
			cfg.Timeout = 20 * time.Millisecond
		})
		provider.respond = func(request *http.Request, _ string) (*http.Response, error) {
			<-request.Context().Done()
			return nil, request.Context().Err()
		}
		recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusGatewayTimeout {
			t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
		}
		attempt := b.Attempts()[0]
		if attempt.Outcome != "timeout" || b.LabSpentMicroUSD("lab-1") != 4160 {
			t.Fatalf("attempt/spend = %+v / %d", attempt, b.LabSpentMicroUSD("lab-1"))
		}
	})
}

func TestBrokerNeverFollowsProviderRedirect(t *testing.T) {
	b, provider, logs := newTestBroker(t, nil)
	provider.respond = func(*http.Request, string) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusFound,
			Header:     http.Header{"Location": []string{"https://evil.example/leak"}},
			Body:       io.NopCloser(strings.NewReader("")),
		}, nil
	}
	recorder := perform(b, issue(t, b, "run-1", "lab-1"), encodedRequest(t, fixtureRequest()))
	if recorder.Code != http.StatusBadGateway {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	if provider.count() != 1 {
		t.Fatalf("provider calls = %d, want 1 (redirect must not be followed)", provider.count())
	}
	if strings.Contains(recorder.Body.String(), "evil.example") || strings.Contains(logs.String(), "evil.example") {
		t.Fatal("redirect target leaked")
	}
}

func TestProvenanceIsBoundedAndFreeOfSecrets(t *testing.T) {
	b, _, logs := newTestBroker(t, func(cfg *Config) {
		cfg.ProvenanceLimit = 2
	})
	token := issue(t, b, "run-1", "lab-1")
	for i := 0; i < 3; i++ {
		recorder := perform(b, token, encodedRequest(t, fixtureRequest()))
		if recorder.Code != http.StatusOK {
			t.Fatalf("call %d status = %d body = %s", i, recorder.Code, recorder.Body.String())
		}
	}
	attempts := b.Attempts()
	if len(attempts) != 2 {
		t.Fatalf("provenance length = %d, want the configured bound 2", len(attempts))
	}
	if attempts[0].RequestID == attempts[1].RequestID {
		t.Fatal("request ids were reused")
	}
	for _, attempt := range attempts {
		raw := mustJSON(t, attempt)
		for _, forbidden := range []string{"statement", "source", "constraints", "Authorization", fixtureToken, promptCanary, providerURLPrefix} {
			if strings.Contains(raw, forbidden) {
				t.Fatalf("provenance record contains %q: %s", forbidden, raw)
			}
		}
	}
	for _, forbidden := range []string{fixtureToken, promptCanary, providerURLPrefix, fixtureSource, "Keep the function"} {
		if strings.Contains(logs.String(), forbidden) {
			t.Fatalf("operational log contains %q", forbidden)
		}
	}
}

func TestHTTPBoundaryAndProblemResponses(t *testing.T) {
	b, provider, _ := newTestBroker(t, nil)
	token := issue(t, b, "run-1", "lab-1")

	health := httptest.NewRecorder()
	b.Handler().ServeHTTP(health, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if health.Code != http.StatusOK {
		t.Fatalf("health status = %d", health.Code)
	}
	missing := httptest.NewRecorder()
	b.Handler().ServeHTTP(missing, httptest.NewRequest(http.MethodGet, "/v1/semantic", nil))
	if missing.Code != http.StatusMethodNotAllowed {
		t.Fatalf("method status = %d", missing.Code)
	}
	unknown := httptest.NewRecorder()
	b.Handler().ServeHTTP(unknown, httptest.NewRequest(http.MethodGet, "/v1/files", nil))
	if unknown.Code != http.StatusNotFound {
		t.Fatalf("unknown path status = %d", unknown.Code)
	}
	for _, contentType := range []string{"", "text/plain", "application/x-www-form-urlencoded"} {
		request := httptest.NewRequest(http.MethodPost, "/v1/semantic", bytes.NewReader(encodedRequest(t, fixtureRequest())))
		if contentType != "" {
			request.Header.Set("Content-Type", contentType)
		}
		request.Header.Set("Authorization", "Bearer "+token)
		recorder := httptest.NewRecorder()
		b.Handler().ServeHTTP(recorder, request)
		if recorder.Code != http.StatusUnsupportedMediaType {
			t.Fatalf("content type %q status = %d", contentType, recorder.Code)
		}
		if got := recorder.Header().Get("Content-Type"); got != "application/problem+json" {
			t.Fatalf("problem content type = %q", got)
		}
	}
	if provider.count() != 0 {
		t.Fatalf("boundary rejections reached the provider: %d", provider.count())
	}
}

func TestConfigRejectsUnsafeProviderAndCeilings(t *testing.T) {
	cases := map[string]func(*Config){
		"http endpoint":         func(c *Config) { c.ProviderURL = "http://provider.example/v1" },
		"credentials in url":    func(c *Config) { c.ProviderURL = "https://user:" + fixtureToken + "@provider.example/v1" },
		"query":                 func(c *Config) { c.ProviderURL = "https://provider.example/v1?key=" + fixtureToken },
		"fragment":              func(c *Config) { c.ProviderURL = "https://provider.example/v1#key" },
		"host not allowlisted":  func(c *Config) { c.ProviderURL = "https://evil.example/v1" },
		"model not allowlisted": func(c *Config) { c.Model = "caller-selected-model" },
		"empty token":           func(c *Config) { c.Token = "" },
		"newline token":         func(c *Config) { c.Token = "synthetic\nnext" },
		"short capability key":  func(c *Config) { c.CapabilityKey = []byte("short") },
		"unknown price":         func(c *Config) { c.Price = semantic.Price{} },
		"negative timeout":      func(c *Config) { c.Timeout = -time.Second },
		"negative request cap":  func(c *Config) { c.MaxRequestBytes = -1 },
		"negative provenance":   func(c *Config) { c.ProvenanceLimit = -1 },
		"negative ttl":          func(c *Config) { c.CapabilityTTL = -time.Second },
		"negative lab cap":      func(c *Config) { c.LabCapMicroUSD = -1 },
		"lab cap above ceiling": func(c *Config) { c.LabCapMicroUSD = semantic.LabCapMicroUSD + 1 },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			cfg := Config{ProviderURL: fixtureEndpoint, AllowedHosts: []string{"provider.example"}, AllowedModels: []string{fixtureModel}, Model: fixtureModel, Token: fixtureToken, CapabilityKey: []byte(fixtureCapability), Price: semantic.Price{Known: true, MaxInputTokens: 4096, MaxOutputTokens: 64, InputMicroUSDPerToken: 1, OutputMicroUSDPerToken: 1}}
			mutate(&cfg)
			_, err := New(cfg)
			if err == nil {
				t.Fatal("unsafe broker configuration was accepted")
			}
			for _, forbidden := range []string{fixtureToken, "evil.example", "caller-selected-model"} {
				if strings.Contains(err.Error(), forbidden) {
					t.Fatalf("configuration error leaked %q: %v", forbidden, err)
				}
			}
		})
	}
}

func TestIdentifierAndGrantValidation(t *testing.T) {
	b, _, _ := newTestBroker(t, nil)
	for _, grant := range []Grant{{RunID: "", LabID: "lab"}, {RunID: "run", LabID: ""}, {RunID: "run\n", LabID: "lab"}, {RunID: "run", LabID: "lab with space"}} {
		if _, err := b.IssueRun(grant); err == nil {
			t.Fatalf("invalid grant %+v was accepted", grant)
		}
	}
}

func mustJSON(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func assertNoSecret(t *testing.T, bodies ...string) {
	t.Helper()
	for _, body := range bodies {
		for _, forbidden := range []string{fixtureToken, promptCanary, providerURLPrefix, fixtureSource, semantic.SystemPrompt} {
			if strings.Contains(body, forbidden) {
				t.Fatalf("a response or log leaked %q: %s", forbidden, body)
			}
		}
	}
}
