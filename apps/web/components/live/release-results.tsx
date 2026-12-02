"use client";

import Link from "next/link";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  ApiProblem,
  deadlineHasPassed,
  getCurrentUser,
  listLabs,
  listReviews,
} from "../../lib/live/api";
import type { ClassSummary, LabSummary, User } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";
import { livePublicationGate } from "../../lib/live/view-rules";
import { LiveError } from "./live-status";
import { useLiveSession } from "./live-shell";
import { PublishControl, PublishGate } from "./publish-control";

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

function SignInRequired() {
  return (
    <div className="live-empty">
      <p>Sign in to manage or view lab results.</p>
      <Link className="live-button" href="/live">
        Sign in
      </Link>
    </div>
  );
}

export function ReleaseResults() {
  const session = useLiveSession();
  const enabled = session.ready && !session.closing && session.csrfToken !== null;
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled,
    ...queryOptions,
  });
  if (!session.ready)
    return (
      <p className="live-loading" role="status">
        Loading session…
      </p>
    );
  if (!enabled || (me.error instanceof ApiProblem && me.error.status === 401)) {
    return <SignInRequired />;
  }
  if (me.isPending)
    return (
      <p className="live-loading" role="status">
        Loading your classes…
      </p>
    );
  if (me.isError)
    return (
      <>
        <LiveError error={me.error} />
        <button className="live-button" onClick={() => void me.refetch()}>
          Retry
        </button>
      </>
    );
  if (me.data.classes.length === 0)
    return (
      <p className="live-empty">
        {me.data.user.role === "admin"
          ? "No classes are available."
          : "No classes are assigned to this account."}
      </p>
    );
  return (
    <ReleaseCatalog
      key={`${session.cacheScope}:${me.data.user.id}:${me.data.user.role}`}
      user={me.data.user}
      classes={me.data.classes}
      scope={session.cacheScope}
    />
  );
}

function ReleaseCatalog({
  user,
  classes,
  scope,
}: {
  readonly user: User;
  readonly classes: readonly ClassSummary[];
  readonly scope: number;
}) {
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedLab, setSelectedLab] = useState("");
  const classId = classes.find((item) => item.id === selectedClass)?.id ?? classes[0]?.id ?? "";
  const labs = useInfiniteQuery({
    queryKey: ["live", "release-labs", scope, user.id, classId],
    queryFn: ({ pageParam }) => listLabs(classId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    ...queryOptions,
  });
  const items = labs.data?.pages.flatMap((page) => page.items) ?? [];
  const lab = items.find((item) => item.id === selectedLab) ?? items[0];

  return (
    <>
      {user.role === "admin" ? (
        <p className="live-hint">
          Administrator view · read-only. Only the assigned teaching assistant can publish results.
        </p>
      ) : null}
      <div className="live-release-selectors">
        <div className="live-field">
          <label htmlFor="release-class">Class</label>
          <select
            id="release-class"
            value={classId}
            onChange={(event) => {
              setSelectedClass(event.target.value);
              setSelectedLab("");
            }}
          >
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="live-field">
          <label htmlFor="release-lab">Lab</label>
          <select
            id="release-lab"
            value={lab?.id ?? ""}
            disabled={labs.isPending || labs.isError || items.length === 0}
            onChange={(event) => setSelectedLab(event.target.value)}
          >
            {items.length === 0 ? (
              <option value="">Choose a lab</option>
            ) : (
              items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))
            )}
          </select>
        </div>
      </div>
      {labs.isPending ? (
        <p className="live-loading" role="status">
          Loading labs…
        </p>
      ) : null}
      {labs.isError ? (
        <>
          <LiveError error={labs.error} />
          <button className="live-button" onClick={() => void labs.refetch()}>
            Retry labs
          </button>
        </>
      ) : null}
      {!labs.isPending && !labs.isError && lab === undefined ? (
        <p className="live-empty">No labs in this class yet.</p>
      ) : null}
      {labs.hasNextPage ? (
        <button
          className="live-button live-button-secondary"
          disabled={labs.isFetchingNextPage}
          onClick={() => void labs.fetchNextPage()}
        >
          {labs.isFetchingNextPage ? "Loading…" : "Load more labs"}
        </button>
      ) : null}
      {lab !== undefined && !labs.isError ? (
        <section key={lab.id} className="live-release-lab" aria-labelledby="selected-lab-heading">
          <header className="live-page-head">
            <div className="live-heading-group">
              <h2 id="selected-lab-heading">{lab.title}</h2>
              <p className="live-muted">
                Submission deadline:{" "}
                <time dateTime={lab.deadline}>{formatDateTime(lab.deadline)}</time>
              </p>
            </div>
            <Link className="live-button live-button-secondary" href={`/live/labs/${lab.id}`}>
              Open lab
            </Link>
          </header>
          {user.role === "ta" || user.role === "admin" ? (
            <LabReadiness
              lab={lab}
              scope={scope}
              userId={user.id}
              readOnly={user.role === "admin"}
            />
          ) : (
            <div className="live-empty">
              <p>
                Your final grade and confirmed deductions appear only after your TA releases
                results.
              </p>
              <Link className="live-button" href={`/live/labs/${lab.id}/result`}>
                View my result
              </Link>
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}

function LabReadiness({
  lab,
  scope,
  userId,
  readOnly,
}: {
  readonly lab: LabSummary;
  readonly scope: number;
  readonly userId: string;
  readonly readOnly: boolean;
}) {
  const [now, setNow] = useState(0);
  const readiness = useQuery({
    queryKey: ["live", "reviews", lab.id, "release-readiness", scope, userId],
    queryFn: async () => {
      const queue = await listReviews(lab.id, null);
      // Counts cover the whole lab, not just this page. Do not keep private
      // source/evidence in the release screen's cache or render queue items here.
      return { reviewPending: queue.reviewPending, processingPending: queue.processingPending };
    },
    ...queryOptions,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <div className="live-release-actions">
        <Link className="live-button live-button-secondary" href={`/live/labs/${lab.id}/reviews`}>
          Open review queue
        </Link>
        <button
          className="live-button live-button-secondary"
          disabled={readiness.isFetching}
          onClick={() => void readiness.refetch()}
        >
          {readiness.isFetching ? "Checking readiness…" : "Refresh readiness"}
        </button>
      </div>
      {readOnly ? (
        readiness.isPending ? (
          <PublishGate loading readOnly />
        ) : readiness.isError || readiness.data === undefined ? (
          <LiveError error={readiness.error} />
        ) : (
          <PublishGate
            readOnly
            gate={livePublicationGate({
              reviewPending: readiness.data.reviewPending,
              processingPending: readiness.data.processingPending || readiness.isFetching,
              deadlinePassed: now === 0 ? null : deadlineHasPassed(lab.deadline, now),
            })}
          />
        )
      ) : readiness.isPending ? (
        <PublishControl loading />
      ) : readiness.data === undefined ? (
        <LiveError error={readiness.error} />
      ) : (
        <PublishControl
          labId={lab.id}
          reviewPending={readiness.data.reviewPending}
          processingPending={readiness.data.processingPending}
          deadlinePassed={now === 0 ? null : deadlineHasPassed(lab.deadline, now)}
          refreshing={readiness.isFetching}
          readinessError={readiness.isError ? readiness.error : null}
        />
      )}
      <p className="live-muted">
        Every violation, unsure finding, and server-selected pass sample needs a TA decision. An
        empty queue page is not proof of readiness. The server rechecks all conditions when
        publishing; reviewing findings never releases grades automatically.
      </p>
    </>
  );
}
