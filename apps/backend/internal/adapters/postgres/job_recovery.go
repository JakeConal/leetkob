package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/judge"
	"github.com/JakeConal/leetkob/backend/internal/submit"
)

var (
	_ judge.LeaseRenewer    = (*Store)(nil)
	_ checking.LeaseRenewer = (*Store)(nil)

	ErrRecoveryInvalid     = errors.New("postgres: invalid job recovery arguments")
	ErrRecoveryNotFound    = errors.New("postgres: failed job not found for submission")
	ErrRecoveryPublished   = errors.New("postgres: cannot recover a job after lab publication")
	ErrRecoveryNotFailed   = errors.New("postgres: job is not in failed state")
	ErrRecoveryNotEligible = errors.New("postgres: submission is not eligible for check recovery")
)

// RecoveredJob summarizes an operator recovery action without exposing source
// code, student identity, or credentials.
type RecoveredJob struct {
	SubmissionID    string         `json:"submissionId"`
	LabID           string         `json:"labId"`
	Kind            domain.JobKind `json:"kind"`
	PreviousJobID   string         `json:"previousJobId"`
	NewJobID        string         `json:"newJobId"`
	State           string         `json:"state"`
	AlreadyComplete bool           `json:"alreadyComplete"`
	ReceivedAt      time.Time      `json:"receivedAt"`
}

// RenewJobLease extends an active, unexpired lease for the exact job ID,
// attempt fence, and worker ID. It never revives an expired lease, never
// shortens a lease, and returns false once ownership is lost or expired.
func (s *Store) RenewJobLease(ctx context.Context, job domain.Job, workerID string, now, expires time.Time) (bool, error) {
	if job.JobID == "" || job.Attempt < 1 || workerID == "" || now.IsZero() || !expires.After(now) {
		return false, errors.New("postgres: invalid lease renewal")
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE jobs
		SET lease_expires_at = $1
		WHERE id = $2::uuid
		  AND attempt = $3
		  AND state = 'leased'
		  AND worker_id = $4
		  AND lease_expires_at > $5
		  AND lease_expires_at < $1`,
		expires.UTC(), job.JobID, job.Attempt, workerID, now.UTC())
	if err != nil {
		return false, fmt.Errorf("postgres: renew lease: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// RequeueFailedJob recovers a submission whose durable judge or check job
// exhausted all retry attempts. It requires DB-owner privileges (updating
// jobs.id is not granted to leetkob_worker), issues a fresh job ID so no stale
// attempt from the failed fence can commit, preserves submissions.received_at
// and counted_selections, and refuses to mutate already-published labs.
func (s *Store) RequeueFailedJob(ctx context.Context, submissionID string, kind domain.JobKind) (RecoveredJob, error) {
	if !submit.ValidUUID(submissionID) || (kind != domain.KindJudge && kind != domain.KindCheck) {
		return RecoveredJob{}, ErrRecoveryInvalid
	}
	var out RecoveredJob
	err := s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		var labID, subState, sourceSHA string
		var judgeVerdict *string
		var generation, testRev, constraintRev int
		var receivedAt time.Time
		err := tx.QueryRow(ctx, `
			SELECT lab_id::text, generation, test_revision, constraint_revision,
			       state, judge_verdict, source_sha256, received_at
			FROM submissions
			WHERE id = $1::uuid`, submissionID).Scan(
			&labID, &generation, &testRev, &constraintRev,
			&subState, &judgeVerdict, &sourceSHA, &receivedAt)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrRecoveryNotFound
		}
		if err != nil {
			return fmt.Errorf("postgres: load submission for recovery: %w", err)
		}
		if err := tx.Exec(ctx, `SELECT 1 FROM labs WHERE id = $1::uuid FOR UPDATE`, labID); err != nil {
			return err
		}
		published, err := labPublished(ctx, tx, labID)
		if err != nil {
			return err
		}
		if published {
			return ErrRecoveryPublished
		}
		var jobID, jobState string
		err = tx.QueryRow(ctx, `
			SELECT id::text, state
			FROM jobs
			WHERE submission_id = $1::uuid
			  AND kind = $2
			  AND generation = $3
			  AND test_revision = $4
			  AND constraint_revision = $5
			FOR UPDATE`, submissionID, string(kind), generation, testRev, constraintRev).Scan(&jobID, &jobState)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrRecoveryNotFound
		}
		if err != nil {
			return fmt.Errorf("postgres: lock failed job for recovery: %w", err)
		}
		if jobState != "failed" {
			return ErrRecoveryNotFailed
		}
		out = RecoveredJob{
			SubmissionID:  submissionID,
			LabID:         labID,
			Kind:          kind,
			PreviousJobID: jobID,
			ReceivedAt:    receivedAt.UTC(),
		}
		switch kind {
		case domain.KindJudge:
			var hasVerdict bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1 FROM judge_verdicts
					WHERE submission_id = $1::uuid AND test_revision = $2 AND constraint_revision = $3
				)`, submissionID, testRev, constraintRev).Scan(&hasVerdict); err != nil {
				return err
			}
			if hasVerdict || judgeVerdict != nil {
				if err := tx.Exec(ctx, `
					UPDATE jobs
					SET state = 'done', lease_expires_at = NULL, worker_id = NULL,
					    last_error = NULL, completed_at = clock_timestamp()
					WHERE id = $1::uuid`, jobID); err != nil {
					return err
				}
				if err := tx.Exec(ctx, `
					UPDATE submissions
					SET state = 'judged', infrastructure_error = NULL
					WHERE id = $1::uuid AND judge_verdict IS NOT NULL`, submissionID); err != nil {
					return err
				}
				out.NewJobID = jobID
				out.State = "done"
				out.AlreadyComplete = true
				return nil
			}
			if err := tx.QueryRow(ctx, `
				UPDATE jobs
				SET id = gen_random_uuid(),
				    state = 'pending',
				    attempt = 0,
				    lease_expires_at = NULL,
				    worker_id = NULL,
				    last_error = NULL,
				    available_at = clock_timestamp(),
				    completed_at = NULL
				WHERE id = $1::uuid
				RETURNING id::text`, jobID).Scan(&out.NewJobID); err != nil {
				return fmt.Errorf("postgres: requeue judge job: %w", err)
			}
			if err := tx.Exec(ctx, `
				UPDATE submissions
				SET state = 'queued', infrastructure_error = NULL
				WHERE id = $1::uuid AND judge_verdict IS NULL`, submissionID); err != nil {
				return fmt.Errorf("postgres: reset submission state for recovery: %w", err)
			}
			out.State = "pending"
			return nil

		case domain.KindCheck:
			if judgeVerdict == nil || *judgeVerdict != judge.VerdictAC {
				return ErrRecoveryNotEligible
			}
			var findingsComplete bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (
					SELECT 1
					FROM lab_constraints c
					LEFT JOIN findings f
					  ON f.submission_id = $1::uuid
					 AND f.lab_id = $2::uuid
					 AND f.constraint_id = c.constraint_id
					 AND f.generation = $3
					 AND f.test_revision = $4
					 AND f.constraint_revision = $5
					 AND f.source_sha256 = $6
					WHERE c.lab_id = $2::uuid AND c.revision = $5
					GROUP BY c.lab_id, c.revision
					HAVING count(f.id) = count(*)
				)`, submissionID, labID, generation, testRev, constraintRev, sourceSHA).Scan(&findingsComplete); err != nil {
				return err
			}
			if findingsComplete {
				if err := tx.Exec(ctx, `
					UPDATE jobs
					SET state = 'done', lease_expires_at = NULL, worker_id = NULL,
					    last_error = NULL, completed_at = clock_timestamp()
					WHERE id = $1::uuid`, jobID); err != nil {
					return err
				}
				out.NewJobID = jobID
				out.State = "done"
				out.AlreadyComplete = true
				return nil
			}
			if err := tx.QueryRow(ctx, `
				UPDATE jobs
				SET id = gen_random_uuid(),
				    state = 'pending',
				    attempt = 0,
				    lease_expires_at = NULL,
				    worker_id = NULL,
				    last_error = NULL,
				    available_at = clock_timestamp(),
				    completed_at = NULL
				WHERE id = $1::uuid
				RETURNING id::text`, jobID).Scan(&out.NewJobID); err != nil {
				return fmt.Errorf("postgres: requeue check job: %w", err)
			}
			out.State = "pending"
			return nil
		default:
			return ErrRecoveryInvalid
		}
	})
	return out, err
}
