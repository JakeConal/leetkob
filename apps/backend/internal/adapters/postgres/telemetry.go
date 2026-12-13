package postgres

import (
	"context"

	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

var _ telemetry.Sink = (*Store)(nil)

// RecordSpan persists the operational allowlist. It runs outside the business
// transaction so a recording failure cannot roll back a submission or verdict.
func (s *Store) RecordSpan(ctx context.Context, span telemetry.Span) error {
	_, err := s.spans.Exec(ctx, `
		INSERT INTO telemetry_spans (
			span_id, trace_id, parent_span_id, submission_id, lab_id, job_id,
			service, operation, level, status, started_at, ended_at, duration_ms,
			attempt, model_attempt, http_status, method, route, model,
			input_tokens, output_tokens, cost_micros, reservation_id, verdict
		) VALUES (
			$1, $2, NULLIF($3, '')::uuid, NULLIF($4, '')::uuid, NULLIF($5, '')::uuid, NULLIF($6, '')::uuid,
			$7, $8, $9, $10, $11, $12, $13, NULLIF($14, 0), NULLIF($15, 0),
			NULLIF($16, 0), NULLIF($17, ''), NULLIF($18, ''), NULLIF($19, ''),
			$20, $21, $22, NULLIF($23, '')::uuid, NULLIF($24, '')
		)`,
		span.SpanID, span.TraceID, span.ParentSpanID, span.SubmissionID, span.LabID, span.JobID,
		span.Service, span.Operation, span.Level, span.Status, span.StartedAt, span.EndedAt, span.DurationMS,
		span.Attempt, span.ModelAttempt, span.HTTPStatus, span.Method, span.Route, span.Model,
		span.InputTokens, span.OutputTokens, span.CostMicros, span.ReservationID, span.Verdict)
	return err
}
