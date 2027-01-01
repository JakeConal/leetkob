"use client";

import { Feedback } from "./ui/feedback";
import { isReadAccessError, LiveReadError } from "./live/live-status";
import Link from "next/link";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { ApiProblem, getCurrentUser, listLabs } from "../lib/live/api";
import { currentUserKey, visibleSessionUser } from "../lib/live/session";
import { formatDateTime as formatTimestamp } from "../lib/live/format";
import { filterLabs, labAvailability } from "../lib/lab-catalog";
import { useLiveSession } from "./live/live-shell";
import { Icon } from "./icon";
import { DataRegion } from "./ui/data-region";
import { LoadMore } from "./ui/pagination";
import { LoadingState, StatusCue } from "./ui/surfaces";

export function LabBrowser() {
  const auth = useLiveSession();
  const [selectedClass, setSelectedClass] = useState("");
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState("All labs");
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(0);
  const me = useQuery({
    queryKey: currentUserKey(auth.cacheScope),
    queryFn: getCurrentUser,
    enabled: auth.ready && !auth.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const user = visibleSessionUser(auth, me);
  const session = user ? { user } : null;
  const role = session?.user.role;
  const classes = me.data?.classes ?? [];
  const classId = classes.some((item) => item.id === selectedClass)
    ? selectedClass
    : (classes[0]?.id ?? "");
  const labPages = useInfiniteQuery({
    queryKey: ["live", "catalog", auth.cacheScope, session?.user.id, classId, reload],
    queryFn: ({ pageParam }) => listLabs(classId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: session !== null && classId !== "",
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const view =
    labPages.isError && labPages.data === undefined
      ? {
          status: "error" as const,
        }
      : labPages.data === undefined && classId !== ""
        ? { status: "loading" as const }
        : {
            status: "ready" as const,
            page: {
              items: labPages.data?.pages.flatMap((page) => page.items) ?? [],
              nextCursor: labPages.data?.pages.at(-1)?.nextCursor ?? null,
            },
          };
  const ready = session !== null && view.status === "ready";
  const labs = ready ? filterLabs(view.page.items, query, availability, now) : [];
  const morePending = labPages.isFetchingNextPage;
  const moreError = labPages.isFetchNextPageError
    ? "Could not load the next page. Try loading more again."
    : null;
  const loadMore = () => labPages.fetchNextPage();
  const tabs = ["All labs", "Open", "Upcoming", "Closed"];
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!auth.ready || auth.closing || me.isPending) {
    return <LoadingState>Checking your workspace.</LoadingState>;
  }
  if (me.isError && !(me.error instanceof ApiProblem && me.error.status === 401)) {
    return (
      <LiveReadError
        title="Labs unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
        headingLevel={2}
      />
    );
  }
  if (session !== null && isReadAccessError(labPages.error)) {
    return <LiveReadError title="Labs unavailable" error={labPages.error} headingLevel={2} />;
  }

  const filtersActive = query.trim() !== "" || availability !== "All labs";
  const hasMore = ready && view.page.nextCursor !== null;

  return (
    <section className="catalog" aria-labelledby="catalog-heading">
      <header className="catalog-heading">
        <h2 id="catalog-heading">
          {role === "admin" ? "All labs" : role === "ta" ? "Class labs" : "Your labs"}
        </h2>
        {role === "ta" && classId !== "" ? (
          <Link className="primary-action" href={`/live/classes/${classId}/labs/new`}>
            Create lab <Icon name="arrow" size={17} />
          </Link>
        ) : null}
        {session !== null ? (
          <Link className="secondary-action" href="/live/classes">
            {role === "admin" ? "Browse classes" : role === "ta" ? "Open classes" : "View classes"}
          </Link>
        ) : null}
      </header>

      {session === null ? (
        <div className="catalog-empty">
          <h3>Sign in to browse your labs</h3>
          <p>Labs are visible to enrolled class members.</p>
          <Link href="/live" className="primary-action">
            Sign in to your workspace <Icon name="arrow" size={17} />
          </Link>
        </div>
      ) : (
        <>
          <div className="catalog-filters">
            <label className="catalog-filter">
              Search labs
              <span className="search-field">
                <Icon name="search" size={18} />
                <input
                  type="search"
                  placeholder="Title or lab ID"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </span>
            </label>
            <label className="catalog-filter">
              Class
              <select
                aria-label="Filter by class"
                value={classId}
                disabled={classes.length === 0}
                onChange={(event) => setSelectedClass(event.target.value)}
              >
                {classes.length === 0 ? <option value="">No classes available</option> : null}
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="catalog-tabs" role="group" aria-label="Filter labs by availability">
            {tabs.map((tab) => (
              <button
                type="button"
                key={tab}
                aria-pressed={availability === tab}
                className={availability === tab ? "is-selected" : ""}
                onClick={() => setAvailability(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
          {classes.length === 0 ? (
            <div className="catalog-empty">
              <h3>No classes available</h3>
              <p>
                {role === "student"
                  ? "Your labs will appear here once you join a class."
                  : "Class labs will appear here when classes are available."}
              </p>
            </div>
          ) : view.status === "error" ? (
            <LiveReadError
              title="Labs unavailable"
              error={labPages.error}
              retry={() => setReload((value) => value + 1)}
              pending={labPages.isFetching}
              headingLevel={3}
            />
          ) : view.status === "loading" ? (
            <LoadingState className="catalog-empty">Loading your labs…</LoadingState>
          ) : (
            <>
              <div className="catalog-results">
                <p role="status">
                  {filtersActive
                    ? `${labs.length} of ${view.page.items.length} loaded labs match`
                    : `${labs.length} ${labs.length === 1 ? "lab" : "labs"}${hasMore ? " loaded" : ""}`}
                </p>
                {filtersActive ? (
                  <button
                    type="button"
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
              {labs.length === 0 ? (
                <div className="catalog-empty">
                  <h3>
                    {view.page.items.length > 0
                      ? "No matching labs."
                      : "No labs in this class yet."}
                  </h3>
                  <p>
                    {view.page.items.length > 0
                      ? hasMore
                        ? "More labs are available. Load the next page or change your filters."
                        : "Change your search or availability filter."
                      : role === "ta"
                        ? "Create the first lab to schedule work for this class."
                        : "Labs will appear here when available."}
                  </p>
                </div>
              ) : (
                <DataRegion label="Class labs" className="table-region catalog-table-region">
                  <table className="data-table catalog-table" aria-label="Class labs">
                    <thead>
                      <tr>
                        <th scope="col">Lab</th>
                        <th scope="col">Availability</th>
                        <th scope="col">Deadline</th>
                        <th scope="col">Revision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {labs.map((lab) => {
                        const state = labAvailability(lab, now);
                        return (
                          <tr key={lab.id}>
                            <td data-label="Lab">
                              <Link href={`/live/labs/${encodeURIComponent(lab.id)}`}>
                                {lab.title}
                                <Icon name="arrow" size={16} />
                              </Link>
                            </td>
                            <td data-label="Availability">
                              <StatusCue
                                tone={
                                  state === "Open"
                                    ? "ok"
                                    : state === "Upcoming"
                                      ? "warn"
                                      : "neutral"
                                }
                              >
                                {state}
                              </StatusCue>
                            </td>
                            <td data-label="Deadline">
                              <time dateTime={lab.deadline}>{formatTimestamp(lab.deadline)}</time>
                            </td>
                            <td data-label="Revision">{lab.revision}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </DataRegion>
              )}
              {moreError !== null ? (
                <Feedback tone="error" announce="assertive">
                  {moreError}
                </Feedback>
              ) : null}
              {hasMore ? (
                <div className="catalog-pagination">
                  <LoadMore
                    disabled={morePending}
                    pending={morePending}
                    onClick={() => void loadMore()}
                    label="Load more labs"
                    pendingLabel="Loading…"
                  />
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}
