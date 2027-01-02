package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"
)

// OpenWorker accepts only the dedicated worker login with separate schema
// provisioning. The worker never needs the API's schema-owner credentials.
func OpenWorker(ctx context.Context, databaseURL string) (*Store, error) {
	store, err := New(ctx, databaseURL)
	if err != nil {
		return nil, err
	}
	if err := store.verifyWorkerAccess(ctx); err != nil {
		store.Close()
		return nil, err
	}
	store.requireCheckLease = true
	return store, nil
}

func (s *Store) verifyWorkerAccess(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var allowed bool
	err := s.pool.QueryRow(ctx, `
		SELECT session_user = 'leetkob_worker' AND current_user = session_user
		    AND NOT EXISTS (
		        SELECT 1 FROM pg_catalog.pg_roles r
		        WHERE r.rolname = session_user
		          AND (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
		               OR EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid))
		    )
		    AND NOT pg_catalog.has_database_privilege(current_database(), 'CREATE')
		    AND NOT pg_catalog.has_schema_privilege('public', 'CREATE')
		    AND NOT EXISTS (
		        SELECT 1 FROM pg_catalog.pg_class c
		        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		        WHERE n.nspname = 'public'
		          AND c.relname IN ('decisions', 'replays', 'lab_publications', 'publication_roster',
		                            'published_grades', 'published_deductions', 'publication_audit',
		                            'deduction_appeals', 'appeal_resolutions', 'grade_adjustments',
		                            'publication_events', 'published_deduction_evidence',
		                            'operations_slo_latest', 'operations_slo_alerts')
		          AND (pg_catalog.has_table_privilege(c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER')
		               OR pg_catalog.has_any_column_privilege(c.oid, 'INSERT, UPDATE'))
		    )
		    AND pg_catalog.has_column_privilege('public.lab_publications', 'lab_id', 'SELECT')`).Scan(&allowed)
	if err != nil {
		return fmt.Errorf("postgres: verify worker privileges: %w", err)
	}
	if !allowed {
		return errors.New("postgres: worker requires the restricted leetkob_worker database login")
	}
	return nil
}
