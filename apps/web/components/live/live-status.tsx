import React from "react";

import { ApiConnectionError, ApiProblem, ContractError } from "../../lib/live/api";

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
