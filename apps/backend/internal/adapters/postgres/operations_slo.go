package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/operations"
)

const operationsSLOLockID int64 = 38021006

var _ operations.Evaluator = (*OperationsRepo)(nil)

func (p *OperationsRepo) Alerts(ctx context.Context) (operations.Alerts, error) {
	out := operations.Alerts{History: []operations.Alert{}}
	err := p.Store.WithinReadOnlyRepeatable(ctx, func(ctx context.Context, tx *Tx) error {
		var evaluatedAt time.Time
		var good, total int64
		err := tx.QueryRow(ctx, `
			SELECT evaluated_at, good, total FROM operations_slo_latest WHERE singleton`).Scan(&evaluatedAt, &good, &total)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			out.SLO = operations.SLO(nil, 0, 0)
		case err != nil:
			return fmt.Errorf("postgres: operations SLO latest: %w", err)
		default:
			evaluatedAt = evaluatedAt.UTC()
			out.SLO = operations.SLO(&evaluatedAt, good, total)
		}
		rows, err := tx.Query(ctx, `
			SELECT id, fired_at, resolved_at, window_start, window_end, total, good
			FROM operations_slo_alerts ORDER BY id DESC LIMIT 100`)
		if err != nil {
			return fmt.Errorf("postgres: operations alert history: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			alert, err := scanOperationsAlert(rows)
			if err != nil {
				return err
			}
			out.History = append(out.History, alert)
		}
		return rows.Err()
	})
	if err != nil {
		return operations.Alerts{}, err
	}
	return out, nil
}

func (p *OperationsRepo) EvaluateSLO(ctx context.Context, at time.Time) (*operations.Transition, error) {
	at = at.UTC().Truncate(time.Minute)
	start, end := operations.SLOBounds(at)
	var transition *operations.Transition
	err := p.Store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, operationsSLOLockID); err != nil {
			return err
		}
		var previous time.Time
		err := tx.QueryRow(ctx, `SELECT evaluated_at FROM operations_slo_latest WHERE singleton`).Scan(&previous)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if !at.After(previous) {
			return nil
		}

		var good, total int64
		err = tx.QueryRow(ctx, `
			SELECT count(*) FILTER (
				WHERE v.submission_id IS NOT NULL
				  AND COALESCE(j.completed_at, v.created_at) <= s.received_at + interval '1 second' * $3::int),
			       count(*)
			FROM submissions s
			LEFT JOIN judge_verdicts v
			  ON v.submission_id = s.id
			 AND v.test_revision = s.test_revision
			 AND v.constraint_revision = s.constraint_revision
			LEFT JOIN jobs j
			  ON j.submission_id = s.id AND j.kind = 'judge' AND j.state = 'done'
			 AND j.generation = s.generation
			 AND j.test_revision = s.test_revision AND j.constraint_revision = s.constraint_revision
			WHERE s.received_at >= $1 AND s.received_at < $2`, start, end, int(operations.SLOThreshold/time.Second)).Scan(&good, &total)
		if err != nil {
			return fmt.Errorf("postgres: operations objective sample: %w", err)
		}
		if err := tx.Exec(ctx, `
			INSERT INTO operations_slo_latest (evaluated_at, good, total) VALUES ($1, $2, $3)
			ON CONFLICT (singleton) DO UPDATE
			SET evaluated_at = EXCLUDED.evaluated_at, good = EXCLUDED.good, total = EXCLUDED.total`, at, good, total); err != nil {
			return err
		}

		sample := operations.SLO(&at, good, total)
		var row pgx.Row
		var state string
		switch sample.State {
		case operations.StateFiring:
			state = operations.StateFiring
			row = tx.QueryRow(ctx, `
				INSERT INTO operations_slo_alerts (fired_at, window_start, window_end, total, good)
				VALUES ($1, $2, $3, $4, $5)
				ON CONFLICT DO NOTHING
				RETURNING id, fired_at, resolved_at, window_start, window_end, total, good`, at, start, end, total, good)
		case operations.StateHealthy:
			state = "resolved"
			row = tx.QueryRow(ctx, `
				UPDATE operations_slo_alerts SET resolved_at = $1 WHERE resolved_at IS NULL
				RETURNING id, fired_at, resolved_at, window_start, window_end, total, good`, at)
		default:
			return nil
		}
		alert, err := scanOperationsAlert(row)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		transition = &operations.Transition{State: state, Alert: alert, Sample: sample}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return transition, nil
}

type scanner interface {
	Scan(...any) error
}

func scanOperationsAlert(row scanner) (operations.Alert, error) {
	var a operations.Alert
	if err := row.Scan(&a.ID, &a.FiredAt, &a.ResolvedAt, &a.WindowStart, &a.WindowEnd, &a.Total, &a.Good); err != nil {
		return operations.Alert{}, fmt.Errorf("postgres: operations alert row: %w", err)
	}
	a.FiredAt, a.WindowStart, a.WindowEnd = a.FiredAt.UTC(), a.WindowStart.UTC(), a.WindowEnd.UTC()
	if a.ResolvedAt != nil {
		resolvedAt := a.ResolvedAt.UTC()
		a.ResolvedAt = &resolvedAt
	}
	a.Ratio = float64(a.Good) / float64(a.Total)
	return a, nil
}
