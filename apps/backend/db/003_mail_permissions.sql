-- Run as the database owner after the API has initialized the schema and after
-- setting a dedicated password for this login. The dispatcher role can read the
-- encrypted outbox and settle its own lease, but cannot read users, invitations,
-- submissions, findings, decisions, grades or publication rows.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'leetkob_mail') THEN
        CREATE ROLE leetkob_mail NOLOGIN;
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO leetkob_mail;

GRANT SELECT (id, category, recipient, key_id, nonce, ciphertext, state,
              attempts, max_attempts, next_attempt_at, lease_owner,
              lease_expires_at, fence, last_error_code, accepted_at,
              created_at, updated_at)
    ON public.email_outbox TO leetkob_mail;

GRANT UPDATE (state, attempts, fence, next_attempt_at, lease_owner,
              lease_expires_at, last_error_code, accepted_at, updated_at)
    ON public.email_outbox TO leetkob_mail;

GRANT INSERT ON public.email_delivery_attempts TO leetkob_mail;
GRANT USAGE, SELECT ON SEQUENCE public.email_delivery_attempts_id_seq TO leetkob_mail;

COMMIT;
