// Package operations defines the read model and objective for PA#5 monitoring.
// Its records expose correlation and performance data only.
package operations

import (
	"context"
	"errors"
	"time"
)

var ErrTraceNotFound = errors.New("submission trace not found")

// Repository supplies the dashboard's three read-only views.
type Repository interface {
	Metrics(context.Context, Query) (Metrics, error)
	Trace(context.Context, string) (Trace, error)
	Alerts(context.Context) (Alerts, error)
}

type Query struct {
	From       time.Time
	To         time.Time
	ObservedAt time.Time
	LabID      *string
}

type Metrics struct {
	From       time.Time      `json:"from"`
	To         time.Time      `json:"to"`
	ObservedAt time.Time      `json:"observedAt"`
	LabID      *string        `json:"labId"`
	Requests   RequestMetrics `json:"requests"`
	Queue      QueueMetrics   `json:"queue"`
	Judge      JudgeMetrics   `json:"judge"`
	Model      ModelMetrics   `json:"model"`
	Findings   FindingMetrics `json:"findings"`
}

type RequestMetrics struct {
	Count         int64   `json:"count"`
	RatePerSecond float64 `json:"ratePerSecond"`
	ClientErrors  int64   `json:"clientErrors"`
	ServerErrors  int64   `json:"serverErrors"`
}

type QueueMetrics struct {
	Judge QueueState `json:"judge"`
	Check QueueState `json:"check"`
}

type QueueState struct {
	Depth            int64      `json:"depth"`
	OldestAgeSeconds *float64   `json:"oldestAgeSeconds"`
	DrainedAt        *time.Time `json:"drainedAt"`
}

type JudgeMetrics struct {
	Count int64    `json:"count"`
	P50MS *float64 `json:"p50Ms"`
	P95MS *float64 `json:"p95Ms"`
}

type ModelMetrics struct {
	Calls                   int64    `json:"calls"`
	Submissions             int64    `json:"submissions"`
	Errors                  int64    `json:"errors"`
	Timeouts                int64    `json:"timeouts"`
	CapBlockedSubmissions   int64    `json:"capBlockedSubmissions"`
	P50MS                   *float64 `json:"p50Ms"`
	P95MS                   *float64 `json:"p95Ms"`
	CostMicros              int64    `json:"costMicros"`
	ReservedMicros          int64    `json:"reservedMicros"`
	PendingReservations     int64    `json:"pendingReservations"`
	UnknownCostReservations int64    `json:"unknownCostReservations"`
	UnknownCostMicros       int64    `json:"unknownCostMicros"`
	SettledToDateMicros     int64    `json:"settledToDateMicros"`
	ChargedMicros           int64    `json:"chargedMicros"`
	CapMicros               *int64   `json:"capMicros"`
}

type FindingMetrics struct {
	Total       int64    `json:"total"`
	Unsure      int64    `json:"unsure"`
	UnsureShare *float64 `json:"unsureShare"`
}

type Trace struct {
	SubmissionID string `json:"submissionId"`
	Logs         []Log  `json:"logs"`
	Spans        []Span `json:"spans"`
}

type Log struct {
	Time         time.Time `json:"time"`
	Level        string    `json:"level"`
	Service      string    `json:"service"`
	SubmissionID string    `json:"submissionId"`
	TraceID      string    `json:"traceId"`
	Event        string    `json:"event"`
	Status       string    `json:"status"`
	Attempt      *int      `json:"attempt"`
	ModelAttempt *int      `json:"modelAttempt,omitempty"`
	HTTPStatus   *int      `json:"httpStatus,omitempty"`
	Method       *string   `json:"method,omitempty"`
	Route        *string   `json:"route,omitempty"`
}

type Span struct {
	TraceID      string    `json:"traceId"`
	SpanID       string    `json:"spanId"`
	ParentSpanID *string   `json:"parentSpanId"`
	Service      string    `json:"service"`
	Name         string    `json:"name"`
	StartedAt    time.Time `json:"startedAt"`
	EndedAt      time.Time `json:"endedAt"`
	DurationMS   int64     `json:"durationMs"`
	Status       string    `json:"status"`
	Attempt      *int      `json:"attempt"`
	ModelAttempt *int      `json:"modelAttempt,omitempty"`
	Model        *string   `json:"model,omitempty"`
	InputTokens  *int64    `json:"inputTokens,omitempty"`
	OutputTokens *int64    `json:"outputTokens,omitempty"`
	CostMicros   *int64    `json:"costMicros,omitempty"`
	Verdict      *string   `json:"verdict,omitempty"`
}
