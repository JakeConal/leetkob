import React from "react";
import Link from "next/link";

import { ApiConnectionError, ApiProblem, ContractError } from "../../lib/live/api";
import { Icon } from "../icon";

void React;

export function LiveError({ error }: { readonly error: unknown }) {
  const message =
    error instanceof ApiProblem ||
    error instanceof ApiConnectionError ||
    error instanceof ContractError ||
    error instanceof Error
      ? error.message
      : "The request could not be completed.";
  return (
    <p className="live-alert" role="alert">
      {message}
    </p>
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
