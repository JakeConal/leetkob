"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { summarizeError, type ApiErrorSummary } from "../lib/api-client";
import type { ClassSummary, LabSummary, Paginated } from "../lib/api-types";
import { formatLocalTimestamp } from "../lib/format";
import { filterLabs, labAvailability } from "../lib/lab-catalog";
import { getSession, subscribeProtectedState } from "../lib/protected-state";
import { fetchClassLabs, fetchCurrentUser } from "../lib/session-client";
import { Icon } from "./icon";

type CatalogState =
  | { status: "loading" }
  | { status: "error"; problem: ApiErrorSummary }
  | {
      status: "ready";
      ownerId: string;
      classes: readonly ClassSummary[];
      classId: string;
      page: Paginated<LabSummary>;
    };

export function LabBrowser() {
  const session = useSyncExternalStore(subscribeProtectedState, getSession, () => null);
  const ownerId = session?.user.id ?? null;
  const [view, setView] = useState<CatalogState>({ status: "loading" });
  const [selectedClass, setSelectedClass] = useState("");
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState("All labs");
  const [reload, setReload] = useState(0);
  const [morePending, setMorePending] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (ownerId === null) {
      setView({ status: "loading" });
      return;
    }
    let active = true;
    setView({ status: "loading" });
    setMoreError(null);
    void (async () => {
      try {
        const current = await fetchCurrentUser();
        const classId = current.classes.some((item) => item.id === selectedClass)
          ? selectedClass
          : (current.classes[0]?.id ?? "");
        const page =
          classId === "" ? { items: [], nextCursor: null } : await fetchClassLabs(classId);
        if (active && getSession()?.user.id === ownerId)
          setView({ status: "ready", ownerId, classes: current.classes, classId, page });
      } catch (error) {
        if (active) setView({ status: "error", problem: summarizeError(error) });
      }
    })();
    return () => {
      active = false;
    };
  }, [ownerId, selectedClass, reload]);

  async function loadMore() {
    if (view.status !== "ready" || view.page.nextCursor === null || morePending) return;
    const previous = view;
    const cursor = view.page.nextCursor;
    setMorePending(true);
    setMoreError(null);
    try {
      const page = await fetchClassLabs(previous.classId, { cursor });
      if (getSession()?.user.id !== previous.ownerId) return;
      setView((current) =>
        current.status === "ready" &&
        current.classId === previous.classId &&
        current.ownerId === previous.ownerId
          ? {
              ...current,
              page: { items: [...current.page.items, ...page.items], nextCursor: page.nextCursor },
            }
          : current,
      );
    } catch (error) {
      setMoreError(summarizeError(error).detail);
    } finally {
      setMorePending(false);
    }
  }

  const ready = session !== null && view.status === "ready" && view.ownerId === ownerId;
  const hasClasses = ready && view.classes.length > 0;
  const labs = ready ? filterLabs(view.page.items, query, availability, now) : [];
  const tabs = ["All labs", "Open", "Upcoming", "Closed"];

  return (
    <div className="catalog-layout">
      <section className="catalog" aria-labelledby="catalog-heading">
        <div className="catalog-heading">
          <h2 id="catalog-heading">
            Your labs<span className="heading-period">.</span>
          </h2>
          <span>
            {ready
              ? `${view.page.items.length}${view.page.nextCursor === null ? "" : "+"} labs loaded`
              : "Made for your classroom"}
          </span>
        </div>
        <div className="catalog-tabs" aria-label="Filter labs by availability">
          {tabs.map((tab) => (
            <button
              type="button"
              key={tab}
              aria-pressed={availability === tab}
              className={availability === tab ? "is-selected" : ""}
              disabled={!hasClasses}
              onClick={() => setAvailability(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="catalog-filters">
          <label className="search-field">
            <Icon name="search" size={18} />
            <input
              aria-label="Search labs"
              type="search"
              placeholder="Search by title or lab ID"
              value={query}
              disabled={!hasClasses}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by class"
            value={ready ? view.classId : ""}
            onChange={(e) => setSelectedClass(e.target.value)}
            disabled={!ready || view.classes.length === 0}
          >
            {ready && view.classes.length > 0 ? (
              view.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))
            ) : (
              <option value="">Your classes</option>
            )}
          </select>
        </div>
        <div className="table-region catalog-table-region">
          <table className="data-table catalog-table">
            <thead>
              <tr>
                <th scope="col">Lab</th>
                <th scope="col">Availability</th>
                <th scope="col">Deadline</th>
                <th scope="col">Revision</th>
              </tr>
            </thead>
            <tbody>
              {labs.map((lab) => (
                <tr key={lab.id}>
                  <td>
                    <Link href={`/labs/${encodeURIComponent(lab.id)}`}>
                      {lab.title}
                      <Icon name="arrow" size={16} />
                    </Link>
                  </td>
                  <td>
                    <span
                      className={`availability availability--${labAvailability(lab, now).toLowerCase()}`}
                    >
                      <i />
                      {labAvailability(lab, now)}
                    </span>
                  </td>
                  <td>{formatLocalTimestamp(lab.deadline)}</td>
                  <td>{String(lab.revision).padStart(2, "0")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {session === null ? (
          <div className="catalog-empty">
            <span className="empty-symbol">
              <Icon name="lock" size={26} />
            </span>
            <h3>Your next challenge is in here.</h3>
            <p>
              Sign in to explore your class labs
              <br />
              and start working on a solution.
            </p>
            <Link href="/sign-in" className="primary-action">
              Sign in to your workspace <Icon name="arrow" size={17} />
            </Link>
            <small>Labs are visible to enrolled class members.</small>
          </div>
        ) : view.status === "error" ? (
          <div className="catalog-empty" role="alert">
            <h3>{view.problem.title}</h3>
            <p>{view.problem.detail}</p>
            <button className="secondary-action" onClick={() => setReload((value) => value + 1)}>
              Retry
            </button>
          </div>
        ) : !ready ? (
          <div className="catalog-empty" role="status">
            <h3>Loading your labs…</h3>
            <p>Getting your classes and available problems.</p>
          </div>
        ) : !hasClasses ? (
          <div className="catalog-empty">
            <Icon name="classes" size={28} />
            <h3>No classes assigned.</h3>
            <p>
              {session.user.role === "admin"
                ? "This administrator account has no class memberships. Labs appear for TAs and enrolled students."
                : "Ask your TA or administrator to add you to a class. Its labs will appear here."}
            </p>
          </div>
        ) : labs.length === 0 ? (
          <div className="catalog-empty">
            <Icon name="search" size={28} />
            <h3>
              {view.page.items.length === 0 ? "No labs in this class yet." : "No matching labs."}
            </h3>
            <p>
              {view.page.items.length === 0
                ? "Your TA’s labs will appear here when available."
                : "Try a different search or availability filter."}
            </p>
            {query !== "" || availability !== "All labs" ? (
              <button
                className="secondary-action"
                onClick={() => {
                  setQuery("");
                  setAvailability("All labs");
                }}
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}
        {ready && view.page.nextCursor !== null ? (
          <div className="catalog-pagination">
            <span>Showing {labs.length} matching labs from this page set</span>
            <button
              className="secondary-action"
              disabled={morePending}
              onClick={() => void loadMore()}
            >
              {morePending ? "Loading…" : "Load more labs"}
            </button>
          </div>
        ) : null}
        {session !== null && moreError !== null ? (
          <p className="problem-alert" role="alert">
            {moreError}
          </p>
        ) : null}
        <p className="catalog-footnote">
          <Icon name="clock" size={15} />
          Availability follows the lab schedule. The server confirms submission eligibility.
        </p>
      </section>
      <aside className="catalog-sidebar" aria-label="Practice guide">
        <section className="workspace-summary">
          <span className="summary-index">YOUR WORKSPACE</span>
          <h2>
            {session === null ? (
              <>
                Ready when
                <br />
                you are.
              </>
            ) : (
              <>
                Welcome back,
                <br />
                {session.user.displayName}.
              </>
            )}
          </h2>
          <p>
            {session === null
              ? "One place for your labs, solutions, and feedback."
              : "Find your class, choose a lab, and keep making progress."}
          </p>
          <Link href={session === null ? "/sign-in" : "/classes"}>
            {session === null ? "Get started" : "View classes"}
            <Icon name="arrow" size={18} />
          </Link>
        </section>
        {session !== null && session.user.role === "admin" ? (
          <section className="practice-guide">
            <h3>Administrator access</h3>
            <p>
              Class labs are created and reviewed by assigned TAs. This account can inspect the
              workspace but cannot submit a solution or author a lab.
            </p>
          </section>
        ) : (
          <section className="practice-guide">
            <h3>Before you submit</h3>
            <ol>
              <li>
                <span>01</span>
                <div>
                  <strong>Check the constraints</strong>
                  <p>Review the rules and deductions before you write.</p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>Try the samples</strong>
                  <p>Compare your output with the visible examples.</p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>Keep an eye on time</strong>
                  <p>Submit before the deadline. You can try again while the lab is open.</p>
                </div>
              </li>
            </ol>
          </section>
        )}
        <p className="catalog-sidebar-note">
          <Icon name="review" size={18} />
          <span>
            Model-assisted checks.
            <br />
            <strong>Human-reviewed deductions.</strong>
          </span>
        </p>
      </aside>
    </div>
  );
}
