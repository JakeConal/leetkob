// Package telemetry records operational timings without handling application payloads.
package telemetry

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"slices"
	"time"
)

const (
	HTTPRequest  = "http.request"
	JudgeQueue   = "judge.queue"
	JudgeRun     = "judge.sandbox"
	JudgeStore   = "judge.store"
	CheckQueue   = "check.queue"
	CheckRun     = "check.run"
	Analyzer     = "check.analyzer"
	HardRules    = "check.hard_rules"
	CheckStore   = "check.store"
	ModelCall    = "model.call"
	ModelBudget  = "model.budget"
	ModelOffline = "model.offline"
)

const (
	OK        = "ok"
	Error     = "error"
	Timeout   = "timeout"
	Cancelled = "cancelled"
	Stale     = "stale"
	Rejected  = "rejected"
)

// Link is the trace context carried by a durable queue row.
type Link struct {
	TraceID string
	SpanID  string
}

// Span is the allowlisted projection written to both structured logs and the
// trace store. Optional identifiers are empty and optional numbers are nil.
type Span struct {
	SpanID       string
	TraceID      string
	ParentSpanID string
	SubmissionID string
	LabID        string
	JobID        string
	Service      string
	Operation    string
	Level        string
	Status       string
	StartedAt    time.Time
	EndedAt      time.Time
	DurationMS   int64
	Attempt      int
	Fields
}

// Fields are controlled values from the route registration, model configuration,
// judge verdict enum and usage counters. Callers never pass arbitrary error text.
type Fields struct {
	Method        string
	Route         string
	HTTPStatus    int
	Model         string
	ModelAttempt  int
	InputTokens   *int64
	OutputTokens  *int64
	CostMicros    *int64
	ReservationID string
	Verdict       string
}

type Sink interface {
	RecordSpan(context.Context, Span) error
}

type Recorder struct {
	Service string
	Sink    Sink
	Log     *slog.Logger
}

type contextKey struct{}
type modelKey struct{}
type constraintKey struct{}

var constraintIDPattern = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]{0,31}$`)

// WithConstraintIDs scopes worker log metadata to one decision or model batch.
// Reject the whole list on malformed historical IDs instead of logging a
// misleading subset. Keep TA text and source out of both logs and spans.
func WithConstraintIDs(ctx context.Context, ids []string) context.Context {
	if current(ctx) == nil {
		return ctx
	}
	// Match the lab limit, independently bounding worker log size.
	if len(ids) > 20 {
		ids = nil
	}
	for _, id := range ids {
		if !constraintIDPattern.MatchString(id) {
			ids = nil
			break
		}
	}
	return context.WithValue(ctx, constraintKey{}, slices.Clone(ids))
}

type modelAttempt struct {
	number        int
	reservationID string
}

// WithModelAttempt attaches the repair attempt and its durable budget hold.
// Uninstrumented callers retain their existing context.
func WithModelAttempt(ctx context.Context, number int, reservationID string) context.Context {
	if current(ctx) == nil {
		return ctx
	}
	return context.WithValue(ctx, modelKey{}, modelAttempt{number: number, reservationID: safeID(reservationID)})
}

func CurrentModelFields(ctx context.Context) Fields {
	meta, _ := ctx.Value(modelKey{}).(modelAttempt)
	return Fields{ModelAttempt: meta.number, ReservationID: meta.reservationID}
}

type trace struct {
	recorder     *Recorder
	link         Link
	parent       string
	submissionID string
	labID        string
	jobID        string
	attempt      int
}

type ActiveSpan struct {
	trace     *trace
	operation string
	started   time.Time
}

func current(ctx context.Context) *trace {
	value, _ := ctx.Value(contextKey{}).(*trace)
	return value
}

// CurrentLink returns the active span identifiers for an enqueued child job.
func CurrentLink(ctx context.Context) Link {
	if t := current(ctx); t != nil {
		return t.link
	}
	return Link{}
}

// BindHTTP associates an authorized HTTP operation with durable IDs. Only the
// request goroutine updates the root span before its response completes.
func BindHTTP(ctx context.Context, labID, submissionID string) {
	if t := current(ctx); t != nil && t.jobID == "" {
		t.labID = safeID(labID)
		t.submissionID = safeID(submissionID)
	}
}

// SubmissionID returns a submission ID for a model budget hold in the same lab.
func SubmissionID(ctx context.Context, labID string) string {
	if labID == "" {
		return ""
	}
	if t := current(ctx); t != nil && t.labID == labID {
		return t.submissionID
	}
	return ""
}

// Claim records the interval from queue availability to lease acquisition,
// then makes the queue span the parent of the processing steps.
func (r *Recorder) Claim(ctx context.Context, operation string, link Link, submissionID, labID, jobID string, attempt int, available, leased time.Time) context.Context {
	if r == nil {
		return ctx
	}
	if link.TraceID == "" {
		// Jobs accepted by older versions have no originating HTTP span.
		link.TraceID = safeID(submissionID)
		if link.TraceID == "" {
			link.TraceID = newID()
		}
	}
	if leased.IsZero() {
		leased = time.Now()
	}
	if available.IsZero() || available.After(leased) {
		available = leased
	}
	t := &trace{
		recorder: r, link: Link{TraceID: link.TraceID, SpanID: newID()}, parent: link.SpanID,
		submissionID: safeID(submissionID), labID: safeID(labID), jobID: safeID(jobID), attempt: attempt,
	}
	span := &ActiveSpan{trace: t, operation: operation, started: available}
	span.finish(ctx, leased, OK, Fields{})
	return context.WithValue(ctx, contextKey{}, t)
}

func Start(ctx context.Context, operation string) (context.Context, *ActiveSpan) {
	parent := current(ctx)
	if parent == nil {
		return ctx, nil
	}
	child := *parent
	child.parent = parent.link.SpanID
	child.link.SpanID = newID()
	span := &ActiveSpan{trace: &child, operation: operation, started: time.Now()}
	return context.WithValue(ctx, contextKey{}, &child), span
}

func Status(err error) string {
	switch {
	case err == nil:
		return OK
	case errors.Is(err, context.DeadlineExceeded):
		return Timeout
	case errors.Is(err, context.Canceled):
		return Cancelled
	default:
		return Error
	}
}

// LogAttrs links a diagnostic to the same sanitized identifiers as the span.
func (s *ActiveSpan) LogAttrs() []any {
	if s == nil {
		return nil
	}
	return []any{"traceId", s.trace.link.TraceID, "spanId", s.trace.link.SpanID, "submissionId", s.trace.submissionID}
}

func (s *ActiveSpan) End(ctx context.Context, status string, fields Fields) {
	if s != nil {
		s.finish(ctx, time.Now(), status, fields)
	}
}

func (s *ActiveSpan) finish(ctx context.Context, ended time.Time, status string, fields Fields) {
	t := s.trace
	level := "info"
	logLevel := slog.LevelInfo
	switch status {
	case Error, Timeout:
		level = "error"
		logLevel = slog.LevelError
	case Rejected:
		level = "warn"
		logLevel = slog.LevelWarn
	}
	span := Span{
		SpanID: t.link.SpanID, TraceID: t.link.TraceID, ParentSpanID: t.parent,
		SubmissionID: t.submissionID, LabID: t.labID, JobID: t.jobID, Attempt: t.attempt,
		Service: t.recorder.Service, Operation: s.operation, Level: level, Status: status,
		StartedAt: s.started.UTC(), EndedAt: ended.UTC(), DurationMS: ended.Sub(s.started).Milliseconds(), Fields: fields,
	}
	log := t.recorder.Log
	if log != nil {
		attrs := []any{
			"service", span.Service, "operation", span.Operation, "traceId", span.TraceID,
			"spanId", span.SpanID, "parentSpanId", span.ParentSpanID, "submissionId", span.SubmissionID,
			"labId", span.LabID, "jobId", span.JobID, "status", status, "durationMs", span.DurationMS,
		}
		if span.Attempt > 0 {
			attrs = append(attrs, "attempt", span.Attempt)
		}
		if span.HTTPStatus > 0 {
			attrs = append(attrs, "httpStatus", span.HTTPStatus, "method", span.Method, "route", span.Route)
		}
		if span.Operation == HardRules || span.Operation == ModelCall || span.Operation == ModelOffline {
			if ids, ok := ctx.Value(constraintKey{}).([]string); ok && ids != nil {
				attrs = append(attrs, "constraintIds", ids)
			}
		}
		if span.ModelAttempt > 0 {
			attrs = append(attrs, "modelAttempt", span.ModelAttempt, "model", span.Model)
		}
		if span.CostMicros != nil {
			attrs = append(attrs, "costMicros", *span.CostMicros)
		}
		if span.InputTokens != nil {
			attrs = append(attrs, "inputTokens", *span.InputTokens)
		}
		if span.OutputTokens != nil {
			attrs = append(attrs, "outputTokens", *span.OutputTokens)
		}
		if span.Verdict != "" {
			attrs = append(attrs, "verdict", span.Verdict)
		}
		log.Log(ctx, logLevel, "operation completed", attrs...)
	}
	if t.recorder.Sink != nil {
		// A disconnected client or expired provider call still leaves evidence.
		writeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 500*time.Millisecond)
		defer cancel()
		if err := t.recorder.Sink.RecordSpan(writeCtx, span); err != nil && log != nil {
			log.With(s.LogAttrs()...).Error("telemetry persistence failed", "service", span.Service, "operation", span.Operation)
		}
	}
}

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func safeID(id string) string {
	if uuidPattern.MatchString(id) {
		return id
	}
	return ""
}

func newID() string {
	var id [16]byte
	_, _ = rand.Read(id[:])
	id[6] = id[6]&0x0f | 0x40
	id[8] = id[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", id[:4], id[4:6], id[6:8], id[8:10], id[10:])
}
