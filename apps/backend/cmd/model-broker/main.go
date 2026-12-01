// Command model-broker runs the trusted PA#4 semantic model broker. It is
// the only process that reads a provider credential. Candidates receive a
// signed run-scoped capability and can reach only the bounded semantic POST
// and health routes. The command has no shell, filesystem-browsing, tool or
// arbitrary-network API for a candidate.
//
// The broker listens on loopback by default. Provider URL, model, pricing and
// ceilings come from startup configuration; a request cannot change them.
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/broker"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

const maxSecretBytes = 8192

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("command", "model-broker")

	if hasFlag("issue-run") {
		issueAndExit(logger, flagValue("issue-run"), flagValue("lab"))
	}

	cfg, err := loadConfig(os.Getenv, readSecret)
	if err != nil {
		logger.Error("model broker configuration rejected", "error", err)
		os.Exit(2)
	}
	service, err := broker.New(cfg)
	if err != nil {
		logger.Error("model broker configuration rejected", "error", err)
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	listen := strings.TrimSpace(os.Getenv("BROKER_LISTEN"))
	if listen == "" {
		listen = "127.0.0.1:8090"
	}
	if _, _, err := net.SplitHostPort(listen); err != nil {
		logger.Error("model broker listen address is invalid")
		os.Exit(2)
	}
	server := &http.Server{
		Addr:              listen,
		Handler:           service.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      cfg.Timeout + 5*time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    8 << 10,
	}

	errCh := make(chan error, 1)
	go func() {
		errCh <- server.ListenAndServe()
	}()
	logger.Info("trusted model broker listening",
		"listen", listen,
		"model", cfg.Model,
		"timeoutSeconds", int64(cfg.Timeout/time.Second),
		"minRequestIntervalMs", int64(cfg.MinRequestInterval/time.Millisecond),
		"rateLimitCooldownMs", int64(cfg.RateLimitCooldown/time.Millisecond),
		"maxRequestBytes", cfg.MaxRequestBytes,
		"labCapMicroUSD", cfg.LabCapMicroUSD,
		"runCapMicroUSD", cfg.RunCapMicroUSD,
		"maxCallsPerLab", cfg.MaxCallsPerLab,
		"maxCallsPerRun", cfg.MaxCallsPerRun,
	)

	select {
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Warn("model broker shutdown did not complete cleanly")
		}
	case err := <-errCh:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("model broker server stopped")
			os.Exit(2)
		}
	}
}

func issueAndExit(logger *slog.Logger, runID, labID string) {
	if labID == "" {
		logger.Error("--issue-run requires --lab")
		os.Exit(2)
	}
	cfg, err := loadConfig(os.Getenv, readSecret)
	if err != nil {
		logger.Error("model broker configuration rejected", "error", err)
		os.Exit(2)
	}
	service, err := broker.New(cfg)
	if err != nil {
		logger.Error("model broker configuration rejected", "error", err)
		os.Exit(2)
	}
	token, err := service.IssueRun(broker.Grant{RunID: runID, LabID: labID})
	if err != nil {
		logger.Error("run capability could not be issued")
		os.Exit(2)
	}
	// The capability is written only to stdout for the trusted evaluator.
	// It is not a provider credential and is never logged. Issue mode must
	// terminate here; falling through would start the long-running server and
	// make the trusted evaluator hang.
	fmt.Println(token)
	os.Exit(0)
}

func loadConfig(getenv func(string) string, readFile func(string) (string, error)) (broker.Config, error) {
	providerURL := strings.TrimSpace(getenv("BROKER_PROVIDER_URL"))
	model := strings.TrimSpace(getenv("BROKER_MODEL"))
	if providerURL == "" || model == "" {
		return broker.Config{}, errors.New("broker: BROKER_PROVIDER_URL and BROKER_MODEL are required")
	}
	hosts := splitList(getenv("BROKER_ALLOWED_HOSTS"))
	models := splitList(getenv("BROKER_ALLOWED_MODELS"))
	if len(hosts) == 0 || len(models) == 0 {
		return broker.Config{}, errors.New("broker: BROKER_ALLOWED_HOSTS and BROKER_ALLOWED_MODELS are required")
	}
	tokenPath := strings.TrimSpace(getenv("BROKER_TOKEN_FILE"))
	keyPath := strings.TrimSpace(getenv("BROKER_CAPABILITY_KEY_FILE"))
	if tokenPath == "" || keyPath == "" {
		return broker.Config{}, errors.New("broker: BROKER_TOKEN_FILE and BROKER_CAPABILITY_KEY_FILE are required")
	}
	token, err := readFile(tokenPath)
	if err != nil || token == "" {
		return broker.Config{}, errors.New("broker: provider credential file is unavailable or empty")
	}
	key, err := readFile(keyPath)
	if err != nil || len(key) < 32 {
		return broker.Config{}, errors.New("broker: capability key file is unavailable or too short")
	}

	timeout, err := envInt64(getenv, "BROKER_TIMEOUT_SECONDS", 30, 1, 120)
	if err != nil {
		return broker.Config{}, err
	}
	minInterval, err := envInt64(getenv, "BROKER_MIN_REQUEST_INTERVAL_MS", 5000, 1, 30_000)
	if err != nil {
		return broker.Config{}, err
	}
	cooldown, err := envInt64(getenv, "BROKER_RATE_LIMIT_COOLDOWN_MS", 30_000, 1, 30_000)
	if err != nil {
		return broker.Config{}, err
	}
	maxRequest, err := envInt64(getenv, "BROKER_MAX_REQUEST_BYTES", 256<<10, 1, 4<<20)
	if err != nil {
		return broker.Config{}, err
	}
	maxStatement, err := envInt64(getenv, "BROKER_MAX_STATEMENT_BYTES", 8<<10, 1, maxRequest)
	if err != nil {
		return broker.Config{}, err
	}
	maxSource, err := envInt64(getenv, "BROKER_MAX_SOURCE_BYTES", 192<<10, 1, maxRequest)
	if err != nil {
		return broker.Config{}, err
	}
	maxConstraintText, err := envInt64(getenv, "BROKER_MAX_CONSTRAINT_TEXT_BYTES", 4<<10, 1, maxRequest)
	if err != nil {
		return broker.Config{}, err
	}
	maxConstraints, err := envInt64(getenv, "BROKER_MAX_CONSTRAINTS", 64, 1, 1024)
	if err != nil {
		return broker.Config{}, err
	}
	labCap, err := envInt64(getenv, "BROKER_LAB_CAP_MICRO_USD", semantic.LabCapMicroUSD, 1, semantic.LabCapMicroUSD)
	if err != nil {
		return broker.Config{}, err
	}
	runCap, err := envInt64(getenv, "BROKER_RUN_CAP_MICRO_USD", 100_000, 1, 1<<62)
	if err != nil {
		return broker.Config{}, err
	}
	maxLabCalls, err := envInt64(getenv, "BROKER_MAX_CALLS_PER_LAB", 160, 1, 1000)
	if err != nil {
		return broker.Config{}, err
	}
	maxRunCalls, err := envInt64(getenv, "BROKER_MAX_CALLS_PER_RUN", 32, 1, 10_000)
	if err != nil {
		return broker.Config{}, err
	}
	provenance, err := envInt64(getenv, "BROKER_PROVENANCE_LIMIT", 256, 1, 4096)
	if err != nil {
		return broker.Config{}, err
	}
	ttl, err := envInt64(getenv, "BROKER_CAPABILITY_TTL_SECONDS", 3600, 1, 86400)
	if err != nil {
		return broker.Config{}, err
	}
	inPrice, err := envInt64(getenv, "BROKER_INPUT_MICRO_USD_PER_TOKEN", -1, 0, 1_000_000)
	if err != nil {
		return broker.Config{}, err
	}
	outPrice, err := envInt64(getenv, "BROKER_OUTPUT_MICRO_USD_PER_TOKEN", -1, 0, 1_000_000)
	if err != nil {
		return broker.Config{}, err
	}
	maxInput, err := envInt64(getenv, "BROKER_MAX_INPUT_TOKENS", 120_000, 1, 1_000_000)
	if err != nil {
		return broker.Config{}, err
	}
	maxOutput, err := envInt64(getenv, "BROKER_MAX_OUTPUT_TOKENS", 1500, 1, 16_000)
	if err != nil {
		return broker.Config{}, err
	}
	cfg := broker.Config{
		ProviderURL:            providerURL,
		AllowedHosts:           hosts,
		Model:                  model,
		AllowedModels:          models,
		Token:                  token,
		CapabilityKey:          []byte(key),
		Price:                  semantic.Price{Known: true, MaxInputTokens: maxInput, MaxOutputTokens: maxOutput, InputMicroUSDPerToken: inPrice, OutputMicroUSDPerToken: outPrice},
		Timeout:                time.Duration(timeout) * time.Second,
		MinRequestInterval:     time.Duration(minInterval) * time.Millisecond,
		RateLimitCooldown:      time.Duration(cooldown) * time.Millisecond,
		MaxRequestBytes:        maxRequest,
		MaxStatementBytes:      maxStatement,
		MaxSourceBytes:         maxSource,
		MaxConstraintTextBytes: maxConstraintText,
		MaxConstraints:         int(maxConstraints),
		LabCapMicroUSD:         labCap,
		RunCapMicroUSD:         runCap,
		MaxCallsPerLab:         maxLabCalls,
		MaxCallsPerRun:         maxRunCalls,
		ProvenanceLimit:        int(provenance),
		CapabilityTTL:          time.Duration(ttl) * time.Second,
		Logger:                 slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("command", "model-broker"),
	}
	return cfg, nil
}

func readSecret(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", errors.New("secret file unavailable")
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxSecretBytes+1))
	if err != nil || len(raw) > maxSecretBytes {
		return "", errors.New("secret file invalid")
	}
	value := strings.TrimSpace(string(raw))
	if value == "" {
		return "", errors.New("secret file empty")
	}
	return value, nil
}

func envInt64(getenv func(string) string, name string, fallback, minimum, maximum int64) (int64, error) {
	value := fallback
	if raw := strings.TrimSpace(getenv(name)); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil {
			return 0, errors.New("broker: invalid numeric configuration")
		}
		value = parsed
	}
	if value < minimum || value > maximum {
		return 0, errors.New("broker: numeric configuration is outside its bound")
	}
	return value, nil
}

func splitList(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if part = strings.TrimSpace(part); part != "" {
			out = append(out, part)
		}
	}
	return out
}

func hasFlag(name string) bool {
	for _, arg := range os.Args[1:] {
		if arg == "--"+name || arg == "-"+name || strings.HasPrefix(arg, "--"+name+"=") {
			return true
		}
	}
	return false
}

func flagValue(name string) string {
	for i := 1; i < len(os.Args); i++ {
		arg := os.Args[i]
		if arg == "--"+name || arg == "-"+name {
			if i+1 < len(os.Args) {
				return strings.TrimSpace(os.Args[i+1])
			}
			return ""
		}
		if prefix := "--" + name + "="; strings.HasPrefix(arg, prefix) {
			return strings.TrimSpace(strings.TrimPrefix(arg, prefix))
		}
	}
	return ""
}
