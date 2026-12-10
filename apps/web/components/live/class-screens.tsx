"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { ApiProblem, getCurrentUser, listClasses, listLabs } from "../../lib/live/api";
import { useReplaceNotFound } from "./live-feedback";
import { LiveError, LiveNotFound } from "./live-status";
import { formatDateTime } from "../../lib/live/format";
import { useLiveSession } from "./live-shell";
import { Icon } from "../icon";
import styles from "./class-enrollment.module.css";

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

function useRedirectSignedOut(error: unknown) {
  const router = useRouter();
  const signedOut = error instanceof ApiProblem && error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace("/live");
  }, [router, signedOut]);
  return signedOut;
}

export function ClassList() {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const classes = useInfiniteQuery({
    queryKey: ["live", "classes", session.cacheScope],
    queryFn: ({ pageParam }) => listClasses(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page, _pages, _last, cursors) =>
      cursors.includes(page.nextCursor) ? null : page.nextCursor,
    enabled: session.ready && !session.closing && me.isSuccess,
    ...queryOptions,
  });
  const signedOut = useRedirectSignedOut(me.error ?? classes.error);
  const notFound = useReplaceNotFound(classes.error);

  if (!session.ready || session.closing) return <p className="live-loading">Loading…</p>;
  if (me.isPending) return <p className="live-loading">Checking your role…</p>;
  if (signedOut) return <p className="live-muted">Sign in required.</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (!me.data) return null;
  const role = me.data.user.role;
  if (notFound) return <LiveNotFound />;
  if (classes.isPending) return <p className="live-loading">Loading classes…</p>;
  if (classes.isError && !classes.isFetchNextPageError) return <LiveError error={classes.error} />;
  if (!classes.data) return null;
  const classItems = classes.data.pages.flatMap((page) => page.items);

  return (
    <section className={`live-page ${styles["classList"]}`} aria-labelledby="classes-heading">
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className={styles["context"]}>{me.data.user.displayName}</p>
          <h1 id="classes-heading">Classes</h1>
          <p className="live-muted">
            {role === "admin"
              ? "all classes · read-only"
              : role === "ta"
                ? "classes you teach"
                : "classes you are enrolled in"}
          </p>
        </div>
        {classItems.length > 0 ? (
          <p className={styles["total"]}>
            <strong>{classItems.length}</strong> {classItems.length === 1 ? "class" : "classes"}
          </p>
        ) : null}
      </header>
      {classItems.length === 0 ? (
        <p className="live-empty">
          {role === "admin"
            ? "No classes exist yet."
            : role === "ta"
              ? "No classes are assigned to this account yet. An administrator assigns TA access."
              : "You haven’t joined a class yet. Open the invitation in your email to join."}
        </p>
      ) : (
        <>
          <ul className="live-panel live-rows">
            {classItems.map((item) => (
              <li key={item.id}>
                <Link className="live-row-link" href={`/live/classes/${item.id}`}>
                  <span className="live-class-identity">
                    <span className="live-class-icon">
                      <Icon name="classes" size={22} />
                    </span>
                    <strong>{item.name}</strong>
                  </span>
                  <span className="live-row-action">
                    <span>View labs</span>
                    <Icon name="arrow" size={18} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {classes.isFetchNextPageError ? <LiveError error={classes.error} /> : null}
          {classes.hasNextPage ? (
            <button
              className="live-button live-button-secondary"
              type="button"
              disabled={classes.isFetchingNextPage}
              onClick={() => void classes.fetchNextPage()}
            >
              {classes.isFetchingNextPage ? "Loading…" : "Load more classes"}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

export function ClassLabs({ classId }: { readonly classId: string }) {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const labs = useInfiniteQuery({
    queryKey: ["live", "labs", classId, session.cacheScope],
    queryFn: ({ pageParam, signal }) => listLabs(classId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page, _pages, _last, cursors) =>
      cursors.includes(page.nextCursor) ? null : page.nextCursor,
    enabled: session.ready && !session.closing && me.isSuccess,
    ...queryOptions,
  });
  const signedOut = useRedirectSignedOut(me.error ?? labs.error);
  const notFound = useReplaceNotFound(labs.error);

  if (!session.ready || session.closing) return <p className="live-loading">Loading…</p>;
  if (me.isPending) return <p className="live-loading">Checking your role…</p>;
  if (signedOut) return <p className="live-muted">Sign in required.</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (!me.data) return null;

  const role = me.data.user.role;
  if (notFound) return <LiveNotFound />;
  if (labs.isPending) return <p className="live-loading">Loading labs…</p>;
  if (labs.isError && !labs.isFetchNextPageError) return <LiveError error={labs.error} />;
  if (!labs.data) return null;
  const labItems = labs.data.pages.flatMap((page) => page.items);
  const isTa = role === "ta";
  const isStaff = isTa || role === "admin";
  const now = Date.now();
  return (
    <section className={`live-page ${styles["classLabs"]}`} aria-labelledby="labs-heading">
      <nav className="live-crumbs" aria-label="Breadcrumb">
        <Link href="/live/classes">Classes</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Labs</span>
      </nav>
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className={styles["context"]}>
            {me.data.classes.find((item) => item.id === classId)?.name ?? "Class workspace"}
          </p>
          <h1 id="labs-heading">Labs</h1>
          <p className="live-muted">
            {role === "admin"
              ? "Administrator view · inspect labs and review evidence without changing them."
              : isTa
                ? "Teaching view · manage labs and review submissions."
                : "Student view · open a lab to see its instructions and deadline."}
          </p>
        </div>
        {isStaff ? (
          <div className="live-release-actions">
            {isTa ? (
              <Link className="live-button" href={`/live/classes/${classId}/labs/new`}>
                Create lab
              </Link>
            ) : null}
            <Link
              className="live-button live-button-secondary"
              href={`/live/classes/${classId}/invitations`}
            >
              {isTa ? "Invite students" : "View invitations"}
            </Link>
          </div>
        ) : null}
      </header>
      {labItems.length === 0 ? (
        <p className="live-empty">
          {isTa
            ? "No labs yet. Create a lab to add it to this class."
            : "No labs are available yet."}
        </p>
      ) : (
        <>
          <div className={`live-panel live-table-wrap ${styles["records"]}`}>
            <table className="live-table live-table--stack">
              <thead>
                <tr>
                  <th scope="col">Lab</th>
                  <th scope="col">Opens</th>
                  <th scope="col">Deadline</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="live-num">
                    Revision
                  </th>
                  {isStaff ? (
                    <th scope="col">
                      <span className="live-visually-hidden">Actions</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {labItems.map((lab) => {
                  const closed = Date.parse(lab.deadline) <= now;
                  const upcoming = Date.parse(lab.opensAt) > now;
                  const status = closed ? "Closed" : upcoming ? "Not open yet" : "Open";
                  return (
                    <tr key={lab.id}>
                      <th scope="row" data-label="Lab">
                        <Link className="live-strong-link" href={`/live/labs/${lab.id}`}>
                          {lab.title}
                        </Link>
                      </th>
                      <td data-label="Opens">
                        <time dateTime={lab.opensAt}>{formatDateTime(lab.opensAt)}</time>
                      </td>
                      <td data-label="Deadline">
                        <time dateTime={lab.deadline}>{formatDateTime(lab.deadline)}</time>
                      </td>
                      <td data-label="Status">
                        <span
                          className={`live-status ${closed ? "" : upcoming ? "live-status--warn" : "live-status--ok"}`}
                        >
                          {status}
                        </span>
                      </td>
                      <td data-label="Revision" className="live-num">
                        {lab.revision}
                      </td>
                      {isStaff ? (
                        <td className="live-cell-action">
                          <Link
                            className="live-button live-button-secondary live-button-sm"
                            href={`/live/labs/${lab.id}/reviews`}
                          >
                            Review
                          </Link>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {labs.isFetchNextPageError ? <LiveError error={labs.error} /> : null}
          {labs.hasNextPage ? (
            <button
              className="live-button live-button-secondary"
              type="button"
              disabled={labs.isFetchingNextPage}
              onClick={() => void labs.fetchNextPage()}
            >
              {labs.isFetchingNextPage ? "Loading…" : "Load more labs"}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
