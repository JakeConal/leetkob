"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { ApiProblem, getCurrentUser } from "../../lib/live/api";
import { currentUserKey } from "../../lib/live/session";
import { roleDestinations, roleLabel } from "../../lib/live/roles";
import type { Role } from "../../lib/live/roles";
import { LiveReadError, SignInRecovery } from "./live-status";
import { ActionLink } from "../ui/actions";
import { PageLoading, RecoveryPanel } from "../ui/recovery";
import { useLiveSession } from "./live-shell";

void React;

interface RolePanelProps {
  readonly role: Role;
  readonly title: string;
  readonly detail?: string | undefined;
}

/** Explains which role owns the page and sends the account to its real workspace. */
export function RolePanel({ role, title, detail }: RolePanelProps) {
  const destination = roleDestinations[role];
  return (
    <RecoveryPanel
      title={title}
      context={`${roleLabel(role)} workspace`}
      detail={detail ?? destination.summary}
      actions={<ActionLink href={destination.href}>{destination.action}</ActionLink>}
    />
  );
}

interface RoleGateProps {
  readonly allow: readonly Role[];
  readonly title: string;
  readonly detail?: string | undefined;
  readonly children: ReactNode;
}

type AccessState =
  | { readonly kind: "loading"; readonly message: string }
  | { readonly kind: "signed-out" }
  | {
      readonly kind: "error";
      readonly error: unknown;
      readonly retry: () => void;
      readonly pending: boolean;
    }
  | { readonly kind: "role"; readonly role: Role };

/** Only the successful permitted-role branch can render the guarded children. */
export function RoleGateView({
  state,
  allow,
  title,
  detail,
  children,
}: RoleGateProps & { readonly state: AccessState }) {
  if (state.kind === "loading") return <PageLoading>{state.message}</PageLoading>;
  if (state.kind === "signed-out") return <SignInRecovery title={title} context="Session ended" />;
  if (state.kind === "error")
    return (
      <LiveReadError
        title={title}
        error={state.error}
        retry={state.retry}
        pending={state.pending}
      />
    );
  if (!allow.includes(state.role))
    return <RolePanel role={state.role} title={title} detail={detail} />;
  return <>{children}</>;
}

/**
 * Client-side UX guard for a page whose actions belong to specific roles.
 * Authorization still happens in the API; this only keeps the wrong controls
 * out of an account's view.
 */
export function RoleGate({ allow, title, detail, children }: RoleGateProps) {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: currentUserKey(session.cacheScope),
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });

  const state: AccessState =
    !session.ready || session.closing
      ? { kind: "loading", message: "Loading your workspace…" }
      : me.isPending
        ? { kind: "loading", message: "Checking your access…" }
        : me.error instanceof ApiProblem && me.error.status === 401
          ? { kind: "signed-out" }
          : me.isError
            ? {
                kind: "error",
                error: me.error,
                retry: () => void me.refetch(),
                pending: me.isFetching,
              }
            : { kind: "role", role: me.data.user.role };
  return (
    <RoleGateView state={state} allow={allow} title={title} detail={detail}>
      {children}
    </RoleGateView>
  );
}
