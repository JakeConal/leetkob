import { Feedback } from "../ui/feedback";
import React from "react";
import Link from "next/link";

import { ApiConnectionError, ApiProblem, ContractError } from "../../lib/live/api";
import { Icon } from "../icon";
import { ActionButton, ActionLink } from "../ui/actions";
import { RecoveryPanel } from "../ui/recovery";

void React;

const REASON_DETAILS: Record<string, string> = {
  "not-found": "No matching account was found.",
  unverified: "The account has not completed email verification yet.",
  "student-history":
    "Accounts with student enrollment or submission history cannot be promoted to TA.",
  "not-a-student": "Only verified student accounts without student history can be promoted.",
  "admin-target": "Administrator accounts cannot be assigned as class TAs.",
};

export function liveErrorMessage(error: unknown): string {
  const problem = error instanceof ApiProblem ? error.problem : null;
  let message =
    error instanceof ApiProblem ||
    error instanceof ApiConnectionError ||
    error instanceof ContractError ||
    error instanceof Error
      ? error.message
      : "The request could not be completed.";
  if (problem?.reason && REASON_DETAILS[problem.reason]) {
    message = `${message} ${REASON_DETAILS[problem.reason]}`;
  }
  if (problem?.retryAfter !== undefined) {
    message = `${message} Try again in ${problem.retryAfter} seconds.`;
  }
  return message;
}

export function LiveError({ error }: { readonly error: unknown }) {
  const message = liveErrorMessage(error);
  if (error instanceof ApiProblem && error.status === 401) {
    return (
      <Feedback as="div" tone="error" announce="assertive">
        <p>{message}</p>
        <Link className="live-button live-button-secondary live-button-sm" href="/live">
          Sign in
        </Link>
      </Feedback>
    );
  }
  return (
    <Feedback tone="error" announce="assertive">
      {message}
    </Feedback>
  );
}

/** Access failures must replace, rather than accompany, previously loaded records. */
export function isReadAccessError(error: unknown): boolean {
  return error instanceof ApiProblem && [401, 403, 404].includes(error.status);
}

export function LiveNotFound() {
  return (
    <RecoveryPanel
      headingId="not-found-heading"
      title="Not found"
      context="Error 404"
      detail="This page may have moved, or it is not available to your account. Check the link or return to your workspace."
      actions={<ActionLink href="/live">Return to sign in</ActionLink>}
    />
  );
}

export function NotFoundRecovery({ scope }: { readonly scope: "site" | "workspace" }) {
  const workspace = scope === "workspace";
  return (
    <RecoveryPanel
      headingId="not-found-heading"
      title="Not found"
      context="Error 404"
      detail={
        workspace
          ? "This page may have moved or be unavailable to your account. Open your account to get back to your workspace."
          : "Check the address, or return to the LeeTKOB homepage."
      }
      actions={
        <>
          <ActionLink href={workspace ? "/live" : "/"}>
            {workspace ? "Open your account" : "Back to home"} <Icon name="arrow" size={18} />
          </ActionLink>
          <ActionLink variant="secondary" href={workspace ? "/" : "/live"}>
            {workspace ? "LeeTKOB home" : "Sign in"}
          </ActionLink>
        </>
      }
    />
  );
}

export function SignInRecovery({
  title = "Sign in required",
  detail = "Sign in again to continue.",
  action = "Sign in again",
  context,
  headingLevel = 1,
}: {
  readonly title?: string;
  readonly detail?: string;
  readonly action?: string;
  readonly context?: string | undefined;
  readonly headingLevel?: 1 | 2 | 3;
}) {
  return (
    <RecoveryPanel
      title={title}
      detail={detail}
      context={context}
      headingLevel={headingLevel}
      variant={headingLevel === 1 ? "page" : "inline"}
      actions={<ActionLink href="/live">{action}</ActionLink>}
    />
  );
}

/** Whole-region read failure. Retrying is opt-in and only for read queries. */
export function LiveReadError({
  title,
  error,
  retry,
  pending = false,
  headingLevel = 1,
}: {
  readonly title: string;
  readonly error: unknown;
  readonly retry?: (() => void) | undefined;
  readonly pending?: boolean;
  readonly headingLevel?: 1 | 2 | 3;
}) {
  if (error instanceof ApiProblem && error.status === 401) {
    return <SignInRecovery title={title} headingLevel={headingLevel} />;
  }
  const denied = error instanceof ApiProblem && error.status === 403;
  const missing = error instanceof ApiProblem && error.status === 404;
  return (
    <RecoveryPanel
      title={missing ? "Not found" : title}
      context={missing ? "Error 404" : denied ? "Access denied" : undefined}
      headingLevel={headingLevel}
      variant={headingLevel === 1 ? "page" : "inline"}
      announce
      detail={
        missing
          ? "This page may have moved or be unavailable to your account."
          : denied
            ? "Your account does not have access to this page."
            : liveErrorMessage(error)
      }
      actions={
        denied || missing ? (
          <ActionLink href="/live">Open your account</ActionLink>
        ) : retry ? (
          <ActionButton variant="secondary" pending={pending} onClick={retry}>
            {pending ? "Retrying…" : "Retry"}
          </ActionButton>
        ) : null
      }
    />
  );
}
