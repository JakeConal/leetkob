-- Additive PA5 grade corrections. The original publication rows and deduction
-- amounts remain intact. A resolution identifies the first version in which an
-- accepted deduction no longer contributes.
CREATE TABLE IF NOT EXISTS deduction_appeals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    deduction_id uuid NOT NULL UNIQUE REFERENCES published_deductions (id),
    explanation text NOT NULL CHECK (char_length(explanation) BETWEEN 1 AND 2000),
    created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS appeal_resolutions (
    appeal_id uuid PRIMARY KEY REFERENCES deduction_appeals (id),
    outcome text NOT NULL CHECK (outcome IN ('accepted', 'rejected')),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
    resolved_by uuid NOT NULL REFERENCES users (id),
    resolved_at timestamptz NOT NULL,
    grade_version integer NOT NULL CHECK (grade_version > 0)
);

CREATE TABLE IF NOT EXISTS grade_adjustments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_id uuid NOT NULL,
    user_id uuid NOT NULL,
    grade_version integer NOT NULL CHECK (grade_version > 1),
    amount_hundredths integer NOT NULL CHECK (amount_hundredths BETWEEN -1000 AND 1000),
    previous_grade_hundredths integer NOT NULL CHECK (previous_grade_hundredths BETWEEN 0 AND 1000),
    target_grade_hundredths integer NOT NULL CHECK (target_grade_hundredths BETWEEN 0 AND 1000),
    reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
    adjusted_by uuid NOT NULL REFERENCES users (id),
    adjusted_at timestamptz NOT NULL,
    UNIQUE (lab_id, user_id, grade_version),
    FOREIGN KEY (lab_id, user_id) REFERENCES publication_roster (lab_id, user_id)
);

ALTER TABLE published_grades
    ADD COLUMN IF NOT EXISTS grade_adjustment_id uuid REFERENCES grade_adjustments (id),
    ADD COLUMN IF NOT EXISTS cause text NOT NULL DEFAULT 'publication'
        CHECK (cause IN ('publication', 'manual-adjustment', 'appeal-accepted')),
    ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES users (id),
    ADD COLUMN IF NOT EXISTS change_reason text;

ALTER TABLE publication_audit
    ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES users (id),
    ADD COLUMN IF NOT EXISTS appeal_id uuid REFERENCES deduction_appeals (id),
    ADD COLUMN IF NOT EXISTS grade_version integer;

CREATE TABLE IF NOT EXISTS publication_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type text NOT NULL CHECK (event_type IN ('appeal.updated', 'grade.updated')),
    lab_id uuid NOT NULL,
    student_id uuid NOT NULL,
    appeal_id uuid REFERENCES deduction_appeals (id),
    grade_version integer,
    occurred_at timestamptz NOT NULL,
    FOREIGN KEY (lab_id, student_id) REFERENCES publication_roster (lab_id, user_id)
);

CREATE TABLE IF NOT EXISTS published_deduction_evidence (
    deduction_id uuid PRIMARY KEY REFERENCES published_deductions (id),
    decision_id uuid NOT NULL REFERENCES decisions (id),
    line integer NOT NULL CHECK (line > 0)
);

-- Backfill legacy evidence only if the frozen submission, finding generation
-- and revisions, original amount and latest decision at publication agree.
-- Legacy rows lacking this provenance retain their original amount and reason.
INSERT INTO published_deduction_evidence (deduction_id, decision_id, line)
SELECT p.id, d.id, d.evidence_line
FROM published_deductions p
JOIN lab_publications lp ON lp.lab_id = p.lab_id
JOIN publication_roster roster ON roster.lab_id = p.lab_id AND roster.user_id = p.user_id
JOIN submissions s ON s.id = roster.submission_id AND s.author_user_id = roster.user_id AND s.lab_id = p.lab_id
JOIN findings f ON f.submission_id = s.id AND f.lab_id = p.lab_id
    AND f.constraint_id = p.constraint_id AND f.generation = lp.grading_generation
    AND f.test_revision = s.test_revision AND f.constraint_revision = s.constraint_revision
    AND f.source_sha256 = s.source_sha256 AND f.deduction_hundredths = p.amount_hundredths
JOIN LATERAL (
    SELECT id, verdict, reason, evidence_line
    FROM decisions
    WHERE finding_id = f.id AND created_at <= lp.published_at
    ORDER BY revision DESC
    LIMIT 1
) d ON d.verdict = 'violation' AND d.reason = p.reason AND d.evidence_line > 0
ON CONFLICT (deduction_id) DO NOTHING;

INSERT INTO schema_migrations (version) VALUES ('004_appeals') ON CONFLICT DO NOTHING;
