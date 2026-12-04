"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { ProblemAlert } from "../../components/problem-alert";
import { Icon } from "../../components/icon";
import { summarizeError, type ApiErrorSummary } from "../../lib/api-client";
import type { LabSummary } from "../../lib/api-types";
import { formatLocalTimestamp } from "../../lib/format";
import { labAvailability } from "../../lib/lab-catalog";
import { getSession, subscribeProtectedState } from "../../lib/protected-state";
import { fetchClassLabs, fetchCurrentUser } from "../../lib/session-client";

interface MarkingLab {
  readonly lab: LabSummary;
  readonly className: string;
}

type ViewState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly labs: readonly MarkingLab[] }
  | { readonly status: "error"; readonly problem: ApiErrorSummary };

export function MarkingOverview() {
  const session = useSyncExternalStore(subscribeProtectedState, getSession, () => null);
  const userId = session?.user.id ?? null;
  const role = session?.user.role ?? null;
  const [view, setView] = useState<ViewState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (userId === null) {
      setView({ status: "loading" });
      return;
    }
    if (role !== "ta") {
      setView({ status: "ready", labs: [] });
      return;
    }
    let active = true;
    setView({ status: "loading" });
    void (async () => {
      try {
        const current = await fetchCurrentUser();
        const pages = await Promise.all(
          current.classes.map(async (classSummary) => ({
            classSummary,
            page: await fetchClassLabs(classSummary.id),
          })),
        );
        if (!active) return;
        const labs: MarkingLab[] = pages.flatMap(({ classSummary, page }) =>
          page.items.map((lab) => ({ lab, className: classSummary.name })),
        );
        labs.sort((left, right) => Date.parse(left.lab.deadline) - Date.parse(right.lab.deadline));
        setView({ status: "ready", labs });
      } catch (error) {
        if (active) setView({ status: "error", problem: summarizeError(error) });
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, role, reloadKey]);

  if (session === null) {
    return (
      <section className="panel" aria-labelledby="sign-in-required-heading">
        <div className="panel-heading">
          <h2 id="sign-in-required-heading">Sign in to mark assignments</h2>
          <p>
            Marks and review evidence are private. Sign in with the account assigned to this class.
          </p>
        </div>
        <div className="actions">
          <Link className="primary-action" href="/sign-in?next=%2Fpublication">
            Sign in
          </Link>
          <Link className="inline-action" href="/">
            Back to labs
          </Link>
        </div>
      </section>
    );
  }

  if (session.user.role !== "ta") {
    return (
      <section className="panel" aria-labelledby="role-heading">
        <div className="panel-heading">
          <h2 id="role-heading">TA access required</h2>
          <p>
            Signed in as {session.user.displayName} ({session.user.role}). Marking is limited to the
            teaching assistant assigned to the lab&apos;s class.
          </p>
        </div>
        <div className="actions">
          <Link className="primary-action" href="/">
            Open your labs
          </Link>
          <Link className="inline-action" href="/classes">
            Back to classes
          </Link>
        </div>
      </section>
    );
  }

  if (view.status === "loading") {
    return (
      <section className="panel" aria-labelledby="loading-heading">
        <div className="panel-heading">
          <h2 id="loading-heading">Loading assignments</h2>
          <p role="status">Reading your classes and their labs…</p>
        </div>
      </section>
    );
  }

  if (view.status === "error") {
    return (
      <section className="panel" aria-labelledby="error-heading">
        <div className="panel-heading">
          <h2 id="error-heading">Assignments unavailable</h2>
        </div>
        <ProblemAlert problem={view.problem} />
        <div className="actions">
          <button
            className="secondary-action"
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Try again
          </button>
          <Link className="inline-action" href="/classes">
            Back to classes
          </Link>
        </div>
      </section>
    );
  }

  const now = Date.now();

  return (
    <>
      <div className="release-preview-note">
        <Icon name="review" size={19} />
        <p>
          <strong>Marks come from review decisions</strong>
          <span>
            Each violation applies the deduction configured on its constraint. This page never
            publishes a mark; publication remains unavailable in this version.
          </span>
        </p>
      </div>

      <section className="panel" aria-labelledby="assignments-heading">
        <div className="panel-heading">
          <p className="panel-label">Your assigned labs</p>
          <h2 id="assignments-heading">Choose an assignment</h2>
          <p>
            {view.labs.length === 0
              ? "No labs are assigned to this account yet."
              : `${view.labs.length} ${view.labs.length === 1 ? "lab is" : "labs are"} available for marking.`}
          </p>
        </div>

        {view.labs.length === 0 ? (
          <div className="catalog-empty">
            <Icon name="labs" size={28} />
            <h3>No assignments yet.</h3>
            <p>Your class labs will appear here when your teaching assistant creates them.</p>
          </div>
        ) : (
          <div
            className="table-region"
            role="region"
            aria-labelledby="assignments-heading"
            tabIndex={0}
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Lab</th>
                  <th scope="col">Class</th>
                  <th scope="col">Availability</th>
                  <th scope="col">Deadline</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {view.labs.map(({ lab, className }) => (
                  <tr key={lab.id}>
                    <td>{lab.title}</td>
                    <td>{className}</td>
                    <td>
                      <span
                        className={`availability availability--${labAvailability(lab, now).toLowerCase()}`}
                      >
                        <i />
                        {labAvailability(lab, now)}
                      </span>
                    </td>
                    <td>{formatLocalTimestamp(lab.deadline)}</td>
                    <td>
                      <Link
                        className="inline-action"
                        href={`/labs/${encodeURIComponent(lab.id)}/reviews`}
                      >
                        Review &amp; mark
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="actions">
          <button
            className="secondary-action"
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Refresh assignments
          </button>
        </div>
      </section>
    </>
  );
}
