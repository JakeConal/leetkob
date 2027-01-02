-- Run as the database owner after the API has initialized the public schema.
-- The operator enables login separately, after setting a dedicated password.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'leetkob_worker') THEN
        CREATE ROLE leetkob_worker NOLOGIN;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO leetkob_worker;

GRANT SELECT ON public.labs, public.submissions, public.counted_selections,
    public.lab_tests, public.lab_constraints, public.jobs, public.findings,
    public.budget_reservations TO leetkob_worker;
GRANT SELECT (id, display_name) ON public.users TO leetkob_worker;
GRANT SELECT (lab_id) ON public.lab_publications TO leetkob_worker;
GRANT SELECT (submission_id, test_revision, constraint_revision)
    ON public.judge_verdicts TO leetkob_worker;

GRANT INSERT ON public.jobs, public.judge_verdicts, public.judge_result_tests,
    public.findings, public.finding_evidence, public.budget_reservations, public.telemetry_spans TO leetkob_worker;
GRANT UPDATE (sampling_seed) ON public.labs TO leetkob_worker;
GRANT UPDATE (state, judge_verdict, infrastructure_error)
    ON public.submissions TO leetkob_worker;
GRANT UPDATE (state, attempt, lease_expires_at, worker_id, last_error, available_at, completed_at)
    ON public.jobs TO leetkob_worker;
GRANT UPDATE (required_review) ON public.findings TO leetkob_worker;
GRANT UPDATE (state, settled_micros) ON public.budget_reservations TO leetkob_worker;

COMMIT;
