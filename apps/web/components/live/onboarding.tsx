"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import {
  acceptInvitation,
  ApiProblem,
  assignTA,
  completeVerification,
  createInvitation,
  getCurrentUser,
  listAdminClasses,
  listAdminTAs,
  listInvitations,
  login,
  registerAccount,
  removeTA,
  revokeInvitation,
} from "../../lib/live/api";
import type { Invitation } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";
import { LiveError } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";

void React;

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

function tokenFromFragment(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash;
  if (!hash.startsWith("#token=")) return "";
  return decodeURIComponent(hash.slice("#token=".length));
}

function stripFragment(): void {
  if (typeof window === "undefined") return;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

export function RegisterForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const sentHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sent) sentHeading.current?.focus();
  }, [sent]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await registerAccount(email);
      setSent(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="auth-heading">
        <h1 id="register-heading" ref={sentHeading} tabIndex={sent ? -1 : undefined}>
          {sent ? "Check your inbox" : "Create account"}
        </h1>
        <p className="live-muted">
          {sent
            ? "If this address can be used, a single-use verification link has been sent. It expires in 24 hours."
            : "Student registration is verified by email. TA access is assigned by an administrator."}
        </p>
      </div>
      {sent ? (
        <button
          className="live-button live-button-block live-button-secondary"
          type="button"
          onClick={() => setSent(false)}
        >
          Use another email
        </button>
      ) : (
        <form
          className="auth-form"
          aria-labelledby="register-heading"
          method="post"
          onSubmit={(event) => void submit(event)}
        >
          {error ? <LiveError error={error} /> : null}
          <label className="live-field" htmlFor="register-email">
            Email
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <button className="live-button live-button-block" type="submit" disabled={pending}>
            {pending ? "Sending…" : "Send verification link"}
          </button>
        </form>
      )}
      <p className="auth-switch">
        Already registered?{" "}
        <Link href="/live" prefetch transitionTypes={["sign-in"]}>
          Sign in
        </Link>
      </p>
    </>
  );
}

export function VerifyForm() {
  const session = useLiveSession();
  const router = useRouter();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const fragmentToken = tokenFromFragment();
    if (fragmentToken !== "") {
      setToken(fragmentToken);
      stripFragment();
    }
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const signedIn = await completeVerification(token, password, displayName);
      session.acceptSession(signedIn);
      router.push("/live/classes");
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  if (token === "") {
    return (
      <section className="live-panel live-auth-panel" aria-labelledby="verify-missing-heading">
        <h1 id="verify-missing-heading">Verification link</h1>
        <p className="live-muted">
          This verification link is incomplete. Open the newest link from your email, or start again
          with your address.
        </p>
        <Link className="live-button" href="/onboarding/register">
          Start registration
        </Link>
      </section>
    );
  }
  return (
    <form className="live-panel live-auth-panel live-form" onSubmit={(event) => void submit(event)}>
      <div className="live-heading-group">
        <h1>Finish your account</h1>
        <p className="live-muted">Choose a password of 12–128 characters.</p>
      </div>
      {error ? <LiveError error={error} /> : null}
      <label className="live-field" htmlFor="verify-name">
        Display name
        <input
          id="verify-name"
          autoComplete="name"
          required
          maxLength={100}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </label>
      <label className="live-field" htmlFor="verify-password">
        Password
        <input
          id="verify-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button className="live-button live-button-block" type="submit" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}

export function InvitationAccept() {
  const session = useLiveSession();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const key = useRef<string | null>(null);
  useEffect(() => {
    const fragmentToken = tokenFromFragment();
    if (fragmentToken !== "") {
      setToken(fragmentToken);
      stripFragment();
    }
  }, []);
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      session.acceptSession(await login(email, password));
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  async function accept() {
    if (session.csrfToken === null) return;
    setPending(true);
    setError(null);
    try {
      key.current ??= crypto.randomUUID();
      const result = await acceptInvitation(token, session.csrfToken, key.current);
      setMessage(
        result.alreadyEnrolled
          ? `You are already enrolled in ${result.className}.`
          : `You joined ${result.className}.`,
      );
    } catch (failure) {
      if (failure instanceof ApiProblem && failure.status >= 500) {
        // Ambiguous: retry the same key.
      } else {
        key.current = null;
      }
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  if (token === "") {
    return (
      <section className="live-panel live-auth-panel" aria-labelledby="invite-missing-heading">
        <h1 id="invite-missing-heading">Invitation link</h1>
        <p className="live-muted">
          This invitation link is incomplete. Open the full link from your email, or sign in to see
          your classes.
        </p>
        <Link className="live-button" href="/live">
          Sign in
        </Link>
      </section>
    );
  }
  if (message !== null) {
    return (
      <section className="live-panel live-auth-panel" role="status">
        <h1>Invitation accepted</h1>
        <p>{message}</p>
        <Link className="live-button" href="/live/classes">
          Go to classes
        </Link>
      </section>
    );
  }
  if (session.ready && session.csrfToken === null) {
    return (
      <form
        className="live-panel live-auth-panel live-form"
        onSubmit={(event) => void signIn(event)}
      >
        <div className="live-heading-group">
          <h1>Sign in to accept</h1>
          <p className="live-muted">
            Use the email address this invitation was sent to. New here?{" "}
            <Link href="/onboarding/register">Create an account</Link>, verify it, then reopen this
            link.
          </p>
        </div>
        {error ? <LiveError error={error} /> : null}
        <label className="live-field" htmlFor="invite-email">
          Email
          <input
            id="invite-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="live-field" htmlFor="invite-password">
          Password
          <input
            id="invite-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button className="live-button live-button-block" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    );
  }
  if (me.isPending) return <p className="live-loading">Loading your account…</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (me.data.user.role !== "student") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Accept invitation"
        detail="Class invitations are accepted by student accounts. Teaching assistant access is assigned by an administrator."
      />
    );
  }
  return (
    <section className="live-panel live-auth-panel">
      <h1>Accept invitation</h1>
      <p className="live-muted">
        Signed in as {me.data.user.displayName}. The invitation is bound to this account&apos;s
        verified email.
      </p>
      {error ? <LiveError error={error} /> : null}
      <button className="live-button" onClick={() => void accept()} disabled={pending}>
        {pending ? "Joining…" : "Join class"}
      </button>
    </section>
  );
}

function Delivery({ invitation }: Readonly<{ invitation: Invitation }>) {
  return (
    <span
      className={`live-status ${invitation.delivery.state === "failed" ? "live-status--bad" : "live-status--info"}`}
    >
      {invitation.delivery.state}
    </span>
  );
}

export function ClassInvitations({ classId }: Readonly<{ classId: string }>) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const invitations = useQuery({
    queryKey: ["live", "invitations", classId, session.cacheScope],
    queryFn: () => listInvitations(classId),
    enabled: me.data?.user.role === "ta" || me.data?.user.role === "admin",
    ...queryOptions,
  });

  async function issue(event: FormEvent) {
    event.preventDefault();
    if (session.csrfToken === null) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const invitation = await createInvitation(
        classId,
        email,
        session.csrfToken,
        crypto.randomUUID(),
      );
      setNotice(`Invitation for ${invitation.email} is ${invitation.status}.`);
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: ["live", "invitations", classId] });
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  async function revoke(invitation: Invitation) {
    if (session.csrfToken === null) return;
    setError(null);
    try {
      await revokeInvitation(classId, invitation.id, session.csrfToken, crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: ["live", "invitations", classId] });
    } catch (failure) {
      setError(failure);
    }
  }

  if (me.isPending) return <p className="live-loading">Loading…</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (me.data.user.role !== "ta" && me.data.user.role !== "admin") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Student invitations"
        detail="Only the teaching assistant assigned to a class can issue or revoke its student invitations."
      />
    );
  }
  const readOnly = me.data.user.role === "admin";
  return (
    <section className="live-page" aria-labelledby="invitations-heading">
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="live-role-badge">
            {readOnly ? "Administrator view" : "Teaching assistant view"}
          </p>
          <h1 id="invitations-heading">Student invitations</h1>
          <p className="live-muted">
            Single-use links bound to one email address. They expire in seven days.
          </p>
        </div>
      </header>
      {readOnly ? (
        <p className="live-hint">
          Read-only administrator view. Issuing and revoking stay with the assigned TA.
        </p>
      ) : (
        <form className="live-panel live-form" onSubmit={(event) => void issue(event)}>
          {error ? <LiveError error={error} /> : null}
          {notice ? (
            <p className="live-status live-status--ok" role="status">
              {notice}
            </p>
          ) : null}
          <label className="live-field" htmlFor="invite-student-email">
            Student email
            <input
              id="invite-student-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <button className="live-button" type="submit" disabled={pending}>
            {pending ? "Issuing…" : "Issue invitation"}
          </button>
        </form>
      )}
      {invitations.isPending ? <p className="live-loading">Loading invitations…</p> : null}
      {invitations.isError ? <LiveError error={invitations.error} /> : null}
      {invitations.data ? (
        <section aria-labelledby="issued-invitations-heading">
          <h2 className="live-group-title" id="issued-invitations-heading">
            Issued invitations
            <span className="live-muted">
              {invitations.data.items.length}{" "}
              {invitations.data.items.length === 1 ? "invitation" : "invitations"}
            </span>
          </h2>
          {invitations.data.items.length === 0 ? (
            <p className="live-empty">
              {readOnly
                ? "No invitations have been issued for this class."
                : "No invitations yet. Issue one above; the student receives a single-use link bound to their email."}
            </p>
          ) : (
            <div className="live-panel live-table-wrap">
              <table className="live-table live-table--stack live-invitations-table">
                <thead>
                  <tr>
                    <th scope="col">Email</th>
                    <th scope="col">Status</th>
                    <th scope="col">Delivery</th>
                    <th scope="col">Expires</th>
                    {readOnly ? null : (
                      <th scope="col">
                        <span className="live-visually-hidden">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {invitations.data.items.map((invitation) => (
                    <tr key={invitation.id}>
                      <td data-label="Email" title={invitation.email}>
                        {invitation.email}
                      </td>
                      <td data-label="Status">{invitation.status}</td>
                      <td data-label="Delivery">
                        <Delivery invitation={invitation} />
                      </td>
                      <td data-label="Expires">{formatDateTime(invitation.expiresAt)}</td>
                      {readOnly ? null : (
                        <td className="live-cell-action">
                          {invitation.status === "pending" ? (
                            <button
                              className="live-button live-button-secondary live-button-sm"
                              onClick={() => void revoke(invitation)}
                            >
                              Revoke
                            </button>
                          ) : null}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </section>
  );
}

export function AdminClasses() {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const classes = useQuery({
    queryKey: ["live", "admin-classes", session.cacheScope],
    queryFn: () => listAdminClasses(),
    enabled: me.data?.user.role === "admin",
    ...queryOptions,
  });
  const classId = selected !== "" ? selected : (classes.data?.items[0]?.id ?? "");
  const tas = useQuery({
    queryKey: ["live", "admin-tas", classId, session.cacheScope],
    queryFn: () => listAdminTAs(classId),
    enabled: classId !== "",
    ...queryOptions,
  });

  async function assign(event: FormEvent) {
    event.preventDefault();
    if (session.csrfToken === null || classId === "") return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await assignTA(classId, email, session.csrfToken, crypto.randomUUID());
      setNotice(`Assigned ${result.userId} as TA.`);
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-tas", classId] });
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-classes"] });
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  async function remove(userId: string) {
    if (session.csrfToken === null) return;
    setError(null);
    try {
      await removeTA(classId, userId, session.csrfToken, crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-tas", classId] });
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-classes"] });
    } catch (failure) {
      setError(failure);
    }
  }

  const currentClass = classes.data?.items.find((item) => item.id === classId);

  if (me.isPending) return <p className="live-loading">Loading…</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (me.data.user.role !== "admin") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="TA administration"
        detail="Only administrators can assign or remove teaching assistants. Your classes stay under the Classes workspace."
      />
    );
  }
  return (
    <section className="live-page" aria-labelledby="admin-heading">
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="live-role-badge">Administrator workspace</p>
          <h1 id="admin-heading">TA administration</h1>
          <p className="live-muted">
            Assign a verified, unused account to one class. It cannot be a student elsewhere.
          </p>
        </div>
      </header>
      {classes.isPending ? <p className="live-loading">Loading classes…</p> : null}
      {classes.isError ? <LiveError error={classes.error} /> : null}
      {classes.data ? (
        <>
          <form className="live-panel live-form" onSubmit={(event) => void assign(event)}>
            <div className="live-admin-grid">
              <div className="live-field">
                <label htmlFor="admin-class">Class</label>
                <select
                  id="admin-class"
                  value={classId}
                  onChange={(event) => setSelected(event.target.value)}
                >
                  {classes.data.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="live-field">
                <label htmlFor="admin-ta-email">Verified account email</label>
                <input
                  id="admin-ta-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
            </div>
            {currentClass ? (
              <p className="live-muted">
                {currentClass.activeStudentCount} active students · {currentClass.taCount}{" "}
                {currentClass.taCount === 1 ? "TA" : "TAs"} assigned
              </p>
            ) : null}
            {error ? <LiveError error={error} /> : null}
            {notice ? (
              <p className="live-status live-status--ok" role="status">
                {notice}
              </p>
            ) : null}
            <div className="live-release-actions">
              <button className="live-button" type="submit" disabled={pending}>
                {pending ? "Assigning…" : "Assign TA"}
              </button>
            </div>
          </form>
          {tas.isPending ? <p className="live-loading">Loading TAs…</p> : null}
          {tas.isError ? <LiveError error={tas.error} /> : null}
          {tas.data ? (
            <section aria-labelledby="assigned-tas-heading">
              <h2 className="live-group-title" id="assigned-tas-heading">
                Assigned TAs
                <span className="live-muted">
                  {tas.data.items.length} {tas.data.items.length === 1 ? "account" : "accounts"}
                </span>
              </h2>
              {tas.data.items.length === 0 ? (
                <p className="live-empty">No TAs are assigned to this class yet.</p>
              ) : (
                <div className="live-panel live-table-wrap">
                  <table className="live-table live-table--stack live-admin-tas">
                    <thead>
                      <tr>
                        <th scope="col">TA</th>
                        <th scope="col">Email</th>
                        <th scope="col">Verification</th>
                        <th scope="col">Assigned</th>
                        <th scope="col">
                          <span className="live-visually-hidden">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {tas.data.items.map((entry) => (
                        <tr key={entry.userId}>
                          <td data-label="TA">{entry.displayName}</td>
                          <td data-label="Email" title={entry.email}>
                            {entry.email}
                          </td>
                          <td data-label="Verification">
                            <span
                              className={`live-status ${entry.verification === "verified" ? "live-status--ok" : "live-status--info"}`}
                            >
                              {entry.verification}
                            </span>
                          </td>
                          <td data-label="Assigned">{formatDateTime(entry.assignedAt)}</td>
                          <td className="live-cell-action">
                            <button
                              className="live-button live-button-secondary live-button-sm"
                              onClick={() => void remove(entry.userId)}
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
