package postgres

import (
	"context"
	"fmt"
	"sort"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/operations"
)

// OperationsRepo projects only the diagnostic columns consumed by the
// dashboard. Authentication and authorization remain in the HTTP layer.
type OperationsRepo struct {
	Store *Store
}

var _ operations.Repository = (*OperationsRepo)(nil)

func (p *OperationsRepo) Metrics(ctx context.Context, q operations.Query) (operations.Metrics, error) {
	out := operations.Metrics{From: q.From, To: q.To, ObservedAt: q.ObservedAt, LabID: q.LabID}
	err := p.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		if err := readSpanMetrics(ctx, tx, q, &out); err != nil {
			return err
		}
		if err := readQueueMetrics(ctx, tx, q, &out.Queue); err != nil {
			return err
		}
		if err := readBudgetMetrics(ctx, tx, q, &out.Model); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			SELECT count(*), count(*) FILTER (WHERE verdict = 'unsure')
			FROM findings
			WHERE created_at >= $1 AND created_at < $2
			  AND ($3::uuid IS NULL OR lab_id = $3::uuid)`, q.From, q.To, q.LabID).Scan(&out.Findings.Total, &out.Findings.Unsure); err != nil {
			return fmt.Errorf("postgres: operations findings: %w", err)
		}
		return nil
	})
	if err != nil {
		return operations.Metrics{}, err
	}
	out.Requests.RatePerSecond = float64(out.Requests.Count) / q.To.Sub(q.From).Seconds()
	if out.Findings.Total > 0 {
		ratio := float64(out.Findings.Unsure) / float64(out.Findings.Total)
		out.Findings.UnsureShare = &ratio
	}
	return out, nil
}

func readSpanMetrics(ctx context.Context, tx *Tx, q operations.Query, metrics *operations.Metrics) error {
	err := tx.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE operation = 'http.request'),
		       count(*) FILTER (WHERE operation = 'http.request' AND http_status BETWEEN 400 AND 499),
		       count(*) FILTER (WHERE operation = 'http.request' AND http_status >= 500),
		       count(*) FILTER (WHERE operation = 'judge.sandbox'),
		       percentile_cont(0.50) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE operation = 'judge.sandbox'),
		       percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE operation = 'judge.sandbox'),
		       count(*) FILTER (WHERE operation = 'model.call'),
		       count(DISTINCT submission_id) FILTER (WHERE operation = 'model.call'),
		       count(*) FILTER (WHERE operation = 'model.call' AND status <> 'ok'),
		       count(*) FILTER (WHERE operation = 'model.call' AND status = 'timeout'),
		       count(DISTINCT submission_id) FILTER (WHERE operation = 'model.budget' AND status = 'rejected'),
		       percentile_cont(0.50) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE operation = 'model.call'),
		       percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE operation = 'model.call')
		FROM telemetry_spans
		WHERE started_at >= $1 AND started_at < $2
		  AND ($3::uuid IS NULL OR lab_id = $3::uuid)`, q.From, q.To, q.LabID).Scan(
		&metrics.Requests.Count, &metrics.Requests.ClientErrors, &metrics.Requests.ServerErrors,
		&metrics.Judge.Count, &metrics.Judge.P50MS, &metrics.Judge.P95MS,
		&metrics.Model.Calls, &metrics.Model.Submissions, &metrics.Model.Errors, &metrics.Model.Timeouts,
		&metrics.Model.CapBlockedSubmissions, &metrics.Model.P50MS, &metrics.Model.P95MS,
	)
	if err != nil {
		return fmt.Errorf("postgres: operations spans: %w", err)
	}
	return nil
}

func readQueueMetrics(ctx context.Context, tx *Tx, q operations.Query, queue *operations.QueueMetrics) error {
	rows, err := tx.Query(ctx, `
		SELECT kind, count(*) FILTER (WHERE state IN ('pending', 'leased')) AS depth,
		       min(created_at) FILTER (WHERE state IN ('pending', 'leased')),
		       max(completed_at) FILTER (WHERE state IN ('done', 'failed', 'superseded'))
		FROM jobs
		WHERE ($1::uuid IS NULL OR lab_id = $1::uuid) AND kind IN ('judge', 'check')
		GROUP BY kind`, q.LabID)
	if err != nil {
		return fmt.Errorf("postgres: operations jobs: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var kind string
		var oldest, lastCompleted *time.Time
		var state operations.QueueState
		if err := rows.Scan(&kind, &state.Depth, &oldest, &lastCompleted); err != nil {
			return fmt.Errorf("postgres: operations queue row: %w", err)
		}
		if oldest != nil {
			age := max(0, q.ObservedAt.Sub(*oldest).Seconds())
			state.OldestAgeSeconds = &age
		} else if lastCompleted != nil {
			drainedAt := lastCompleted.UTC()
			state.DrainedAt = &drainedAt
		}
		switch kind {
		case "judge":
			queue.Judge = state
		case "check":
			queue.Check = state
		}
	}
	return rows.Err()
}

func readBudgetMetrics(ctx context.Context, tx *Tx, q operations.Query, model *operations.ModelMetrics) error {
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(sum(settled_micros) FILTER (WHERE state = 'settled' AND in_window), 0)::bigint,
		       COALESCE(sum(reserved_micros) FILTER (WHERE state = 'open' AND in_window), 0)::bigint,
		       count(*) FILTER (WHERE state = 'open' AND in_window),
		       count(*) FILTER (WHERE state = 'kept' AND in_window),
		       COALESCE(sum(reserved_micros) FILTER (WHERE state = 'kept' AND in_window), 0)::bigint,
		       COALESCE(sum(settled_micros) FILTER (WHERE state = 'settled'), 0)::bigint,
		       COALESCE(sum(charged_micros), 0)::bigint,
		       (SELECT budget_cap_micros FROM labs WHERE id = $3::uuid)
		FROM (
			SELECT state, reserved_micros, settled_micros,
			       created_at >= $1 AND created_at < $2 AS in_window,
			       CASE state
			           WHEN 'settled' THEN settled_micros
			           WHEN 'open' THEN reserved_micros
			           WHEN 'kept' THEN reserved_micros
			           ELSE 0
			       END AS charged_micros
			FROM budget_reservations
			WHERE ($3::uuid IS NULL OR lab_id = $3::uuid)
		) holds`, q.From, q.To, q.LabID).Scan(
		&model.CostMicros, &model.ReservedMicros, &model.PendingReservations,
		&model.UnknownCostReservations, &model.UnknownCostMicros, &model.SettledToDateMicros, &model.ChargedMicros, &model.CapMicros,
	)
	if err != nil {
		return fmt.Errorf("postgres: operations budget: %w", err)
	}
	return nil
}

func (p *OperationsRepo) Trace(ctx context.Context, submissionID string) (operations.Trace, error) {
	rows, err := p.Store.pool.Query(ctx, `
		SELECT trace_id::text, span_id::text, parent_span_id::text, service, operation,
		       started_at, ended_at, duration_ms, level, status, attempt, model_attempt,
		       http_status, method, route, model, input_tokens, output_tokens, cost_micros, verdict
		FROM telemetry_spans
		WHERE submission_id = $1::uuid
		ORDER BY started_at, span_id`, submissionID)
	if err != nil {
		return operations.Trace{}, fmt.Errorf("postgres: operations trace: %w", err)
	}
	defer rows.Close()
	out := operations.Trace{SubmissionID: submissionID, Logs: []operations.Log{}, Spans: []operations.Span{}}
	for rows.Next() {
		var span operations.Span
		var log operations.Log
		if err := rows.Scan(
			&span.TraceID, &span.SpanID, &span.ParentSpanID, &span.Service, &span.Name,
			&span.StartedAt, &span.EndedAt, &span.DurationMS, &log.Level, &span.Status, &span.Attempt, &span.ModelAttempt,
			&log.HTTPStatus, &log.Method, &log.Route, &span.Model, &span.InputTokens, &span.OutputTokens, &span.CostMicros, &span.Verdict,
		); err != nil {
			return operations.Trace{}, fmt.Errorf("postgres: operations trace row: %w", err)
		}
		span.StartedAt = span.StartedAt.UTC()
		span.EndedAt = span.EndedAt.UTC()
		log.Time, log.Service, log.SubmissionID, log.TraceID = span.EndedAt, span.Service, submissionID, span.TraceID
		log.Event, log.Status, log.Attempt, log.ModelAttempt = span.Name, span.Status, span.Attempt, span.ModelAttempt
		out.Spans = append(out.Spans, span)
		out.Logs = append(out.Logs, log)
	}
	if err := rows.Err(); err != nil {
		return operations.Trace{}, err
	}
	if len(out.Spans) == 0 {
		return operations.Trace{}, operations.ErrTraceNotFound
	}
	sort.SliceStable(out.Logs, func(i, j int) bool { return out.Logs[i].Time.Before(out.Logs[j].Time) })
	return out, nil
}
