"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";

import { ApiProblem, getCurrentUser, login } from "../../lib/live/api";
import { roleDestinations, roleLabel } from "../../lib/live/roles";
import { LiveError } from "./live-status";
import { useLiveSession } from "./live-shell";

export function SignInForm() {
  const session = useLiveSession();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  if (!session.ready || session.closing) {
    return <p className="live-loading">{session.closing ? "Signing out…" : "Loading…"}</p>;
  }

  const signedOut = me.error instanceof ApiProblem && me.error.status === 401;
  const signedInDestination = me.data ? roleDestinations[me.data.user.role] : null;
  return (
    <div className="live-auth">
      {session.banner ? <LiveError error={session.banner} /> : null}
      {me.isPending ? <p className="live-loading">Checking the current session…</p> : null}
      {me.isError && !signedOut ? <LiveError error={me.error} /> : null}
      {me.data && signedInDestination ? (
        <section className="live-panel live-auth-panel" aria-labelledby="signed-in-heading">
          <p className="live-role-badge">{roleLabel(me.data.user.role)} workspace</p>
          <h1 id="signed-in-heading">Signed in</h1>
          <p className="live-muted">
            {me.data.user.displayName} · {signedInDestination.summary}
          </p>
          <div className="live-release-actions">
            <Link className="live-button" href={signedInDestination.href}>
              {signedInDestination.action}
            </Link>
            <button
              className="live-button live-button-secondary"
              type="button"
              onClick={() => void session.logout()}
            >
              Switch account
            </button>
          </div>
        </section>
      ) : null}
      {!me.data && !me.isPending ? (
        <form
          className="live-panel live-auth-panel live-form"
          onSubmit={(event) => void onSubmit(event)}
        >
          <div className="live-heading-group">
            <p className="live-role-badge">Welcome back</p>
            <h1>Sign in</h1>
            <p className="live-muted">Use your verified account to open your workspace.</p>
          </div>
          {formError ? <LiveError error={formError} /> : null}
          <label className="live-field" htmlFor="email">
            Email
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              aria-invalid={formError ? true : undefined}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="live-field" htmlFor="password">
            Password
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              aria-invalid={formError ? true : undefined}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button className="live-button live-button-block" type="submit" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>
      ) : null}
      {!me.data ? (
        <p className="live-auth-note">
          New student? <Link href="/onboarding/register">Create an account</Link>.
        </p>
      ) : null}
      <p className="live-auth-note">
        Every deduction suggested by a rule or a model is confirmed by a teaching assistant before
        marks are published.
      </p>
    </div>
  );
}
