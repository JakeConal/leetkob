package operations

import (
	"context"
	"log/slog"
	"time"
)

const (
	SLOThreshold = time.Minute
	SLOWindow    = 15 * time.Minute
	SLOTarget    = 0.95

	StateNoData  = "no-data"
	StateHealthy = "healthy"
	StateFiring  = "firing"
)

type Alerts struct {
	SLO     SLOStatus `json:"slo"`
	History []Alert   `json:"history"`
}

type SLOStatus struct {
	State            string     `json:"state"`
	Target           float64    `json:"target"`
	ThresholdSeconds int64      `json:"thresholdSeconds"`
	WindowMinutes    int64      `json:"windowMinutes"`
	WindowStart      *time.Time `json:"windowStart"`
	WindowEnd        *time.Time `json:"windowEnd"`
	EvaluatedAt      *time.Time `json:"evaluatedAt"`
	Total            int64      `json:"total"`
	Good             int64      `json:"good"`
	Ratio            *float64   `json:"ratio"`
}

type Alert struct {
	ID          int64      `json:"id"`
	FiredAt     time.Time  `json:"firedAt"`
	ResolvedAt  *time.Time `json:"resolvedAt"`
	WindowStart time.Time  `json:"windowStart"`
	WindowEnd   time.Time  `json:"windowEnd"`
	Total       int64      `json:"total"`
	Good        int64      `json:"good"`
	Ratio       float64    `json:"ratio"`
}

// SLOBounds identifies the fully observed receipt window. The upper bound
// excludes the current observation horizon of 60 seconds.
func SLOBounds(at time.Time) (start, end time.Time) {
	end = at.Add(-SLOThreshold)
	return end.Add(-SLOWindow), end
}

// SLO computes the public assessment of one sample. An empty window has
// no success ratio and cannot prove recovery from an earlier breach.
func SLO(evaluatedAt *time.Time, good, total int64) SLOStatus {
	out := SLOStatus{
		State: StateNoData, Target: SLOTarget,
		ThresholdSeconds: int64(SLOThreshold / time.Second),
		WindowMinutes:    int64(SLOWindow / time.Minute),
		EvaluatedAt:      evaluatedAt, Good: good, Total: total,
	}
	if evaluatedAt != nil {
		start, end := SLOBounds(*evaluatedAt)
		out.WindowStart, out.WindowEnd = &start, &end
	}
	if total == 0 {
		return out
	}
	ratio := float64(good) / float64(total)
	out.Ratio = &ratio
	out.State = StateHealthy
	if ratio < SLOTarget {
		out.State = StateFiring
	}
	return out
}

// Transition identifies a firing or resolution that has committed durably.
// A nil transition means the evaluation left alert history unchanged.
type Transition struct {
	State  string
	Alert  Alert
	Sample SLOStatus
}

type Evaluator interface {
	EvaluateSLO(context.Context, time.Time) (*Transition, error)
}

// RunSLO checks immediately on startup and once per minute. The repository
// serializes instances, so each evaluated minute and alert is recorded once.
func RunSLO(ctx context.Context, evaluator Evaluator, logger *slog.Logger) {
	check := func() {
		at := time.Now().UTC().Truncate(time.Minute)
		checkCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		transition, err := evaluator.EvaluateSLO(checkCtx, at)
		if err != nil {
			if ctx.Err() == nil {
				logger.Warn("slo evaluation failed", "service", "api", "slo", "judge-result-60s", "evaluatedAt", at)
			}
			return
		}
		if transition != nil {
			logger.Info("slo alert changed", "service", "api", "slo", "judge-result-60s",
				"state", transition.State, "alertId", transition.Alert.ID, "evaluatedAt", at,
				"windowStart", transition.Sample.WindowStart, "windowEnd", transition.Sample.WindowEnd,
				"good", transition.Sample.Good, "total", transition.Sample.Total)
		}
	}

	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	check()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			check()
		}
	}
}
