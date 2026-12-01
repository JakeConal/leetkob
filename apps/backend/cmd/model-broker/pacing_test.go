package main

import (
	"testing"
	"time"
)

func TestLoadConfigSetsBoundedProviderPacing(t *testing.T) {
	values := fixtureEnv()
	cfg, err := loadConfig(func(name string) string { return values[name] }, fixtureReader)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MinRequestInterval != 5*time.Second || cfg.RateLimitCooldown != 30*time.Second {
		t.Fatalf("pacing defaults = %v / %v", cfg.MinRequestInterval, cfg.RateLimitCooldown)
	}
	values["BROKER_MIN_REQUEST_INTERVAL_MS"] = "10000"
	values["BROKER_RATE_LIMIT_COOLDOWN_MS"] = "20000"
	cfg, err = loadConfig(func(name string) string { return values[name] }, fixtureReader)
	if err != nil || cfg.MinRequestInterval != 10*time.Second || cfg.RateLimitCooldown != 20*time.Second {
		t.Fatalf("pacing overrides = %v / %v, err=%v", cfg.MinRequestInterval, cfg.RateLimitCooldown, err)
	}
	for _, name := range []string{"BROKER_MIN_REQUEST_INTERVAL_MS", "BROKER_RATE_LIMIT_COOLDOWN_MS"} {
		for _, value := range []string{"0", "-1", "30001", "invalid"} {
			t.Run(name+"/"+value, func(t *testing.T) {
				env := fixtureEnv()
				env[name] = value
				if _, err := loadConfig(func(key string) string { return env[key] }, fixtureReader); err == nil {
					t.Fatal("invalid provider pacing was accepted")
				}
			})
		}
	}
}
