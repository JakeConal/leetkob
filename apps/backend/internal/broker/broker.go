// Package broker implements the trusted model broker for PA#4. The broker
// is the only process that holds a provider credential. A candidate receives
// a signed run-scoped capability and can submit only one closed sanitized
// semantic request at a time; it cannot choose the model, provider host,
// tools, execution behavior, lab, run, or identity.
//
// The broker has no filesystem, process-execution, or arbitrary-network
// surface. It validates a request, reserves the conservative call price
// against per-lab and per-run ceilings, sends one fixed request to the
// configured provider endpoint, and records bounded provenance that never
// contains the credential, prompt body, source, or caller identity.
package broker

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

// Response is the bounded result returned to a candidate. It contains only
// the broker request id and the provider's semantic content/usage. The
// provider request id, endpoint, credential and prompt stay private.
type Response struct {
	RequestID    string `json:"requestId"`
	Content      string `json:"content"`
	UsageKnown   bool   `json:"usageKnown"`
	InputTokens  int64  `json:"inputTokens,omitempty"`
	OutputTokens int64  `json:"outputTokens,omitempty"`
}

// Grant identifies one run and the lab whose ceilings it spends. The
// trusted evaluator supplies grants to IssueRun; a candidate never supplies
// either identifier.
type Grant struct {
	RunID string
	LabID string
}

type capabilityClaims struct {
	Version   int    `json:"v"`
	RunID     string `json:"run"`
	LabID     string `json:"lab"`
	ExpiresAt int64  `json:"exp"`
}

// Broker is a trusted, concurrency-safe semantic dispatch service.
type Broker struct {
	cfg      settings
	adapter  *semantic.HTTPAdapter
	ledger   *ledger
	attempts *provenance
	log      *slog.Logger
	now      func() time.Time
	capKey   []byte
	capTTL   time.Duration
	pacing   *dispatchPacer
}

// New validates the trusted startup configuration and builds a broker. No
// provider call or credential read happens here. Validation errors name a
// policy, never the endpoint or credential value.
func New(cfg Config) (*Broker, error) {
	normalized, err := normalizeConfig(cfg)
	if err != nil {
		return nil, err
	}
	adapter := &semantic.HTTPAdapter{
		URL:   normalized.ProviderURL,
		Model: normalized.Model,
		Token: normalized.Token,
	}
	if normalized.Transport != nil {
		// A redirect could move the credential and prompt to a host outside
		// the startup allowlist. Refuse every redirect.
		adapter.Client = &http.Client{
			Transport:     normalized.Transport,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		}
	}
	return &Broker{
		cfg:      normalized,
		adapter:  adapter,
		ledger:   newLedger(normalized.LabCapMicroUSD, normalized.RunCapMicroUSD, normalized.MaxCallsPerLab, normalized.MaxCallsPerRun),
		attempts: newProvenance(normalized.ProvenanceLimit),
		log:      normalized.Logger,
		now:      normalized.Now,
		capKey:   append([]byte(nil), normalized.CapabilityKey...),
		capTTL:   normalized.CapabilityTTL,
		pacing:   newDispatchPacer(),
	}, nil
}

// IssueRun mints a bounded, signed capability scoped to one lab and run.
// Only the trusted evaluator calls it; the token is not the provider key.
func (b *Broker) IssueRun(grant Grant) (string, error) {
	if b == nil {
		return "", errors.New("broker: broker is not configured")
	}
	if !validIdentifier(grant.RunID) || !validIdentifier(grant.LabID) {
		return "", errors.New("broker: invalid run or lab identifier")
	}
	claims := capabilityClaims{
		Version:   1,
		RunID:     grant.RunID,
		LabID:     grant.LabID,
		ExpiresAt: b.now().Add(b.capTTL).Unix(),
	}
	raw, err := json.Marshal(claims)
	if err != nil {
		return "", errors.New("broker: capability encoding failed")
	}
	payload := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, b.capKey)
	_, _ = mac.Write([]byte(payload))
	return payload + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

// Complete validates one candidate request and dispatches at most one
// provider call per attempt. Retryable HTTP statuses (429 and gateway/server
// errors) get a bounded retry, and every attempt reserves its own call and
// spend hold. Known usage settles the actual integer micro-USD cost; unknown,
// partial, or over-bound usage keeps the full conservative reservation,
// matching the existing semantic budget rules.
const (
	// maxProviderRetries bounds retries for retryable provider statuses.
	// Each retry is a separate reserved dispatch, so the ledger's call
	// ceilings and the run window still apply.
	maxProviderRetries = 4
	// Long requests can recover from one stalled first dispatch. Short
	// requests and later attempts retain their original shared deadline.
	firstAttemptLimit = 35 * time.Second
	maxRetryDelay     = 30 * time.Second
)

// retryableProviderStatus reports whether the provider's HTTP status is a
// transient condition worth another bounded attempt.
func retryableProviderStatus(status semantic.ProviderStatusError) bool {
	switch status.Status {
	case http.StatusTooManyRequests, http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		return true
	default:
		return false
	}
}

// retryDelay honors a bounded Retry-After hint, otherwise backs off
// exponentially up to eight seconds.
func retryDelay(retryAfter time.Duration, attempt int) time.Duration {
	if retryAfter > 0 {
		if retryAfter > maxRetryDelay {
			return maxRetryDelay
		}
		return retryAfter
	}
	delay := time.Second << attempt
	if delay > 8*time.Second {
		return 8 * time.Second
	}
	return delay
}

func sleepContext(ctx context.Context, delay time.Duration) error {
	if delay <= 0 {
		return ctx.Err()
	}
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func (b *Broker) Complete(ctx context.Context, capability string, req Request) (Response, error) {
	if err := ctx.Err(); err != nil {
		return Response{}, err
	}
	if b == nil {
		return Response{}, rejection("internal-error", http.StatusInternalServerError, errors.New("broker: broker is not configured"))
	}
	grant, err := b.verifyCapability(capability)
	if err != nil {
		return Response{}, rejection("unauthorized", http.StatusUnauthorized, ErrUnauthorized)
	}
	if err := validateRequest(req, b.cfg.Config); err != nil {
		return Response{}, err
	}
	userJSON, err := marshalUserPayload(req)
	if err != nil {
		return Response{}, rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
	}
	system := semantic.SystemPrompt
	if req.Repair {
		// The broker still owns the prompt. A repair retry only appends the
		// fixed note, so a rejected schema can be corrected without letting
		// the candidate supply instruction text.
		system += semantic.RepairNote
	}
	if int64(len(system))+int64(len(userJSON)) > b.cfg.Price.MaxInputTokens {
		return Response{}, rejection("input-too-large", http.StatusRequestEntityTooLarge, ErrInputTooLarge)
	}
	digest := sha256.Sum256([]byte(system + "\n" + userJSON))

	// One total deadline includes all provider attempts and backoff. Resetting
	// it for each retry can turn a configured 90s call into several minutes.
	ctx, cancelRequest := context.WithTimeout(ctx, b.cfg.Timeout)
	defer cancelRequest()
	for attempt := 0; attempt <= maxProviderRetries; attempt++ {
		if err := ctx.Err(); err != nil {
			return Response{}, requestContextRejection(err)
		}
		response, status, err := b.completeAttempt(ctx, grant, system, userJSON, digest, attempt == 0)
		if err == nil {
			return response, nil
		}
		// The broker pacer still applies between dispatches. The previous
		// reservation remains charged and the retry must reserve afresh.
		if attempt == 0 && errors.Is(err, ErrTimeout) && ctx.Err() == nil &&
			remainingTime(ctx) >= firstAttemptLimit+b.cfg.MinRequestInterval {
			continue
		}
		if !retryableProviderStatus(status) || attempt == maxProviderRetries {
			return Response{}, err
		}
		// A 429 installs a broker-wide cooldown in completeAttempt, including
		// when this is the last retry or the current caller cancels. The next
		// acquire waits for it without reserving another call/spend hold.
		if status.Status != http.StatusTooManyRequests {
			if err := sleepContext(ctx, retryDelay(status.RetryAfter, attempt)); err != nil {
				return Response{}, requestContextRejection(err)
			}
		}
	}
	return Response{}, rejection("provider-failed", http.StatusBadGateway, ErrProvider)
}

// Complete always installs a shared deadline. Without one, do not split the request.
func remainingTime(ctx context.Context) time.Duration {
	deadline, ok := ctx.Deadline()
	if !ok {
		return 0
	}
	return time.Until(deadline)
}

func (b *Broker) completeAttempt(ctx context.Context, grant Grant, system, userJSON string, digest [32]byte, first bool) (Response, semantic.ProviderStatusError, error) {
	release, err := b.pacing.acquire(ctx)
	if err != nil {
		return Response{}, semantic.ProviderStatusError{}, requestContextRejection(err)
	}
	var delay time.Duration
	defer func() { release(delay) }()
	if err := ctx.Err(); err != nil {
		return Response{}, semantic.ProviderStatusError{}, requestContextRejection(err)
	}
	requestID, err := newRequestID()
	if err != nil {
		return Response{}, semantic.ProviderStatusError{}, rejection("internal-error", http.StatusInternalServerError, errors.New("broker: request id unavailable"))
	}
	hold, err := b.ledger.Reserve(grant.LabID, grant.RunID, b.cfg.maxCost)
	if errors.Is(err, ErrBudgetExceeded) {
		return Response{}, semantic.ProviderStatusError{}, rejection("budget-exceeded", http.StatusPaymentRequired, ErrBudgetExceeded)
	}
	if errors.Is(err, ErrCallCeiling) {
		return Response{}, semantic.ProviderStatusError{}, rejection("call-ceiling", http.StatusTooManyRequests, ErrCallCeiling)
	}
	if err != nil {
		return Response{}, semantic.ProviderStatusError{}, rejection("internal-error", http.StatusInternalServerError, err)
	}

	started := time.Now()
	delay = b.cfg.MinRequestInterval
	// Account for time already spent waiting for a previous dispatch.
	// Leave room for another full attempt and the mandatory pacing delay.
	limit := b.cfg.Timeout
	if first && remainingTime(ctx) >= 2*firstAttemptLimit+b.cfg.MinRequestInterval {
		limit = firstAttemptLimit
	}
	callCtx, cancel := context.WithTimeout(ctx, limit)
	response, callErr := b.adapter.Complete(callCtx, semantic.CompletionRequest{
		System:          system,
		UserJSON:        userJSON,
		MaxOutputTokens: b.cfg.Price.MaxOutputTokens,
	})
	cancel()
	elapsed := time.Since(started).Milliseconds()

	record := AttemptRecord{
		Time:          b.now().UTC().Format(time.RFC3339Nano),
		RequestID:     requestID,
		LabID:         grant.LabID,
		RunID:         grant.RunID,
		Model:         b.cfg.Model,
		PromptSHA256:  hex.EncodeToString(digest[:]),
		ElapsedMillis: elapsed,
	}
	if callErr != nil {
		var status semantic.ProviderStatusError
		switch {
		case errors.As(callErr, &status):
			record.Outcome = "provider-status"
			record.ProviderStatus = status.Status
			if status.Status == http.StatusTooManyRequests {
				delay = max(delay, b.cfg.RateLimitCooldown, status.RetryAfter)
			}
		case errors.Is(callErr, context.DeadlineExceeded):
			record.Outcome = "timeout"
		case errors.Is(callErr, context.Canceled):
			record.Outcome = "canceled"
		default:
			record.Outcome = "provider-error"
		}
		// A dispatched attempt always retains its full reservation. The
		// raw transport error may contain a URL, credential, or prompt;
		// it is never recorded or logged.
		if err := b.ledger.Keep(hold); err != nil {
			b.record(record)
			return Response{}, semantic.ProviderStatusError{}, rejection("internal-error", http.StatusInternalServerError, errors.New("broker: accounting failed"))
		}
		b.record(record)
		switch record.Outcome {
		case "timeout":
			return Response{}, status, rejection("provider-timeout", http.StatusGatewayTimeout, ErrTimeout)
		case "canceled":
			return Response{}, status, rejection("request-canceled", http.StatusRequestTimeout, ErrCanceled)
		default:
			return Response{}, status, rejection("provider-failed", http.StatusBadGateway, ErrProvider)
		}
	}

	record.ProviderRequestID = response.RequestID
	record.InputTokens = response.InputTokens
	record.OutputTokens = response.OutputTokens
	record.UsageKnown = response.TokensKnown
	actual, known := billedMicroUSD(b.cfg.Price, response)
	if !known || actual > hold.amount {
		record.Outcome = "usage-unknown"
		if response.TokensKnown {
			record.Outcome = "usage-exceeds-bound"
		}
		if err := b.ledger.Keep(hold); err != nil {
			b.record(record)
			return Response{}, semantic.ProviderStatusError{}, rejection("internal-error", http.StatusInternalServerError, errors.New("broker: accounting failed"))
		}
	} else {
		record.Outcome = "completed"
		record.CostMicroUSD = &actual
		if err := b.ledger.Settle(hold, actual); err != nil {
			b.record(record)
			return Response{}, semantic.ProviderStatusError{}, rejection("internal-error", http.StatusInternalServerError, errors.New("broker: accounting failed"))
		}
	}
	b.record(record)
	return Response{
		RequestID:    requestID,
		Content:      response.Content,
		UsageKnown:   response.TokensKnown,
		InputTokens:  response.InputTokens,
		OutputTokens: response.OutputTokens,
	}, semantic.ProviderStatusError{}, nil
}

func requestContextRejection(err error) *Rejection {
	if errors.Is(err, context.DeadlineExceeded) {
		return rejection("provider-timeout", http.StatusGatewayTimeout, ErrTimeout)
	}
	return rejection("request-canceled", http.StatusRequestTimeout, ErrCanceled)
}

// Attempts returns the bounded provider-attempt provenance in insertion
// order (oldest first). It is for the trusted operator, never the candidate.
func (b *Broker) Attempts() []AttemptRecord {
	if b == nil {
		return nil
	}
	return b.attempts.Records()
}

// LabSpentMicroUSD reports settled spend plus open holds for a lab.
func (b *Broker) LabSpentMicroUSD(labID string) int64 {
	if b == nil {
		return 0
	}
	return b.ledger.LabSpent(labID)
}

// RunSpentMicroUSD reports settled spend plus open holds for a run.
func (b *Broker) RunSpentMicroUSD(runID string) int64 {
	if b == nil {
		return 0
	}
	return b.ledger.RunSpent(runID)
}

// LabCalls reports reserved provider attempts for a lab.
func (b *Broker) LabCalls(labID string) int64 {
	if b == nil {
		return 0
	}
	return b.ledger.LabCalls(labID)
}

// RunCalls reports reserved provider attempts for a run.
func (b *Broker) RunCalls(runID string) int64 {
	if b == nil {
		return 0
	}
	return b.ledger.RunCalls(runID)
}

func (b *Broker) record(attempt AttemptRecord) {
	b.attempts.Add(attempt)
	b.logAttempt(attempt)
}

// logAttempt emits only bounded provenance fields. It never receives the
// prompt, raw provider error, endpoint, header values, or provider key.
func (b *Broker) logAttempt(attempt AttemptRecord) {
	if b.log == nil {
		return
	}
	fields := []any{
		"requestId", attempt.RequestID,
		"runId", attempt.RunID,
		"labId", attempt.LabID,
		"model", attempt.Model,
		"promptSha256", attempt.PromptSHA256,
		"elapsedMs", attempt.ElapsedMillis,
		"outcome", attempt.Outcome,
	}
	if attempt.ProviderRequestID != "" {
		fields = append(fields, "providerRequestId", attempt.ProviderRequestID)
	}
	if attempt.UsageKnown {
		fields = append(fields, "inputTokens", attempt.InputTokens, "outputTokens", attempt.OutputTokens)
	}
	if attempt.CostMicroUSD != nil {
		fields = append(fields, "costMicroUSD", *attempt.CostMicroUSD)
	}
	if attempt.ProviderStatus != 0 {
		fields = append(fields, "providerHTTPStatus", attempt.ProviderStatus)
	}
	b.log.Info("trusted broker provider attempt", fields...)
}

func (b *Broker) verifyCapability(token string) (Grant, error) {
	if token == "" || len(token) > 4096 {
		return Grant{}, ErrUnauthorized
	}
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return Grant{}, ErrUnauthorized
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return Grant{}, ErrUnauthorized
	}
	gotMAC, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return Grant{}, ErrUnauthorized
	}
	mac := hmac.New(sha256.New, b.capKey)
	_, _ = mac.Write([]byte(parts[0]))
	if !hmac.Equal(gotMAC, mac.Sum(nil)) {
		return Grant{}, ErrUnauthorized
	}
	var claims capabilityClaims
	decoder := json.NewDecoder(strings.NewReader(string(payload)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&claims); err != nil {
		return Grant{}, ErrUnauthorized
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return Grant{}, ErrUnauthorized
	}
	if claims.Version != 1 || !validIdentifier(claims.RunID) || !validIdentifier(claims.LabID) || claims.ExpiresAt <= 0 {
		return Grant{}, ErrUnauthorized
	}
	if b.now().Unix() >= claims.ExpiresAt {
		return Grant{}, ErrUnauthorized
	}
	return Grant{RunID: claims.RunID, LabID: claims.LabID}, nil
}

func newRequestID() (string, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return "brk_" + hex.EncodeToString(raw[:]), nil
}

// billedMicroUSD reuses the semantic price arithmetic. It rejects token
// counts outside the configured conservative bound, so an over-reporting
// provider can never settle above the reservation.
func billedMicroUSD(price semantic.Price, response semantic.ModelResponse) (int64, bool) {
	if !response.TokensKnown || response.InputTokens < 0 || response.OutputTokens < 0 {
		return 0, false
	}
	if response.InputTokens > price.MaxInputTokens || response.OutputTokens > price.MaxOutputTokens {
		return 0, false
	}
	return (semantic.Price{
		Known:                  true,
		MaxInputTokens:         response.InputTokens,
		MaxOutputTokens:        response.OutputTokens,
		InputMicroUSDPerToken:  price.InputMicroUSDPerToken,
		OutputMicroUSDPerToken: price.OutputMicroUSDPerToken,
	}).ConservativeMicroUSD()
}
