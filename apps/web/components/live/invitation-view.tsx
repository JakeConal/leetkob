import React, { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { canJoin, type InvitationAttempt } from "../../lib/live/invitation-acceptance";
import { roleDestinations, roleLabel, type Role } from "../../lib/live/roles";
import { signInFailure, type SignInFailure } from "../../lib/live/sign-in-feedback";
import { Icon } from "../icon";
import { ActionButton, ActionLink } from "../ui/actions";
import { Feedback } from "../ui/feedback";
import { InputField } from "../ui/fields";
import { RecoveryPanel } from "../ui/recovery";
import Link from "next/link";

void React;

/** Only transient credentials enter this view; the invitation token stays in the route adapter. */
export function InvitationSignInView({
  onAuthenticate,
}: {
  readonly onAuthenticate: (email: string, password: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<SignInFailure | null>(null);
  const inFlight = useRef(false);
  const passwordField = useRef<HTMLInputElement>(null);
  const invalid = failure?.kind === "credentials";

  useEffect(() => {
    if (failure && !pending) passwordField.current?.focus();
  }, [failure, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setVisible(false);
    setFailure(null);
    try {
      await onAuthenticate(email, password);
    } catch (error) {
      setFailure(signInFailure(error));
    } finally {
      setPassword("");
      setVisible(false);
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <section className="invitation-panel" aria-labelledby="invite-sign-in-heading">
      <div className="auth-heading">
        <h1 id="invite-sign-in-heading">Sign in to accept</h1>
        <p>
          Use the email address that received the invitation. You will confirm joining after signing
          in.
        </p>
      </div>
      <form
        className="auth-form"
        method="post"
        aria-labelledby="invite-sign-in-heading"
        aria-busy={pending}
        onSubmit={(event) => void submit(event)}
      >
        {failure ? (
          <Feedback id="invite-sign-in-error" tone="error" announce="assertive">
            {failure.message}
          </Feedback>
        ) : null}
        <InputField
          id="invite-email"
          label="Email"
          name="email"
          type="email"
          autoComplete="username"
          required
          disabled={pending}
          value={email}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "invite-sign-in-error" : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            if (invalid) setFailure(null);
          }}
        />
        <div className="live-field lk-field">
          <label htmlFor="invite-password">Password</label>
          <div className="invitation-password">
            <input
              className="lk-control"
              id="invite-password"
              name="password"
              ref={passwordField}
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              required
              disabled={pending}
              value={password}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? "invite-sign-in-error" : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                if (invalid) setFailure(null);
              }}
            />
            <ActionButton
              variant="secondary"
              disabled={pending}
              aria-label={visible ? "Hide password" : "Show password"}
              aria-controls="invite-password"
              onClick={() => setVisible((show) => !show)}
            >
              {visible ? "Hide" : "Show"}
            </ActionButton>
          </div>
        </div>
        <ActionButton block type="submit" pending={pending}>
          {pending ? (
            "Signing in."
          ) : (
            <>
              Sign in <Icon name="arrow" size={18} />
            </>
          )}
        </ActionButton>
      </form>
      <span className="sr-only" role="status">
        {pending ? "Signing in." : ""}
      </span>
      <p className="enrollment-recovery live-muted">
        New here? <Link href="/onboarding/register">Create an account</Link>, verify your email,
        then reopen the invitation.
      </p>
    </section>
  );
}

export function InvitationRoleRecovery({ role }: { readonly role: Exclude<Role, "student"> }) {
  return (
    <RecoveryPanel
      title="Accept invitation"
      headingId="invite-role-heading"
      context={`Signed in as ${roleLabel(role)}`}
      detail="Only students can accept class invitations. Switch to the invited student account, then reopen the original invitation."
      actions={
        <>
          <ActionLink href="/live">Switch account</ActionLink>
          <ActionLink variant="secondary" href={roleDestinations[role].href}>
            {roleDestinations[role].action}
          </ActionLink>
        </>
      }
    />
  );
}

/** Display only the current student's safe identity and a confirmed receipt, if available. */
export function InvitationJoinView({
  displayName,
  attempt,
  onJoin,
  focusHeading = false,
}: {
  readonly displayName: string;
  readonly attempt: InvitationAttempt;
  readonly onJoin: () => void;
  readonly focusHeading?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const recovery = useRef<HTMLAnchorElement>(null);
  const failure = attempt.kind === "failed" ? attempt.failure : null;
  const pending = attempt.kind === "pending";
  const retry = canJoin(attempt);

  useEffect(() => {
    if (attempt.kind === "confirmed" || (focusHeading && attempt.kind === "idle"))
      heading.current?.focus();
    if (attempt.kind === "failed") {
      if (retry) action.current?.focus();
      else recovery.current?.focus();
    }
  }, [attempt.kind, failure, focusHeading, retry]);

  if (attempt.kind === "confirmed") {
    return (
      <section className="invitation-panel" aria-labelledby="invite-accepted-heading">
        <div className="auth-heading">
          <h1 id="invite-accepted-heading" tabIndex={-1} ref={heading}>
            Invitation accepted
          </h1>
        </div>
        <Feedback tone="success" announce="polite">
          {attempt.receipt.alreadyEnrolled
            ? `You are already enrolled in ${attempt.receipt.className}.`
            : `You joined ${attempt.receipt.className}.`}
        </Feedback>
        <ActionLink block href="/live/classes">
          Go to classes <Icon name="arrow" size={18} />
        </ActionLink>
      </section>
    );
  }

  return (
    <section className="invitation-panel" aria-labelledby="invite-accept-heading">
      <div className="auth-heading">
        <h1 id="invite-accept-heading" tabIndex={-1} ref={heading}>
          Accept invitation
        </h1>
        <p>Join with the student account whose verified email received the invitation.</p>
      </div>
      <div className="invitation-identity">
        <p className="live-muted">Signed in as</p>
        <p>
          <strong>{displayName}</strong>
        </p>
        <p className="live-muted">Student</p>
      </div>
      {failure ? (
        <Feedback tone={failure.kind === "ambiguous" ? "warning" : "error"} announce="assertive">
          {failure.message}
        </Feedback>
      ) : null}
      <div className="invitation-actions">
        {retry || pending ? (
          <ActionButton ref={action} block pending={pending} onClick={onJoin}>
            {pending ? "Joining." : failure?.kind === "ambiguous" ? "Retry join" : "Join class"}
            {!pending ? <Icon name="arrow" size={18} /> : null}
          </ActionButton>
        ) : null}
        {!pending ? (
          <ActionLink ref={recovery} block variant="secondary" href="/live">
            Switch account
          </ActionLink>
        ) : null}
        {!pending ? (
          <p className="live-muted">
            Not the invited account? Switch accounts, then reopen the original invitation.
          </p>
        ) : null}
      </div>
      <span className="sr-only" role="status">
        {pending ? "Joining." : ""}
      </span>
    </section>
  );
}
