package semantic

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const maxProviderBody = 1 << 20

// ProviderStatusError exposes only a numeric HTTP status and a bounded
// Retry-After hint, never provider bodies, credentials or arbitrary headers.
// Operators can diagnose auth/rate failures safely.
type ProviderStatusError struct {
	Status     int
	RetryAfter time.Duration
}

func (e ProviderStatusError) Error() string {
	return fmt.Sprintf("semantic: provider status %d", e.Status)
}

// HTTPAdapter is the standard-library provider transport. Token is sent
// only when the caller set it; the adapter never reads credentials from
// the environment or from the local filesystem.
type HTTPAdapter struct {
	URL    string
	Model  string
	Token  string
	Client *http.Client
	// RequireEnvironmentProxy is used by the marking image. Without an
	// applicable standard proxy it refuses to dial the provider directly.
	RequireEnvironmentProxy bool
}

type providerRequest struct {
	Model           string            `json:"model"`
	Messages        []providerMessage `json:"messages"`
	MaxTokens       int64             `json:"max_tokens"`
	ReasoningEffort string            `json:"reasoning_effort,omitempty"`
}

type providerMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type providerResponse struct {
	ID      string `json:"id"`
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Usage *struct {
		PromptTokens     int64 `json:"prompt_tokens"`
		CompletionTokens int64 `json:"completion_tokens"`
	} `json:"usage"`
}

// Complete posts one JSON chat request. A non-HTTP URL is rejected before
// the transport runs, so a file URL cannot attach a local credential.
func (h *HTTPAdapter) Complete(ctx context.Context, req CompletionRequest) (ModelResponse, error) {
	if h == nil {
		return ModelResponse{}, fmt.Errorf("semantic: missing http adapter")
	}
	parsed, err := url.Parse(h.URL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return ModelResponse{}, fmt.Errorf("semantic: provider url must be http or https")
	}
	request := providerRequest{
		Model: h.Model,
		Messages: []providerMessage{
			{Role: "system", Content: req.System},
			{Role: "user", Content: req.UserJSON},
		},
		MaxTokens: req.MaxOutputTokens,
	}
	// This model reasons by default; leave enough budget for the JSON answer
	// and request its documented lowest effort for latency-sensitive checks.
	// Other providers retain their existing request shape. This setting is
	// fixed by the trusted adapter, not supplied through candidate data.
	if h.Model == "minimaxai/minimax-m3.1-flash" {
		request.ReasoningEffort = "low"
	}
	payload, err := json.Marshal(request)
	if err != nil {
		return ModelResponse{}, fmt.Errorf("semantic: encode provider request")
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, parsed.String(), bytes.NewReader(payload))
	if err != nil {
		return ModelResponse{}, fmt.Errorf("semantic: build provider request")
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if h.Token != "" {
		httpReq.Header.Set("Authorization", "Bearer "+h.Token)
	}
	resp, err := h.client().Do(httpReq)
	if err != nil {
		return ModelResponse{}, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxProviderBody+1))
	if err != nil {
		if ctx.Err() != nil {
			return ModelResponse{}, ctx.Err()
		}
		return ModelResponse{}, fmt.Errorf("semantic: read provider response")
	}
	if len(body) > maxProviderBody {
		return ModelResponse{}, fmt.Errorf("semantic: provider response exceeds 1MiB")
	}
	if resp.StatusCode != http.StatusOK {
		return ModelResponse{}, ProviderStatusError{
			Status:     resp.StatusCode,
			RetryAfter: retryAfterDelay(resp.Header.Get("Retry-After")),
		}
	}
	var decoded providerResponse
	if err := json.Unmarshal(body, &decoded); err != nil || len(decoded.Choices) == 0 {
		return ModelResponse{}, fmt.Errorf("semantic: provider response has no content")
	}
	out := ModelResponse{
		Content:   decoded.Choices[0].Message.Content,
		RequestID: decoded.ID,
	}
	if decoded.Usage != nil {
		out.TokensKnown = true
		out.InputTokens = decoded.Usage.PromptTokens
		out.OutputTokens = decoded.Usage.CompletionTokens
	}
	return out, nil
}

// retryAfterDelay parses a bounded Retry-After hint. Values above 30s are
// clamped; an unparseable or absent header yields zero.
func retryAfterDelay(raw string) time.Duration {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0
	}
	if seconds, err := strconv.Atoi(raw); err == nil && seconds >= 0 {
		// Clamp before converting to nanoseconds, which can overflow on an
		// arbitrary provider-supplied integer.
		if seconds > 30 {
			return 30 * time.Second
		}
		return time.Duration(seconds) * time.Second
	}
	if when, err := http.ParseTime(raw); err == nil {
		delay := time.Until(when)
		if delay < 0 {
			return 0
		}
		if delay > 30*time.Second {
			return 30 * time.Second
		}
		return delay
	}
	return 0
}

func (h *HTTPAdapter) client() *http.Client {
	if h.Client != nil {
		return h.Client
	}
	// Workers and the trusted broker keep their direct transport. The marker
	// supplies an allowlisting proxy for the separately isolated checker.
	transport := &http.Transport{}
	if h.RequireEnvironmentProxy {
		transport.Proxy = func(req *http.Request) (*url.URL, error) {
			proxy, err := http.ProxyFromEnvironment(req)
			if err == nil && proxy == nil {
				return nil, fmt.Errorf("semantic: marking proxy required for the model host")
			}
			return proxy, err
		}
	}
	return &http.Client{
		Transport: transport,
		// A configured provider endpoint must not redirect credentials or data
		// to a different endpoint, including an HTTPS-to-HTTP downgrade.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}
