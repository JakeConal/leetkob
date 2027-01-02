import React, { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { onboardingFailure, type OnboardingFailure } from "../../lib/live/onboarding-feedback";
import { Icon } from "../icon";
import { ActionButton, ActionLink } from "../ui/actions";
import { Feedback } from "../ui/feedback";
import { InputField } from "../ui/fields";
import { RecoveryPanel } from "../ui/recovery";

void React;

/** The caller owns the fragment token, session acceptance and redirect. No token enters markup. */
export function VerificationView({
  onComplete,
}: {
  readonly onComplete: (password: string, displayName: string) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [failure, setFailure] = useState<OnboardingFailure | null>(null);
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const requestInFlight = useRef(false);
  const passwordField = useRef<HTMLInputElement>(null);
  const recoveryLink = useRef<HTMLAnchorElement>(null);
  const disabled = pending || accepted;
  const validation = failure?.kind === "validation";

  useEffect(() => {
    if (pending || !failure) return;
    if (failure.kind === "link-unavailable") recoveryLink.current?.focus();
    else passwordField.current?.focus();
  }, [failure, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current || accepted || failure?.kind === "link-unavailable") return;
    requestInFlight.current = true;
    setPending(true);
    setFailure(null);
    setPasswordVisible(false);
    try {
      await onComplete(password, displayName);
      setAccepted(true);
    } catch (error) {
      setFailure(onboardingFailure("verification", error));
    } finally {
      setPassword("");
      setPasswordVisible(false);
      requestInFlight.current = false;
      setPending(false);
    }
  }

  if (failure?.kind === "link-unavailable") {
    return (
      <RecoveryPanel
        headingId="verify-unavailable-heading"
        title="Verification link"
        detail={failure.message}
        announce
        actions={
          <>
            <ActionLink href="/onboarding/register" ref={recoveryLink}>
              Request a new verification link
            </ActionLink>
            <ActionLink variant="secondary" href="/live">
              Sign in
            </ActionLink>
          </>
        }
      />
    );
  }

  return (
    <section className="verification-panel" aria-labelledby="verify-heading">
      <div className="auth-heading">
        <h1 id="verify-heading">Finish your account</h1>
        <p>Set the name and password you'll use in the workspace.</p>
      </div>
      <form
        className="auth-form"
        aria-labelledby="verify-heading"
        method="post"
        aria-busy={disabled}
        onSubmit={(event) => void submit(event)}
      >
        {failure ? (
          <Feedback id="verify-error" tone="error" announce="assertive">
            {failure.message}
          </Feedback>
        ) : null}
        <InputField
          label="Display name"
          id="verify-name"
          name="displayName"
          autoComplete="name"
          required
          maxLength={100}
          disabled={disabled}
          value={displayName}
          aria-invalid={validation || undefined}
          aria-describedby={validation ? "verify-error" : undefined}
          onChange={(event) => {
            setDisplayName(event.target.value);
            if (validation) setFailure(null);
          }}
        />
        <div className="live-field lk-field">
          <label htmlFor="verify-password">Password</label>
          <div className="verification-password">
            <input
              className="lk-control"
              id="verify-password"
              name="password"
              ref={passwordField}
              type={passwordVisible ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={disabled}
              value={password}
              aria-invalid={validation || undefined}
              aria-describedby={
                validation
                  ? "verify-password-description verify-error"
                  : "verify-password-description"
              }
              onChange={(event) => {
                setPassword(event.target.value);
                if (validation) setFailure(null);
              }}
            />
            <ActionButton
              variant="secondary"
              disabled={disabled}
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              aria-controls="verify-password"
              onClick={() => setPasswordVisible((visible) => !visible)}
            >
              {passwordVisible ? "Hide" : "Show"}
            </ActionButton>
          </div>
          <p id="verify-password-description" className="lk-field-description">
            Use 12-128 characters.
          </p>
        </div>
        <ActionButton block type="submit" pending={disabled}>
          {accepted ? (
            "Opening classes."
          ) : pending ? (
            "Creating account."
          ) : (
            <>
              Create account <Icon name="arrow" size={18} />
            </>
          )}
        </ActionButton>
      </form>
      {failure?.kind === "unavailable" ? (
        <ActionLink block variant="secondary" href="/live">
          Sign in instead
        </ActionLink>
      ) : null}
      <span className="sr-only" role="status">
        {accepted ? "Opening classes." : pending ? "Creating account." : ""}
      </span>
    </section>
  );
}
