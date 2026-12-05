"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ProblemAlert } from "../../../components/problem-alert";
import { ApiError, summarizeError, type ApiErrorSummary } from "../../../lib/api-client";
import type { LabDetail } from "../../../lib/api-types";
import { fetchLab } from "../../../lib/session-client";
import { LabDetailPanel } from "./lab-detail";
import { SubmissionPanel } from "./submission-panel";

type ViewState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly lab: LabDetail }
  | {
      readonly status: "error";
      readonly problem: ApiErrorSummary;
      readonly unauthenticated: boolean;
    };

export function LabWorkspace({ labId }: Readonly<{ labId: string }>) {
  const [view, setView] = useState<ViewState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setView({ status: "loading" });
    void (async () => {
      try {
        const lab = await fetchLab(labId);
        if (active) setView({ status: "ready", lab });
      } catch (error) {
        if (!active) return;
        const unauthenticated = error instanceof ApiError && error.status === 401;
        setView({ status: "error", problem: summarizeError(error), unauthenticated });
      }
    })();
    return () => {
      active = false;
    };
  }, [labId, reloadKey]);

  if (view.status === "loading") {
    return (
      <section className="panel lab-state-panel" aria-labelledby="loading-heading">
        <div className="panel-heading">
          <h2 id="loading-heading">Loading lab</h2>
          <p role="status">Getting the problem, constraints, sample tests and submission state…</p>
        </div>
      </section>
    );
  }

  if (view.status === "error") {
    const retryable = view.problem.status === null || view.problem.status >= 500;
    return (
      <section className="panel lab-state-panel" aria-labelledby="error-heading">
        <div className="panel-heading">
          <h2 id="error-heading">Lab unavailable</h2>
        </div>
        <ProblemAlert problem={view.problem} />
        <div className="actions">
          {view.unauthenticated ? (
            <Link
              className="primary-action"
              href={`/sign-in?next=${encodeURIComponent(`/labs/${labId}`)}`}
            >
              Sign in
            </Link>
          ) : retryable ? (
            <button
              className="secondary-action"
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </button>
          ) : null}
          <Link className="inline-action" href="/classes">
            Back to classes
          </Link>
          <Link className="inline-action" href="/">
            Back to labs
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="coding-workspace">
      <div className="problem-pane">
        <LabDetailPanel lab={view.lab} now={now} />
      </div>
      <div className="solution-pane">
        <SubmissionPanel lab={view.lab} now={now} />
      </div>
    </div>
  );
}
