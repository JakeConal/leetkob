"use client";

import { PageLoading, RecoveryPanel } from "../ui/recovery";

import { Feedback } from "../ui/feedback";
import { LoadMore } from "../ui/pagination";
import { DataRegion, DataTable } from "../ui/data-region";
import { StatusCue, EmptyState, LoadingState } from "../ui/surfaces";
import type { StatusTone } from "../ui/surfaces";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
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
  resendVerification,
  revokeInvitation,
} from "../../lib/live/api";
import { ActionButton, ActionLink } from "../ui/actions";
import { InputField } from "../ui/fields";
import type { Invitation } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";
import { useReplaceNotFound } from "./live-feedback";
import { isReadAccessError, LiveError, LiveNotFound, LiveReadError } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";

void React;

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

/** Missing links contain no token or account-specific information. */
export function OnboardingLinkRecovery({ kind }: { readonly kind: "verification" | "invitation" }) {
  const verification = kind === "verification";
  return (
    <RecoveryPanel
      headingId={verification ? "verify-missing-heading" : "invite-missing-heading"}
      title={verification ? "Verification link" : "Invitation link"}
      detail={
        verification
          ? "Open the full verification link from your email. If you need a new one, start registration again."
          : "Open the full invitation from your email to join. If you've already joined, sign in to see your classes."
      }
      actions={
        <ActionLink href={verification ? "/onboarding/register" : "/live"}>
          {verification ? "Start registration" : "Sign in"}
        </ActionLink>
      }
    />
  );
}

function useFragmentToken() {
  const [token, setToken] = useState<string | null>(null);
  const read = useRef(false);
  useEffect(() => {
    if (read.current) return;
    read.current = true;
    const { hash, pathname, search } = window.location;
    if (!hash.startsWith("#token=")) {
      setToken("");
      return;
    }
    window.history.replaceState(null, "", pathname + search);
    try {
      setToken(decodeURIComponent(hash.slice("#token=".length)));
    } catch {
      setToken("");
    }
  }, []);
  return token;
}

export function RegisterForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const sentHeading = useRef<HTMLHeadingElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const restoreEmailFocus = useRef(false);

  useEffect(() => {
    if (sent) sentHeading.current?.focus();
    if (!sent && restoreEmailFocus.current) {
      emailInput.current?.focus();
      restoreEmailFocus.current = false;
    }
  }, [sent]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setResent(false);
    try {
      await registerAccount(email);
      setSent(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  async function resend() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await resendVerification(email);
      setResent(true);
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
            ? "If this address is eligible, look for a verification email. Open the link within 24 hours to finish creating your account."
            : "Student registration is verified by email. TA access is assigned by an administrator."}
        </p>
      </div>
      {sent ? (
        <>
          {error ? <LiveError error={error} /> : null}
          {resent ? (
            <Feedback tone="info" announce="polite">
              If this address is eligible, another verification email has been sent.
            </Feedback>
          ) : null}
          <ActionButton block type="button" disabled={pending} onClick={() => void resend()}>
            {pending ? "Sending…" : "Resend verification email"}
          </ActionButton>
          <ActionButton
            variant="secondary"
            block
            type="button"
            disabled={pending}
            onClick={() => {
              restoreEmailFocus.current = true;
              setSent(false);
              setResent(false);
              setError(null);
            }}
          >
            Use another email
          </ActionButton>
        </>
      ) : (
        <form
          className="auth-form"
          aria-labelledby="register-heading"
          method="post"
          onSubmit={(event) => void submit(event)}
        >
          {error ? <LiveError error={error} /> : null}
          <InputField
            label="Email"
            id="register-email"
            ref={emailInput}
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <ActionButton block type="submit" pending={pending}>
            {pending ? "Sending…" : "Send verification link"}
          </ActionButton>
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
  const token = useFragmentToken();
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token || pending) return;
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

  if (token === null) return <PageLoading>Opening verification link…</PageLoading>;
  if (token === "") {
    return <OnboardingLinkRecovery kind="verification" />;
  }
  return (
    <form
      className="live-panel live-auth-panel live-form"
      aria-labelledby="verify-heading"
      onSubmit={(event) => void submit(event)}
    >
      <div className="live-heading-group">
        <h1 id="verify-heading">Finish your account</h1>
        <p className="live-muted">Set the name and password you’ll use in the workspace.</p>
      </div>
      {error ? (
        <div>
          <LiveError error={error} />
          {error instanceof ApiProblem &&
          error.problem.type.endsWith("/verification-unavailable") ? (
            <p className="enrollment-recovery">
              <Link href="/onboarding/register">Request a new verification link</Link>
            </p>
          ) : null}
        </div>
      ) : null}
      <InputField
        label="Display name"
        id="verify-name"
        autoComplete="name"
        required
        maxLength={100}
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
      />
      <InputField
        label="Password"
        id="verify-password"
        type="password"
        autoComplete="new-password"
        description="Use 12–128 characters."
        required
        minLength={12}
        maxLength={128}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <ActionButton block type="submit" pending={pending}>
        {pending ? "Creating account…" : "Create account"}
      </ActionButton>
    </form>
  );
}

export function InvitationAccept() {
  const session = useLiveSession();
  const token = useFragmentToken();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const key = useRef<string | null>(null);
  const acceptedHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (message !== null) acceptedHeading.current?.focus();
  }, [message]);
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
    if (!token || pending || session.csrfToken === null) return;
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

  if (token === null) return <PageLoading>Opening invitation link…</PageLoading>;
  if (token === "") {
    return <OnboardingLinkRecovery kind="invitation" />;
  }
  if (message !== null) {
    return (
      <section className="live-panel live-auth-panel" aria-labelledby="invite-accepted-heading">
        <h1 id="invite-accepted-heading" ref={acceptedHeading} tabIndex={-1}>
          Invitation accepted
        </h1>
        <p className="live-muted">{message}</p>
        <ActionLink href="/live/classes">Go to classes</ActionLink>
      </section>
    );
  }
  if (session.ready && session.csrfToken === null) {
    return (
      <form
        className="live-panel live-auth-panel live-form"
        aria-labelledby="invite-sign-in-heading"
        onSubmit={(event) => void signIn(event)}
      >
        <div className="live-heading-group">
          <h1 id="invite-sign-in-heading">Sign in to accept</h1>
          <p className="live-muted">Use the email address that received the invitation.</p>
        </div>
        {error ? <LiveError error={error} /> : null}
        <InputField
          label="Email"
          id="invite-email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <InputField
          label="Password"
          id="invite-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <ActionButton block type="submit" pending={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </ActionButton>
        <p className="enrollment-recovery live-muted">
          New here? <Link href="/onboarding/register">Create an account</Link>, verify your email,
          then reopen the invitation.
        </p>
      </form>
    );
  }
  if (me.isPending) return <PageLoading>Loading your account…</PageLoading>;
  if (me.isError)
    return (
      <LiveReadError
        title="Account unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
      />
    );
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
    <section className="live-panel live-auth-panel" aria-labelledby="invite-accept-heading">
      <div className="live-heading-group">
        <p className="enrollment-context">Signed in as {me.data.user.displayName}</p>
        <h1 id="invite-accept-heading">Accept invitation</h1>
      </div>
      <p className="live-muted">
        Join with the account whose verified email received the invitation.
      </p>
      {error ? <LiveError error={error} /> : null}
      {error instanceof ApiProblem && error.problem.type.endsWith("/invitation-unavailable") ? (
        <p className="live-muted">
          Check that you’re using the invited account, or ask your TA for a new link.
        </p>
      ) : null}
      <ActionButton type="button" onClick={() => void accept()} disabled={pending}>
        {pending ? "Joining…" : "Join class"}
      </ActionButton>
    </section>
  );
}

const invitationStatusTone = {
  pending: "warn",
  accepted: "ok",
  revoked: "neutral",
  expired: "neutral",
} satisfies Record<Invitation["status"], StatusTone>;

const deliveryStatusTone = {
  queued: "info",
  sending: "info",
  accepted: "ok",
  failed: "bad",
} satisfies Record<Invitation["delivery"]["state"], StatusTone>;

function Delivery({ invitation }: Readonly<{ invitation: Invitation }>) {
  const state = invitation.delivery.state;
  return (
    <StatusCue tone={deliveryStatusTone[state]}>
      {state === "accepted" ? "Accepted by mail server" : state}
    </StatusCue>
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
  const currentClass = me.data?.classes.find((item) => item.id === classId.toLowerCase());
  const invitations = useInfiniteQuery({
    queryKey: ["live", "invitations", classId, session.cacheScope],
    queryFn: ({ pageParam }) => listInvitations(classId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page, _pages, _last, cursors) =>
      cursors.includes(page.nextCursor) ? null : page.nextCursor,
    enabled: !!currentClass && (me.data?.user.role === "ta" || me.data?.user.role === "admin"),
    ...queryOptions,
  });
  const notFound = useReplaceNotFound(invitations.error);

  async function issue(event: FormEvent) {
    event.preventDefault();
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before issuing invitations."));
      return;
    }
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
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before revoking invitations."));
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await revokeInvitation(classId, invitation.id, session.csrfToken, crypto.randomUUID());
      setNotice(`Revoked the invitation for ${invitation.email}.`);
      await queryClient.invalidateQueries({ queryKey: ["live", "invitations", classId] });
    } catch (failure) {
      setError(failure);
    }
  }

  if (!session.ready || session.closing || me.isPending) return <PageLoading>Loading…</PageLoading>;
  if (me.isError)
    return (
      <LiveReadError
        title="Account unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
      />
    );
  if (me.data.user.role !== "ta" && me.data.user.role !== "admin") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Student invitations"
        detail="Only the teaching assistant assigned to a class can issue or revoke its student invitations."
      />
    );
  }
  if (!currentClass || notFound) return <LiveNotFound />;
  if (isReadAccessError(invitations.error))
    return <LiveReadError title="Invitations unavailable" error={invitations.error} />;
  const readOnly = me.data.user.role === "admin";

  const invitationItems = invitations.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="live-page" aria-labelledby="invitations-heading">
      <nav className="live-crumbs" aria-label="Breadcrumb">
        <Link href="/live/classes">Classes</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/live/classes/${classId}`}>{currentClass.name}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Invitations</span>
      </nav>
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="enrollment-context">
            {readOnly ? "Administrator view" : "Teaching assistant view"}
          </p>
          <h1 id="invitations-heading">Student invitations</h1>
          <p className="live-muted">
            {readOnly
              ? "Read-only access to invitation and mail status."
              : "Each single-use link is tied to one student email and expires in seven days."}
          </p>
        </div>
      </header>
      {readOnly ? null : (
        <form
          className="live-panel live-form enrollment-form"
          aria-labelledby="issue-invitation-heading"
          onSubmit={(event) => void issue(event)}
        >
          <h2 id="issue-invitation-heading">Invite a student</h2>
          {error ? <LiveError error={error} /> : null}
          {notice ? (
            <Feedback tone="success" announce="polite">
              {notice}
            </Feedback>
          ) : null}
          <div className="enrollment-fields">
            <InputField
              label="Student email"
              id="invite-student-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <ActionButton type="submit" pending={pending}>
              {pending ? "Issuing…" : "Issue invitation"}
            </ActionButton>
          </div>
        </form>
      )}
      {invitations.isPending ? <LoadingState>Loading invitations…</LoadingState> : null}
      {invitations.isError ? <LiveError error={invitations.error} /> : null}
      {invitations.data ? (
        <section aria-labelledby="issued-invitations-heading">
          <h2 className="live-group-title" id="issued-invitations-heading">
            Issued invitations
            <span className="live-muted">
              {invitationItems.length} {invitationItems.length === 1 ? "invitation" : "invitations"}
            </span>
          </h2>
          {invitationItems.length === 0 ? (
            <EmptyState>
              {readOnly
                ? "No invitations have been issued for this class."
                : "No invitations yet. Enter a student’s email above to issue one."}
            </EmptyState>
          ) : (
            <>
              <DataRegion panel label="Class invitations">
                <DataTable className="live-invitations-table">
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
                    {invitationItems.map((invitation) => (
                      <tr key={invitation.id}>
                        <th scope="row" data-label="Email">
                          {invitation.email}
                        </th>
                        <td data-label="Status">
                          <StatusCue tone={invitationStatusTone[invitation.status]}>
                            {invitation.status}
                          </StatusCue>
                        </td>
                        <td data-label="Delivery">
                          <Delivery invitation={invitation} />
                        </td>
                        <td data-label="Expires">
                          <time dateTime={invitation.expiresAt}>
                            {formatDateTime(invitation.expiresAt)}
                          </time>
                        </td>
                        {readOnly ? null : (
                          <td className="live-cell-action">
                            {invitation.status === "pending" ? (
                              <ActionButton
                                variant="secondary"
                                compact
                                type="button"
                                aria-label={`Revoke invitation for ${invitation.email}`}
                                onClick={() => void revoke(invitation)}
                              >
                                Revoke
                              </ActionButton>
                            ) : null}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </DataRegion>
              {invitations.hasNextPage ? (
                <LoadMore
                  onClick={() => void invitations.fetchNextPage()}
                  disabled={invitations.isFetchingNextPage}
                  pending={invitations.isFetchingNextPage}
                  label="Load more invitations"
                  pendingLabel="Loading…"
                />
              ) : null}
            </>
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
  const classes = useInfiniteQuery({
    queryKey: ["live", "admin-classes", session.cacheScope],
    queryFn: ({ pageParam }) => listAdminClasses(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page, _pages, _last, cursors) =>
      cursors.includes(page.nextCursor) ? null : page.nextCursor,
    enabled: me.data?.user.role === "admin",
    ...queryOptions,
  });
  const classItems = classes.data?.pages.flatMap((page) => page.items) ?? [];
  const classId = selected !== "" ? selected : (classItems[0]?.id ?? "");
  const tas = useInfiniteQuery({
    queryKey: ["live", "admin-tas", classId, session.cacheScope],
    queryFn: ({ pageParam }) => listAdminTAs(classId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page, _pages, _last, cursors) =>
      cursors.includes(page.nextCursor) ? null : page.nextCursor,
    enabled: classId !== "",
    ...queryOptions,
  });
  const taItems = tas.data?.pages.flatMap((page) => page.items) ?? [];

  async function assign(event: FormEvent) {
    event.preventDefault();
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before assigning teaching assistants."));
      return;
    }
    if (classId === "") return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await assignTA(classId, email, session.csrfToken, crypto.randomUUID());
      setNotice(`Assigned ${email.trim()} as TA.`);
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-tas", classId] });
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-classes"] });
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  async function remove(userId: string, displayName: string) {
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before removing teaching assistants."));
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await removeTA(classId, userId, session.csrfToken, crypto.randomUUID());
      setNotice(`Removed ${displayName} from this class.`);
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-tas", classId] });
      await queryClient.invalidateQueries({ queryKey: ["live", "admin-classes"] });
    } catch (failure) {
      setError(failure);
    }
  }

  const currentClass = classItems.find((item) => item.id === classId);

  if (!session.ready || session.closing || me.isPending) return <PageLoading>Loading…</PageLoading>;
  if (me.isError)
    return (
      <LiveReadError
        title="Account unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
      />
    );
  if (me.data.user.role !== "admin") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="TA administration"
        detail="Only administrators can assign or remove teaching assistants. Your classes stay under the Classes workspace."
      />
    );
  }
  if (isReadAccessError(classes.error) || isReadAccessError(tas.error))
    return (
      <LiveReadError
        title="TA administration unavailable"
        error={isReadAccessError(classes.error) ? classes.error : tas.error}
      />
    );
  return (
    <section className="live-page" aria-labelledby="admin-heading">
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="enrollment-context">Administrator workspace</p>
          <h1 id="admin-heading">TA administration</h1>
          <p className="live-muted">New TAs need a verified email and no student history.</p>
        </div>
      </header>
      {classes.isPending ? <LoadingState>Loading classes…</LoadingState> : null}
      {classes.isError ? <LiveError error={classes.error} /> : null}
      {classes.data && classItems.length === 0 ? (
        <EmptyState>No classes are available for TA assignment.</EmptyState>
      ) : null}
      {classes.data && classId !== "" ? (
        <>
          <form
            className="live-panel live-form enrollment-form"
            aria-labelledby="assign-ta-heading"
            onSubmit={(event) => void assign(event)}
          >
            <h2 id="assign-ta-heading">Assign a TA</h2>
            <div className="enrollment-fields enrollment-fields--admin">
              <div className="live-field">
                <label htmlFor="admin-class">Class</label>
                <select
                  id="admin-class"
                  value={classId}
                  onChange={(event) => setSelected(event.target.value)}
                >
                  {classItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                {classes.hasNextPage ? (
                  <LoadMore
                    compact
                    onClick={() => void classes.fetchNextPage()}
                    disabled={classes.isFetchingNextPage}
                    pending={classes.isFetchingNextPage}
                    label="Load more classes"
                    pendingLabel="Loading…"
                  />
                ) : null}
              </div>
              <InputField
                label="Verified account email"
                id="admin-ta-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <ActionButton type="submit" pending={pending}>
                {pending ? "Assigning…" : "Assign TA"}
              </ActionButton>
            </div>
            {currentClass ? (
              <dl className="enrollment-counts">
                <div>
                  <dt>Active students</dt>
                  <dd>{currentClass.activeStudentCount}</dd>
                </div>
                <div>
                  <dt>Assigned TAs</dt>
                  <dd>{currentClass.taCount}</dd>
                </div>
              </dl>
            ) : null}
            {error ? <LiveError error={error} /> : null}
            {notice ? (
              <Feedback tone="success" announce="polite">
                {notice}
              </Feedback>
            ) : null}
          </form>
          {tas.isPending ? <LoadingState>Loading TAs…</LoadingState> : null}
          {tas.isError ? <LiveError error={tas.error} /> : null}
          {tas.data ? (
            <section aria-labelledby="assigned-tas-heading">
              <h2 className="live-group-title" id="assigned-tas-heading">
                Assigned TAs
                <span className="live-muted">
                  {taItems.length} {taItems.length === 1 ? "account" : "accounts"}
                </span>
              </h2>
              {taItems.length === 0 ? (
                <EmptyState>No TAs are assigned to this class yet.</EmptyState>
              ) : (
                <>
                  <DataRegion panel label="Assigned teaching assistants">
                    <DataTable className="live-admin-tas">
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
                        {taItems.map((entry) => (
                          <tr key={entry.userId}>
                            <th scope="row" data-label="TA">
                              {entry.displayName}
                            </th>
                            <td data-label="Email">{entry.email}</td>
                            <td data-label="Verification">
                              <StatusCue tone={entry.verification === "verified" ? "ok" : "info"}>
                                {entry.verification}
                              </StatusCue>
                            </td>
                            <td data-label="Assigned">
                              <time dateTime={entry.assignedAt}>
                                {formatDateTime(entry.assignedAt)}
                              </time>
                            </td>
                            <td className="live-cell-action">
                              <ActionButton
                                variant="secondary"
                                compact
                                type="button"
                                aria-label={`Remove ${entry.displayName}`}
                                onClick={() => void remove(entry.userId, entry.displayName)}
                              >
                                Remove
                              </ActionButton>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </DataTable>
                  </DataRegion>
                  {tas.hasNextPage ? (
                    <LoadMore
                      onClick={() => void tas.fetchNextPage()}
                      disabled={tas.isFetchingNextPage}
                      pending={tas.isFetchingNextPage}
                      label="Load more TAs"
                      pendingLabel="Loading…"
                    />
                  ) : null}
                </>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
