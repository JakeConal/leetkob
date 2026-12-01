package main

import (
	"testing"
	"time"
)

func TestRunDeadlineLeavesTimeBeforeTheMarkerCutoff(t *testing.T) {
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
