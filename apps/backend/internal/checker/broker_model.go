package checker

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/broker"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

const maxBrokerResponseBytes = 1 << 20

// brokerModel is the candidate-side model port for a trusted model broker.
// It holds only a signed run-scoped capability, never a provider credential,
// and can reach only the broker's closed semantic route.
type brokerModel struct {
	endpoint   string
	capability string
	client     *http.Client
}

type brokerResponse struct {
	RequestID    string `json:"requestId"`
	Content      string `json:"content"`
	UsageKnown   bool   `json:"usageKnown"`
	InputTokens  int64  `json:"inputTokens"`
	OutputTokens int64  `json:"outputTokens"`
}

func newBrokerModel(rawURL, capability string, allowPlaintext bool, timeout time.Duration) (*brokerModel, error) {
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Hostname() == "" ||
		parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.Opaque != "" {
		return nil, fmt.Errorf("checker: MODEL_BROKER_URL must be an HTTP(S) endpoint without credentials, query or fragment")
	}
	if parsed.Scheme == "http" && !allowPlaintext {
		return nil, fmt.Errorf("checker: plaintext MODEL_BROKER_URL requires the isolated Docker network opt-in")
	}
	if capability == "" || len(capability) > 4096 || strings.ContainsAny(capability, " \t\r\n") {
		return nil, fmt.Errorf("checker: MODEL_BROKER_CAPABILITY must be a non-empty signed capability")
	}
	return &brokerModel{
		endpoint:   parsed.String(),
		capability: capability,
		client: &http.Client{
			Timeout: timeout,
			// The broker client is an explicit endpoint, not an environment
			// proxy, and it never follows a redirect to another origin.
			Transport:     &http.Transport{Proxy: nil},
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}, nil
}

// Complete sends the sanitized semantic payload to the trusted broker. The
// broker owns the model selection, system prompt, provider credential and
// budget; this process sends only the closed request fields it already
// sanitized.
func (m *brokerModel) Complete(ctx context.Context, req semantic.CompletionRequest) (semantic.ModelResponse, error) {
	if m == nil {
		return semantic.ModelResponse{}, fmt.Errorf("checker: missing broker model")
	}
	var request broker.Request
	decoder := json.NewDecoder(strings.NewReader(req.UserJSON))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil {
		return semantic.ModelResponse{}, fmt.Errorf("checker: broker payload is not the closed sanitized shape")
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return semantic.ModelResponse{}, fmt.Errorf("checker: broker payload has trailing data")
	}
	request.Repair = req.Repair
	payload, err := json.Marshal(request)
	if err != nil {
		return semantic.ModelResponse{}, fmt.Errorf("checker: encode broker request")
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, m.endpoint, bytes.NewReader(payload))
	if err != nil {
		return semantic.ModelResponse{}, fmt.Errorf("checker: build broker request")
	}
	httpReq.Header.Set("Accept", "application/json")
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+m.capability)
	resp, err := m.client.Do(httpReq)
	if err != nil {
		return semantic.ModelResponse{}, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBrokerResponseBytes+1))
	if err != nil {
		return semantic.ModelResponse{}, fmt.Errorf("checker: read broker response")
	}
	if len(body) > maxBrokerResponseBytes {
		return semantic.ModelResponse{}, fmt.Errorf("checker: broker response exceeds 1MiB")
	}
	if resp.StatusCode != http.StatusOK {
		if resp.StatusCode == http.StatusGatewayTimeout {
			return semantic.ModelResponse{}, fmt.Errorf("checker: broker deadline exceeded: %w", context.DeadlineExceeded)
		}
		return semantic.ModelResponse{}, fmt.Errorf("checker: broker status %d", resp.StatusCode)
	}
	var decoded brokerResponse
	if err := json.Unmarshal(body, &decoded); err != nil || decoded.Content == "" {
		return semantic.ModelResponse{}, fmt.Errorf("checker: broker response has no content")
	}
	return semantic.ModelResponse{
		Content:      decoded.Content,
		RequestID:    decoded.RequestID,
		TokensKnown:  decoded.UsageKnown,
		InputTokens:  decoded.InputTokens,
		OutputTokens: decoded.OutputTokens,
	}, nil
}
