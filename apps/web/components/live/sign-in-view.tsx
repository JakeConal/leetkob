import React, { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

import type { SignInState } from "../../lib/live/sign-in-state";
import { dashboardPath, roleLabel } from "../../lib/live/roles";
import { signInFailure, type SignInFailure } from "../../lib/live/sign-in-feedback";
import { Icon } from "../icon";
import { ActionButton, ActionLink } from "../ui/actions";
import { Feedback } from "../ui/feedback";
import { InputField } from "../ui/fields";
import { PageLoading } from "../ui/recovery";
import styles from "./auth.module.css";

void React;

/** Presentation and transient credentials only. The caller owns authenticated session state. */
export function SignInView({
  state,
  onAuthenticate,
  onRetrySession,
  onSwitchAccount,
  focusEntry,
  onEntryFocused,
}: {
  readonly state: SignInState;
  readonly onAuthenticate: (email: string, password: string) => Promise<void>;
  readonly onRetrySession: () => void;
  readonly onSwitchAccount: () => Promise<void>;
  readonly focusEntry: boolean;
  readonly onEntryFocused: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [failure, setFailure] = useState<SignInFailure | null>(null);
  const [pending, setPending] = useState(false);
  const requestInFlight = useRef(false);
  const switchInFlight = useRef(false);
  const retryFocus = useRef(false);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const dashboardLink = useRef<HTMLAnchorElement>(null);
  const invalidCredentials = failure?.kind === "credentials";
  const account = state.kind === "account" && !pending ? state.user : null;

  useEffect(() => {
    if (failure && !pending && state.kind === "entry") passwordField.current?.focus();
  }, [failure, pending, state.kind]);

  useEffect(() => {
    if (pending) return;
    if (state.kind === "entry" && !state.retryPending) {
      if (focusEntry) {
        emailField.current?.focus();
        onEntryFocused();
      } else if (retryFocus.current) {
        (state.sessionCheckFailed ? retryButton.current : emailField.current)?.focus();
      }
      retryFocus.current = false;
    } else if (state.kind === "account" && retryFocus.current) {
      dashboardLink.current?.focus();
      retryFocus.current = false;
    }
  }, [focusEntry, onEntryFocused, pending, state]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "entry" || state.retryPending || requestInFlight.current) return;
    requestInFlight.current = true;
    setFailure(null);
    setPending(true);
    setPasswordVisible(false);
    try {
      await onAuthenticate(email, password);
    } catch (error) {
      setFailure(signInFailure(error));
    } finally {
      // Keep the email for correction but never retain the attempted password after a response.
      setPassword("");
      setPasswordVisible(false);
      requestInFlight.current = false;
      setPending(false);
    }
  }

  function retrySession() {
    if (requestInFlight.current) return;
    setPassword("");
    setPasswordVisible(false);
    setFailure(null);
    retryFocus.current = true;
    onRetrySession();
  }

  async function switchAccount() {
    if (switchInFlight.current) return;
    switchInFlight.current = true;
    setEmail("");
    setPassword("");
    setPasswordVisible(false);
    setFailure(null);
    try {
      await onSwitchAccount();
    } finally {
      switchInFlight.current = false;
    }
  }

  return (
    <>
      <div className="auth-heading">
        <h1 id="sign-in-heading">{account ? "Signed in" : "Sign in"}</h1>
        {account ? (
          <p>Continue to your workspace or switch accounts.</p>
        ) : state.kind === "entry" ? (
          <p>Use your verified email address.</p>
        ) : null}
      </div>
      {state.kind === "closing" ? (
        <PageLoading>Signing out.</PageLoading>
      ) : state.kind === "checking" || (pending && state.kind !== "entry") ? (
        <PageLoading>{pending ? "Signing in." : "Checking session."}</PageLoading>
      ) : account ? (
        <>
          <div className={styles["sessionIdentity"]}>
            <strong>{account.displayName}</strong>
            <span>{roleLabel(account.role)}</span>
          </div>
          <div className={styles["sessionActions"]}>
            <ActionLink block href={dashboardPath} ref={dashboardLink}>
              Open dashboard <Icon name="arrow" size={18} />
            </ActionLink>
            <ActionButton variant="secondary" block onClick={() => void switchAccount()}>
              Switch account
            </ActionButton>
          </div>
        </>
      ) : state.kind === "entry" ? (
        <>
          {state.logoutFailed ? (
            <Feedback tone="warning" announce="assertive">
              Sign-out could not be confirmed. Sign in again to continue.
            </Feedback>
          ) : null}
          {state.sessionCheckFailed ? (
            <div className={styles["sessionRecovery"]}>
              <Feedback tone="warning" announce="assertive">
                Your session could not be checked. Retry the check or sign in again.
              </Feedback>
              <ActionButton
                variant="secondary"
                block
                pending={state.retryPending}
                disabled={pending}
                ref={retryButton}
                onClick={retrySession}
              >
                {state.retryPending ? "Checking session." : "Retry session check"}
              </ActionButton>
            </div>
          ) : null}
          <form
            className="auth-form"
            aria-labelledby="sign-in-heading"
            method="post"
            aria-busy={pending || state.retryPending}
            onSubmit={(event) => void onSubmit(event)}
          >
            {failure ? (
              <Feedback id="sign-in-error" tone="error" announce="assertive">
                {failure.message}
              </Feedback>
            ) : null}
            <InputField
              label="Email"
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              ref={emailField}
              value={email}
              disabled={pending || state.retryPending}
              aria-invalid={invalidCredentials || undefined}
              aria-describedby={invalidCredentials ? "sign-in-error" : undefined}
              onChange={(event) => {
                setEmail(event.target.value);
                if (invalidCredentials) setFailure(null);
              }}
            />
            <div className="live-field">
              <label htmlFor="password">Password</label>
              <div className={styles["passwordControl"]}>
                <input
                  className="lk-control"
                  id="password"
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  disabled={pending || state.retryPending}
                  value={password}
                  ref={passwordField}
                  aria-invalid={invalidCredentials || undefined}
                  aria-describedby={invalidCredentials ? "sign-in-error" : undefined}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (invalidCredentials) setFailure(null);
                  }}
                />
                <ActionButton
                  className={styles["passwordToggle"]}
                  variant="secondary"
                  disabled={pending || state.retryPending}
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  aria-controls="password"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                >
                  {passwordVisible ? "Hide" : "Show"}
                </ActionButton>
              </div>
            </div>
            <ActionButton block type="submit" disabled={state.retryPending} pending={pending}>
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
          <p className="auth-switch">
            New student?{" "}
            <Link href="/onboarding/register" prefetch transitionTypes={["create-account"]}>
              Create an account
            </Link>
          </p>
        </>
      ) : null}
    </>
  );
}
