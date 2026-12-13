package operations

import (
	"testing"
	"time"
)

func TestSLOWindowAndThreshold(t *testing.T) {
	at := time.Date(2026, 12, 13, 8, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		good, total int64
		state       string
		ratio       float64
	}{
		{0, 0, StateNoData, 0},
		{0, 1, StateFiring, 0},
		{18, 20, StateFiring, .90},
		{19, 20, StateHealthy, .95},
		{20, 20, StateHealthy, 1},
	} {
		status := SLO(&at, tc.good, tc.total)
		if status.State != tc.state || status.ThresholdSeconds != 60 || status.WindowMinutes != 15 || status.Target != .95 {
			t.Fatalf("got %#v", status)
		}
		if status.WindowEnd == nil || !status.WindowEnd.Equal(at.Add(-time.Minute)) ||
			status.WindowStart == nil || !status.WindowStart.Equal(at.Add(-16*time.Minute)) {
			t.Fatalf("wrong bounds %#v", status)
		}
		if tc.total == 0 && status.Ratio != nil || tc.total > 0 && (status.Ratio == nil || *status.Ratio != tc.ratio) {
			t.Fatalf("wrong ratio %#v", status)
		}
	}
}
