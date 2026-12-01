package broker

import (
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

const (
	defaultMaxRequestBytes        int64 = 256 << 10
	defaultMaxStatementBytes      int64 = 8 << 10
	defaultMaxSourceBytes         int64 = 192 << 10
	defaultMaxConstraintTextBytes int64 = 4 << 10
	defaultMaxConstraints               = 64
	defaultTimeout                      = 30 * time.Second
	defaultMinRequestInterval           = 5 * time.Second
	defaultRateLimitCooldown            = 30 * time.Second
	defaultRunCapMicroUSD         int64 = 100_000
	defaultMaxCallsPerLab         int64 = 160
	defaultMaxCallsPerRun         int64 = 32
	defaultProvenanceLimit              = 256
	defaultCapabilityTTL                = time.Hour

	hardMaxRequestBytes   int64 = 4 << 20
	hardMaxProvenance           = 4096
	hardMaxCapabilityTTL        = 24 * time.Hour
	minCapabilityKeyBytes       = 32
)

// Config is trusted startup configuration. ProviderURL, Model, Token and
// CapabilityKey are set by the operator and are never accepted from a
// candidate request. Transport is optional; tests inject a fake round
// tripper and production leaves it nil so the semantic adapter uses a
// proxy-free, no-redirect client. The broker always disables redirects.
type Config struct {
	ProviderURL            string
	AllowedHosts           []string
	Model                  string
	AllowedModels          []string
	Token                  string
	CapabilityKey          []byte
	Transport              http.RoundTripper
	Price                  semantic.Price
	Timeout                time.Duration
	MinRequestInterval     time.Duration
	RateLimitCooldown      time.Duration
	MaxRequestBytes        int64
	MaxStatementBytes      int64
	MaxSourceBytes         int64
	MaxConstraintTextBytes int64
	MaxConstraints         int
	LabCapMicroUSD         int64
	RunCapMicroUSD         int64
	MaxCallsPerLab         int64
	MaxCallsPerRun         int64
	ProvenanceLimit        int
	CapabilityTTL          time.Duration
	Logger                 *slog.Logger
	Now                    func() time.Time
}

type settings struct {
	Config
	maxCost int64
}

func normalizeConfig(cfg Config) (settings, error) {
	cfg.ProviderURL = strings.TrimSpace(cfg.ProviderURL)
	cfg.Model = strings.TrimSpace(cfg.Model)
	if cfg.ProviderURL == "" {
		return settings{}, errors.New("broker: provider endpoint is required")
	}
	parsed, err := url.Parse(cfg.ProviderURL)
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.Opaque != "" {
		return settings{}, errors.New("broker: provider endpoint must be an HTTPS URL without credentials, query or fragment")
	}
	if parsed.Port() != "" {
		if _, err := strconv.Atoi(parsed.Port()); err != nil {
			return settings{}, errors.New("broker: provider endpoint port is invalid")
		}
	}
	hosts := make(map[string]struct{}, len(cfg.AllowedHosts))
	for _, host := range cfg.AllowedHosts {
		host = strings.ToLower(strings.TrimSpace(host))
		if host == "" {
			return settings{}, errors.New("broker: allowed provider hosts must not be empty")
		}
		hosts[host] = struct{}{}
	}
	if len(hosts) == 0 {
		return settings{}, errors.New("broker: at least one allowed provider host is required")
	}
	if _, ok := hosts[strings.ToLower(parsed.Host)]; !ok {
		return settings{}, errors.New("broker: provider host is not allowlisted")
	}
	models := make(map[string]struct{}, len(cfg.AllowedModels))
	for _, model := range cfg.AllowedModels {
		model = strings.TrimSpace(model)
		if model == "" {
			return settings{}, errors.New("broker: allowed models must not be empty")
		}
		models[model] = struct{}{}
	}
	if len(models) == 0 {
		return settings{}, errors.New("broker: at least one allowed model is required")
	}
	if _, ok := models[cfg.Model]; !ok {
		return settings{}, errors.New("broker: model is not allowlisted")
	}
	if cfg.Token == "" || strings.ContainsAny(cfg.Token, "\r\n") {
		return settings{}, errors.New("broker: provider credential is missing or malformed")
	}
	cfg.Token = strings.TrimSpace(cfg.Token)
	if cfg.Token == "" {
		return settings{}, errors.New("broker: provider credential is missing or malformed")
	}
	if len(cfg.CapabilityKey) < minCapabilityKeyBytes {
		return settings{}, errors.New("broker: capability key must be at least 32 bytes")
	}
	if !cfg.Price.Known || cfg.Price.MaxInputTokens <= 0 || cfg.Price.MaxOutputTokens <= 0 {
		return settings{}, errors.New("broker: a complete, bounded price schedule is required")
	}
	if _, ok := cfg.Price.ConservativeMicroUSD(); !ok {
		return settings{}, errors.New("broker: model price bound is invalid")
	}
	if cfg.Timeout == 0 {
		cfg.Timeout = defaultTimeout
	}
	if cfg.Timeout < 0 || cfg.Timeout > 120*time.Second {
		return settings{}, errors.New("broker: provider timeout must be between 1 and 120 seconds")
	}
	if cfg.MinRequestInterval == 0 {
		cfg.MinRequestInterval = defaultMinRequestInterval
	}
	if cfg.RateLimitCooldown == 0 {
		cfg.RateLimitCooldown = defaultRateLimitCooldown
	}
	if cfg.MinRequestInterval < 0 || cfg.MinRequestInterval > 30*time.Second {
		return settings{}, errors.New("broker: invalid provider request interval")
	}
	if cfg.RateLimitCooldown < 0 || cfg.RateLimitCooldown > 30*time.Second {
		return settings{}, errors.New("broker: invalid provider rate-limit cooldown")
	}
	cfg.MaxRequestBytes = defaultInt64(cfg.MaxRequestBytes, defaultMaxRequestBytes)
	cfg.MaxStatementBytes = defaultInt64(cfg.MaxStatementBytes, defaultMaxStatementBytes)
	cfg.MaxSourceBytes = defaultInt64(cfg.MaxSourceBytes, defaultMaxSourceBytes)
	cfg.MaxConstraintTextBytes = defaultInt64(cfg.MaxConstraintTextBytes, defaultMaxConstraintTextBytes)
	if cfg.MaxConstraints == 0 {
		cfg.MaxConstraints = defaultMaxConstraints
	}
	if cfg.MaxRequestBytes <= 0 || cfg.MaxRequestBytes > hardMaxRequestBytes {
		return settings{}, errors.New("broker: invalid request byte ceiling")
	}
	if cfg.MaxStatementBytes <= 0 || cfg.MaxStatementBytes > cfg.MaxRequestBytes {
		return settings{}, errors.New("broker: invalid statement byte ceiling")
	}
	if cfg.MaxSourceBytes <= 0 || cfg.MaxSourceBytes > cfg.MaxRequestBytes {
		return settings{}, errors.New("broker: invalid source byte ceiling")
	}
	if cfg.MaxConstraintTextBytes <= 0 || cfg.MaxConstraintTextBytes > cfg.MaxRequestBytes {
		return settings{}, errors.New("broker: invalid constraint byte ceiling")
	}
	if cfg.MaxConstraints <= 0 || cfg.MaxConstraints > 1024 {
		return settings{}, errors.New("broker: invalid constraint count ceiling")
	}
	cfg.LabCapMicroUSD = defaultInt64(cfg.LabCapMicroUSD, semantic.LabCapMicroUSD)
	cfg.RunCapMicroUSD = defaultInt64(cfg.RunCapMicroUSD, defaultRunCapMicroUSD)
	if cfg.LabCapMicroUSD <= 0 || cfg.RunCapMicroUSD <= 0 {
		return settings{}, errors.New("broker: spending ceilings must be positive")
	}
	if cfg.LabCapMicroUSD > semantic.LabCapMicroUSD {
		return settings{}, errors.New("broker: lab spending ceiling exceeds the repository cap")
	}
	cfg.MaxCallsPerLab = defaultInt64(cfg.MaxCallsPerLab, defaultMaxCallsPerLab)
	cfg.MaxCallsPerRun = defaultInt64(cfg.MaxCallsPerRun, defaultMaxCallsPerRun)
	if cfg.MaxCallsPerLab <= 0 || cfg.MaxCallsPerRun <= 0 {
		return settings{}, errors.New("broker: call ceilings must be positive")
	}
	if cfg.ProvenanceLimit == 0 {
		cfg.ProvenanceLimit = defaultProvenanceLimit
	}
	if cfg.ProvenanceLimit < 0 || cfg.ProvenanceLimit > hardMaxProvenance {
		return settings{}, errors.New("broker: invalid provenance record ceiling")
	}
	if cfg.CapabilityTTL == 0 {
		cfg.CapabilityTTL = defaultCapabilityTTL
	}
	if cfg.CapabilityTTL < 0 || cfg.CapabilityTTL > hardMaxCapabilityTTL {
		return settings{}, errors.New("broker: invalid capability lifetime")
	}
	if cfg.Logger == nil {
		cfg.Logger = slog.New(slog.DiscardHandler)
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	cfg.ProviderURL = parsed.String()
	maxCost, _ := cfg.Price.ConservativeMicroUSD()
	return settings{Config: cfg, maxCost: maxCost}, nil
}

func defaultInt64(value, fallback int64) int64 {
	if value == 0 {
		return fallback
	}
	return value
}
