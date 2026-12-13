-- Operational trace context is internal to the durable queue. Old jobs have
-- no HTTP parent and terminal timestamps are recorded only on new transitions.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS trace_id uuid;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS trace_parent_span_id uuid;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS available_at timestamptz;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE TABLE IF NOT EXISTS telemetry_spans (
    span_id uuid PRIMARY KEY,
    trace_id uuid NOT NULL,
    parent_span_id uuid,
    submission_id uuid,
    lab_id uuid,
    job_id uuid,
    service text NOT NULL,
    operation text NOT NULL,
    level text NOT NULL CHECK (level IN ('info', 'warn', 'error')),
    status text NOT NULL CHECK (status IN ('ok', 'error', 'timeout', 'cancelled', 'stale', 'rejected')),
    started_at timestamptz NOT NULL,
    ended_at timestamptz NOT NULL,
    duration_ms bigint NOT NULL CHECK (duration_ms >= 0),
    attempt integer CHECK (attempt > 0),
    model_attempt integer CHECK (model_attempt > 0),
    http_status integer,
    method text,
    route text,
    model text,
    input_tokens bigint CHECK (input_tokens >= 0),
    output_tokens bigint CHECK (output_tokens >= 0),
    cost_micros bigint CHECK (cost_micros >= 0),
    reservation_id uuid,
    verdict text
);

CREATE INDEX IF NOT EXISTS telemetry_spans_submission_idx
    ON telemetry_spans (submission_id, started_at) WHERE submission_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS telemetry_spans_time_idx
    ON telemetry_spans (started_at, operation);
CREATE INDEX IF NOT EXISTS telemetry_spans_lab_time_idx
    ON telemetry_spans (lab_id, started_at) WHERE lab_id IS NOT NULL;

INSERT INTO schema_migrations (version) VALUES ('005_telemetry') ON CONFLICT DO NOTHING;
