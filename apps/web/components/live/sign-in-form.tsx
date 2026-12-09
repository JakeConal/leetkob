"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";

import { ApiProblem, getCurrentUser, login } from "../../lib/live/api";
import { roleDestinations, roleLabel } from "../../lib/live/roles";
import { Icon } from "../icon";
import styles from "./auth.module.css";
import { LiveError } from "./live-status";
import { useLiveSession } from "./live-shell";

export function SignInForm() {
  const session = useLiveSession();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [formError, setFormError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking || pending) return;
    setFormError(null);
    setPending(true);
    try {
      const signedIn = await login(email, password);
      session.acceptSession(signedIn);
      router.push(roleDestinations[signedIn.user.role].href);
    } catch (error) {
      setFormError(error);
    } finally {
      setPending(false);
    }
  }

  const signedOut = me.error instanceof ApiProblem && me.error.status === 401;
  const checking = !session.ready || session.closing || me.isPending;
  const user = checking ? undefined : me.data?.user;
  const invalidCredentials = formError instanceof ApiProblem && formError.status === 401;

  return (
    <>
      <div className="auth-heading">
        <h1 id="sign-in-heading">{user ? "Signed in" : "Sign in"}</h1>
        {!user && !session.closing ? (
          <p className="live-muted">Use your verified email address.</p>
        ) : null}
      </div>
      {session.closing ? (
        <p className={styles["sessionNotice"]} role="status">
          Signing out…
        </p>
      ) : (
        <>
          {session.banner ? <LiveError error={session.banner} /> : null}
          {me.isError && !signedOut ? (
            <div className={styles["sessionRecovery"]}>
              <LiveError error={me.error} />
              <button
                className="live-button live-button-block live-button-secondary"
                type="button"
                disabled={me.isFetching || pending}
                onClick={() => void me.refetch()}
              >
                {me.isFetching ? "Checking session…" : "Retry session check"}
              </button>
            </div>
          ) : null}
          {user ? (
            <>
              <div className={styles["sessionIdentity"]}>
                <span>{roleLabel(user.role)}</span>
                <strong>{user.displayName}</strong>
              </div>
              <div className={styles["sessionActions"]}>
                <Link
                  className="live-button live-button-block"
                  href={roleDestinations[user.role].href}
                >
                  {roleDestinations[user.role].action} <Icon name="arrow" size={18} />
                </Link>
                <button
                  className="live-button live-button-block live-button-secondary"
                  type="button"
                  onClick={() => void session.logout()}
                >
                  Switch account
                </button>
              </div>
            </>
          ) : (
            <>
              <form
                className="auth-form"
                aria-labelledby="sign-in-heading"
                method="post"
                onSubmit={(event) => void onSubmit(event)}
              >
                {formError ? (
                  <div id="sign-in-error">
                    {invalidCredentials ? (
                      <p className="live-alert" role="alert">
                        The email or password is incorrect. Check both and try again.
                      </p>
                    ) : (
                      <LiveError error={formError} />
                    )}
                  </div>
                ) : null}
                <label className="live-field" htmlFor="email">
                  Email
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    aria-invalid={invalidCredentials || undefined}
                    aria-describedby={invalidCredentials ? "sign-in-error" : undefined}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <div className="live-field">
                  <label htmlFor="password">Password</label>
                  <div className={styles["passwordControl"]}>
                    <input
                      id="password"
                      name="password"
                      type={passwordVisible ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      aria-invalid={invalidCredentials || undefined}
                      aria-describedby={invalidCredentials ? "sign-in-error" : undefined}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                      className={styles["passwordToggle"]}
                      type="button"
                      aria-label={passwordVisible ? "Hide password" : "Show password"}
                      aria-controls="password"
                      onClick={() => setPasswordVisible((visible) => !visible)}
                    >
                      {passwordVisible ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
                <button
                  className="live-button live-button-block"
                  type="submit"
                  disabled={checking || pending}
                >
                  {pending ? (
                    "Signing in…"
                  ) : checking ? (
                    "Checking session…"
                  ) : (
                    <>
                      Sign in <Icon name="arrow" size={18} />
                    </>
                  )}
                </button>
              </form>
              <span className="sr-only" role="status">
                {pending ? "Signing in…" : checking ? "Checking session…" : ""}
              </span>
              <p className="auth-switch">
                New student?{" "}
                <Link href="/onboarding/register" prefetch transitionTypes={["create-account"]}>
                  Create an account
                </Link>
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}
