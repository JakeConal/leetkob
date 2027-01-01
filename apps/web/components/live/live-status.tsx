import { Feedback } from "../ui/feedback";
import React from "react";
import Link from "next/link";

import { ApiConnectionError, ApiProblem, ContractError } from "../../lib/live/api";
import { Icon } from "../icon";

void React;

const REASON_DETAILS: Record<string, string> = {
  "not-found": "No matching account was found.",
  unverified: "The account has not completed email verification yet.",
  "student-history":
    "Accounts with student enrollment or submission history cannot be promoted to TA.",
  "not-a-student": "Only verified student accounts without student history can be promoted.",
  "admin-target": "Administrator accounts cannot be assigned as class TAs.",
};

export function LiveError({ error }: { readonly error: unknown }) {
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
  if (problem?.status === 401) {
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

export function LiveNotFound() {
  return (
    <section className="live-panel live-not-found" aria-labelledby="not-found-heading">
      <p className="live-role-badge">404 · Page unavailable</p>
      <h1 id="not-found-heading">Not found</h1>
      <p className="live-muted">
        This page may have moved, or it is not available to your account. Check the link or return
        to your workspace.
      </p>
      <a className="live-button live-button-secondary" href="/live">
        Return to sign in
      </a>
    </section>
  );
}

export function NotFoundRecovery({
  scope,
  styles,
}: {
  readonly scope: "site" | "workspace";
  readonly styles: Readonly<Record<string, string>>;
}) {
  const workspace = scope === "workspace";

  return (
    <section className={styles["recovery"]} aria-labelledby="not-found-heading">
      <p className={styles["statusCode"]}>Error 404</p>
      <h1 className={styles["heading"]} id="not-found-heading">
        Not found
      </h1>
      <div className={styles["details"]}>
        <p>
          {workspace
            ? "This page may have moved or be unavailable to your account. Open your account to get back to your workspace."
            : "Check the address, or return to the LeeTKOB homepage."}
        </p>
        <div className={styles["actions"]}>
          <Link className={styles["primary"]} href={workspace ? "/live" : "/"}>
            {workspace ? "Open your account" : "Back to home"} <Icon name="arrow" size={18} />
          </Link>
          <Link className={styles["secondary"]} href={workspace ? "/" : "/live"}>
            {workspace ? "LeeTKOB home" : "Sign in"}
          </Link>
        </div>
      </div>
    </section>
  );
}
