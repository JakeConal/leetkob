"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { ApiProblem, getCurrentUser } from "../../lib/live/api";
import { roleDestinations, roleLabel } from "../../lib/live/roles";
import type { Role } from "../../lib/live/roles";
import { LiveError } from "./live-status";
import { useLiveSession } from "./live-shell";

interface RolePanelProps {
  readonly role: Role;
  readonly title: string;
  readonly detail?: string | undefined;
}

/** Explains which role owns the page and sends the account to its real workspace. */
export function RolePanel({ role, title, detail }: RolePanelProps) {
  const destination = roleDestinations[role];
  return (
    <div className="live-workspace practice-tools live-role-layout">
      <section className="live-panel live-role-panel" aria-labelledby="role-panel-heading">
        <p className="live-role-badge">
          <span aria-hidden="true" />
          {roleLabel(role)} workspace
        </p>
        <h1 id="role-panel-heading">{title}</h1>
        <p className="live-muted">{detail ?? destination.summary}</p>
        <div className="live-release-actions">
          <Link className="live-button" href={destination.href}>
            {destination.action}
          </Link>
        </div>
      </section>
    </div>
  );
}

interface RoleGateProps {
  readonly allow: readonly Role[];
  readonly title: string;
  readonly detail?: string;
  readonly children: ReactNode;
}

/**
 * Client-side UX guard for a page whose actions belong to specific roles.
 * Authorization still happens in the API; this only keeps the wrong controls
 * out of an account's view.
 */
export function RoleGate({ allow, title, detail, children }: RoleGateProps) {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });

  if (!session.ready || session.closing) {
    return <p className="live-loading">Loading your workspace…</p>;
  }
  if (me.isPending) return <p className="live-loading">Checking your access…</p>;
  if (me.error instanceof ApiProblem && me.error.status === 401) {
    return (
      <section className="live-panel live-role-panel" aria-labelledby="role-sign-in-heading">
        <p className="live-role-badge">Session ended</p>
        <h1 id="role-sign-in-heading">{title}</h1>
        <p className="live-muted">Sign in again to continue.</p>
        <div className="live-release-actions">
          <Link className="live-button" href="/live">
            Sign in again
          </Link>
        </div>
      </section>
    );
  }
  if (me.isError) return <LiveError error={me.error} />;
  if (!allow.includes(me.data.user.role)) {
    return <RolePanel role={me.data.user.role} title={title} detail={detail} />;
  }
  return <>{children}</>;
}
