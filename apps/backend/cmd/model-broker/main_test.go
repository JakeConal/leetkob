package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/broker"
)

const (
	fixtureToken = "SYNTHETIC-NOT-A-LIVE-PROVIDER-KEY"
	fixtureKey   = "0123456789abcdef0123456789abcdef"
)

func fixtureEnv() map[string]string {
	return map[string]string{
		"BROKER_PROVIDER_URL":               "https://provider.example/v1/chat/completions",
		"BROKER_MODEL":                      "fixture-model",
		"BROKER_ALLOWED_HOSTS":              "provider.example",
		"BROKER_ALLOWED_MODELS":             "fixture-model",
		"BROKER_TOKEN_FILE":                 "/fixture/token",
		"BROKER_CAPABILITY_KEY_FILE":        "/fixture/key",
		"BROKER_INPUT_MICRO_USD_PER_TOKEN":  "0",
		"BROKER_OUTPUT_MICRO_USD_PER_TOKEN": "0",
	}
}

func fixtureReader(path string) (string, error) {
	switch path {
	case "/fixture/token":
		return fixtureToken, nil
	case "/fixture/key":
		return fixtureKey, nil
	default:
		return "", errors.New("unexpected path")
	}
}

func TestLoadConfigUsesOnlyConfiguredFilesAndCeilings(t *testing.T) {
	values := fixtureEnv()
	cfg, err := loadConfig(func(name string) string { return values[name] }, fixtureReader)
	if err != nil {
		t.Fatalf("loadConfig: %v", err)
	}
	if cfg.Token != fixtureToken || string(cfg.CapabilityKey) != fixtureKey {
		t.Fatal("synthetic startup credentials were not loaded")
	}
	if cfg.ProviderURL != "https://provider.example/v1/chat/completions" || cfg.Model != "fixture-model" {
		t.Fatalf("provider configuration = %+v", cfg)
	}
	if cfg.LabCapMicroUSD != 250_000 || cfg.RunCapMicroUSD != 100_000 {
		t.Fatalf("spending ceilings = %d / %d", cfg.LabCapMicroUSD, cfg.RunCapMicroUSD)
	}
	if cfg.MaxCallsPerLab != 160 || cfg.MaxCallsPerRun != 32 {
		t.Fatalf("call ceilings = %d / %d", cfg.MaxCallsPerLab, cfg.MaxCallsPerRun)
	}
	if _, err := broker.New(cfg); err != nil {
		t.Fatalf("valid fixture configuration was rejected: %v", err)
	}
}

func TestLoadConfigRejectsInvalidValuesWithoutLeakingSecrets(t *testing.T) {
	cases := map[string]func(map[string]string){
		"missing provider":     func(v map[string]string) { delete(v, "BROKER_PROVIDER_URL") },
		"missing model":        func(v map[string]string) { delete(v, "BROKER_MODEL") },
		"missing hosts":        func(v map[string]string) { delete(v, "BROKER_ALLOWED_HOSTS") },
		"missing models":       func(v map[string]string) { delete(v, "BROKER_ALLOWED_MODELS") },
		"missing token file":   func(v map[string]string) { delete(v, "BROKER_TOKEN_FILE") },
		"missing key file":     func(v map[string]string) { delete(v, "BROKER_CAPABILITY_KEY_FILE") },
		"missing input price":  func(v map[string]string) { delete(v, "BROKER_INPUT_MICRO_USD_PER_TOKEN") },
		"missing output price": func(v map[string]string) { delete(v, "BROKER_OUTPUT_MICRO_USD_PER_TOKEN") },
		"bad timeout":          func(v map[string]string) { v["BROKER_TIMEOUT_SECONDS"] = "not-a-number" },
		"timeout bound":        func(v map[string]string) { v["BROKER_TIMEOUT_SECONDS"] = "121" },
		"lab above ceiling":    func(v map[string]string) { v["BROKER_LAB_CAP_MICRO_USD"] = "250001" },
		"zero run cap":         func(v map[string]string) { v["BROKER_RUN_CAP_MICRO_USD"] = "0" },
		"zero calls":           func(v map[string]string) { v["BROKER_MAX_CALLS_PER_RUN"] = "0" },
		"negative ttl":         func(v map[string]string) { v["BROKER_CAPABILITY_TTL_SECONDS"] = "-1" },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			values := fixtureEnv()
			mutate(values)
			_, err := loadConfig(func(name string) string { return values[name] }, fixtureReader)
			if err == nil {
				t.Fatal("invalid configuration was accepted")
			}
			if strings.Contains(err.Error(), fixtureToken) || strings.Contains(err.Error(), fixtureKey) {
				t.Fatalf("configuration error leaked a synthetic secret: %v", err)
			}
		})
	}
}

func TestUnsafeEndpointIsRejectedAfterLoadingSafeGenericConfig(t *testing.T) {
	for name, endpoint := range map[string]string{
		"http":        "http://provider.example/v1",
		"credentials": "https://user:" + fixtureToken + "@provider.example/v1",
		"query":       "https://provider.example/v1?key=" + fixtureToken,
		"fragment":    "https://provider.example/v1#key",
		"other host":  "https://evil.example/v1",
	} {
		t.Run(name, func(t *testing.T) {
			values := fixtureEnv()
			values["BROKER_PROVIDER_URL"] = endpoint
			cfg, err := loadConfig(func(name string) string { return values[name] }, fixtureReader)
			if err != nil {
				t.Fatalf("loadConfig unexpectedly rejected the shape before broker validation: %v", err)
			}
			if _, err := broker.New(cfg); err == nil {
				t.Fatal("unsafe provider endpoint was accepted")
			}
		})
	}
}

func TestReadSecretBoundsAndRedacts(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "fixture-token")
	if err := os.WriteFile(path, []byte(fixtureToken+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := readSecret(path)
	if err != nil || got != fixtureToken {
		t.Fatalf("readSecret = %q err=%v", got, err)
	}
	oversized := filepath.Join(dir, "oversized")
	if err := os.WriteFile(oversized, []byte(strings.Repeat("x", maxSecretBytes+1)), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := readSecret(oversized); err == nil || strings.Contains(err.Error(), "x") {
		t.Fatalf("oversized secret error = %v", err)
	}
	if _, err := readSecret(filepath.Join(dir, "missing")); err == nil {
		t.Fatal("missing secret was accepted")
	}
}
