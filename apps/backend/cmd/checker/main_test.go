package main

import (
	"testing"
	"time"
)

func TestRunDeadlineLeavesTimeBeforeTheMarkerCutoff(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	t.Setenv("MODEL_BROKER_URL", " \t")
	for _, tc := range []struct {
		value string
		want  time.Duration
	}{
		{"", 10 * time.Minute},
		{"0", 10 * time.Minute},
		{"600", 10 * time.Minute},
		{"1739", 1739 * time.Second},
		{"1741", 29 * time.Minute},
		{"1800", 29 * time.Minute},
		{"9223372036854775807", 29 * time.Minute},
	} {
		t.Run(tc.value, func(t *testing.T) {
			t.Setenv("RUN_TIMEOUT_SECONDS", tc.value)
			if got := runTimeoutFromEnv(); got != tc.want {
				t.Fatalf("run timeout = %s, want %s", got, tc.want)
			}
		})
	}
}

func TestRunDeadlineOfflineIgnoresBrokerSettings(t *testing.T) {
	t.Setenv("MODEL_OFF", "1")
	t.Setenv("MODEL_BROKER_URL", "http://broker:8090/v1/semantic")
	t.Setenv("RUN_TIMEOUT_SECONDS", "3000")
	if got := runTimeoutFromEnv(); got != 29*time.Minute {
		t.Fatalf("offline run timeout = %s, want 29m", got)
	}
}

func TestRunDeadlineBrokerUsesTheConfiguredCIWindow(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	t.Setenv("MODEL_BROKER_URL", "http://broker:8090/v1/semantic")
	for _, tc := range []struct {
		value string
		want  time.Duration
	}{
		{"", 10 * time.Minute},
		{"1500", 25 * time.Minute},
		{"3000", 50 * time.Minute},
		{"9223372037", 10 * time.Minute},
	} {
		t.Run(tc.value, func(t *testing.T) {
			t.Setenv("RUN_TIMEOUT_SECONDS", tc.value)
			if got := runTimeoutFromEnv(); got != tc.want {
				t.Fatalf("broker run timeout = %s, want %s", got, tc.want)
			}
		})
	}
}
