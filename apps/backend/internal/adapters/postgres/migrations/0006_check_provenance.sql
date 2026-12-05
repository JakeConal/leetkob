-- Constraint-check provenance, version 6.
-- Additive only: one new table and one nullable column. No destructive ALTER
-- or DROP is permitted here.
--
-- One row per semantic model dispatch records the restricted provider call
-- evidence (request id, model, tokens, elapsed time and settled cost) that
-- belongs with the findings the call produced. The row is never exposed to
-- students and never carries a prompt, raw provider output or credential.
-- Hard-rule findings have no call row: a pair decided by the analyzer
-- dispatches no model call.

CREATE TABLE IF NOT EXISTS check_calls (
    id uuid PRIMARY KEY,
    lab_id uuid NOT NULL REFERENCES labs (id),
    submission_id uuid NOT NULL REFERENCES submissions (id),
    constraint_revision integer NOT NULL CHECK (constraint_revision >= 1),
    reservation_id uuid,
    provider_request_id text NOT NULL DEFAULT '',
    model text NOT NULL DEFAULT '',
    input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
    elapsed_ms integer NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
    cost_cents integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS check_calls_lab_submission_idx
ON check_calls (lab_id, submission_id);

-- A model finding points at the one dispatch that decided its pair. The
-- column is nullable because hard-rule findings are decided by the analyzer
-- and by older rows written before call provenance existed.
ALTER TABLE findings
ADD COLUMN IF NOT EXISTS check_call_id uuid REFERENCES check_calls (id);

CREATE INDEX IF NOT EXISTS findings_check_call_idx
ON findings (check_call_id)
WHERE
    check_call_id IS NOT NULL;
