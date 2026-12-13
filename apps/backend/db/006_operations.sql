-- Durable alert transitions and last completed observation. The evaluator in
-- Go owns the thresholds and state transitions.
CREATE TABLE IF NOT EXISTS operations_slo_latest (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    evaluated_at timestamptz NOT NULL,
    total bigint NOT NULL CHECK (total >= 0),
    good bigint NOT NULL CHECK (good >= 0 AND good <= total)
);

CREATE TABLE IF NOT EXISTS operations_slo_alerts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fired_at timestamptz NOT NULL,
    resolved_at timestamptz CHECK (resolved_at >= fired_at),
    window_start timestamptz NOT NULL,
    window_end timestamptz NOT NULL CHECK (window_end > window_start),
    total bigint NOT NULL CHECK (total > 0),
    good bigint NOT NULL CHECK (good >= 0 AND good <= total)
);

CREATE UNIQUE INDEX IF NOT EXISTS operations_slo_one_open_alert_idx
    ON operations_slo_alerts ((true)) WHERE resolved_at IS NULL;

CREATE INDEX IF NOT EXISTS submissions_receipt_idx ON submissions (received_at);
CREATE INDEX IF NOT EXISTS findings_created_idx ON findings (created_at);
CREATE INDEX IF NOT EXISTS jobs_lab_kind_idx ON jobs (lab_id, kind);

INSERT INTO schema_migrations (version) VALUES ('006_operations') ON CONFLICT DO NOTHING;
