package postgres

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/JakeConal/leetkob/backend/db"
	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestWorkerCannotWriteDecisionsOrPublication(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	t.Cleanup(cancel)
	store, databaseURL := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	if unrestricted, err := OpenWorker(ctx, databaseURL); err == nil {
		unrestricted.Close()
		t.Fatal("worker started using the database owner's connection")
	} else if !strings.Contains(err.Error(), "restricted leetkob_worker") {
		t.Fatalf("worker startup with owner connection: %v", err)
	}
	worker := openRestrictedWorkerForTest(t, ctx, store, databaseURL)
	fx := preparePublishableLab(t, ctx, store)
	repo := &PublicationRepo{Store: store}
	if _, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: labDeadline(t, ctx, store, fx.labID).Add(time.Hour),
		IdempotencyKey: "worker-permissions-0001", Fingerprint: "worker-permissions",
	}); err != nil {
		t.Fatal(err)
	}

	for table, column := range map[string]string{
		"decisions": "verdict", "replays": "status_code", "lab_publications": "published_at",
		"publication_roster": "eligible", "published_grades": "grade_hundredths",
		"published_deductions": "amount_hundredths", "publication_audit": "action",
		"deduction_appeals": "explanation", "appeal_resolutions": "outcome",
		"grade_adjustments": "reason", "publication_events": "event_type",
		"published_deduction_evidence": "line",
		"operations_slo_latest":        "good", "operations_slo_alerts": "good",
	} {
		t.Run(table, func(t *testing.T) {
			table = "public." + table
			for _, statement := range []string{
				"INSERT INTO " + table + " DEFAULT VALUES",
				"UPDATE " + table + " SET " + column + " = DEFAULT",
				"DELETE FROM " + table,
			} {
				_, err := worker.pool.Exec(ctx, statement)
				var pgErr *pgconn.PgError
				if !errors.As(err, &pgErr) || pgErr.Code != "42501" {
					t.Errorf("%s: err = %v, want insufficient_privilege (42501)", statement, err)
				}
			}
		})
	}
	if err := (&FindingRepo{Store: worker}).FinalizeSample(ctx, fx.labID); !errors.Is(err, checking.ErrPublished) {
		t.Fatalf("restricted worker after publication: %v, want ErrPublished", err)
	}
	grade, err := repo.Grade(ctx, fx.labID, fx.student)
	if err != nil || grade.GradeHundredths != 700 || len(grade.Deductions) != 1 {
		t.Fatalf("published grade after denied writes = %+v, err = %v", grade, err)
	}

	// A mistaken column-level grant must also prevent the worker starting.
	if _, err := store.pool.Exec(ctx, "GRANT UPDATE (grade_hundredths) ON public.published_grades TO leetkob_worker"); err != nil {
		t.Fatal(err)
	}
	if err := worker.verifyWorkerAccess(ctx); err == nil || !strings.Contains(err.Error(), "restricted leetkob_worker") {
		t.Fatalf("worker verification with an accidental grade write grant: %v", err)
	}
}

func openRestrictedWorkerForTest(t *testing.T, ctx context.Context, owner *Store, databaseURL string) *Store {
	t.Helper()
	conn, err := owner.pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	for range 2 {
		if err := execSimple(ctx, conn.Conn().PgConn(), db.WorkerPermissionsSQL); err != nil {
			t.Fatalf("apply worker grants: %v", err)
		}
	}

	// Use the real restricted session identity without changing any role
	// password or enabling login on the test server.
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	cfg.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		_, err := conn.Exec(ctx, "SET SESSION AUTHORIZATION leetkob_worker")
		return err
	}
	worker, err := newStoreWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(worker.Close)
	if err := worker.verifyWorkerAccess(ctx); err != nil {
		t.Fatal(err)
	}
	worker.requireCheckLease = true
	return worker
}
