"use client";

import { PageLoading } from "../ui/recovery";

import { LoadMore } from "../ui/pagination";
import { EmptyState, LoadingState } from "../ui/surfaces";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  ApiProblem,
  deadlineHasPassed,
  getCurrentUser,
  listLabs,
  readLabReadiness,
} from "../../lib/live/api";
import { ActionButton, ActionLink } from "../ui/actions";
import { SelectField } from "../ui/fields";
import type { ClassSummary, LabSummary, User } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";
import { livePublicationGate } from "../../lib/live/view-rules";
import { isReadAccessError, LiveError, LiveReadError, SignInRecovery } from "./live-status";
import { useLiveSession } from "./live-shell";
import { PublishControl, PublishGate } from "./publish-control";

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

export function ReleaseResults() {
  const session = useLiveSession();
  const enabled = session.ready && !session.closing;
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled,
    ...queryOptions,
  });
  if (!session.ready) return <PageLoading>Loading session…</PageLoading>;
  if (!enabled || (me.error instanceof ApiProblem && me.error.status === 401)) {
    return (
      <SignInRecovery
        title="Release results"
        detail="Sign in to manage or view lab results."
        action="Sign in"
      />
    );
  }
  if (me.isPending) return <PageLoading>Loading your classes…</PageLoading>;
  if (me.isError)
    return (
      <LiveReadError
        title="Release results unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
      />
    );
  if (me.data.classes.length === 0)
    return (
      <EmptyState>
        {me.data.user.role === "admin"
          ? "No classes are available."
          : "No classes are assigned to this account."}
      </EmptyState>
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
  const accessDenied = isReadAccessError(labs.error);
  const items = accessDenied ? [] : (labs.data?.pages.flatMap((page) => page.items) ?? []);
  const lab = items.find((item) => item.id === selectedLab) ?? items[0];

  return (
    <>
      {user.role === "admin" ? (
        <p className="live-callout">
          Administrator view · read-only. Only the assigned teaching assistant can publish results.
        </p>
      ) : null}
      <fieldset className="live-release-selectors">
        <legend>Select a lab</legend>
        <SelectField
          id="release-class"
          label="Class"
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
        </SelectField>
        <SelectField
          id="release-lab"
          label="Lab"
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
        </SelectField>
      </fieldset>
      {labs.isPending ? <LoadingState>Loading labs…</LoadingState> : null}
      {accessDenied ? (
        <LiveReadError title="Labs unavailable" error={labs.error} headingLevel={2} />
      ) : labs.isError ? (
        <>
          <LiveError error={labs.error} />
          <ActionButton onClick={() => void labs.refetch()}>Retry labs</ActionButton>
        </>
      ) : null}
      {!labs.isPending && !labs.isError && lab === undefined ? (
        <EmptyState>No labs in this class yet.</EmptyState>
      ) : null}
      {labs.hasNextPage && !accessDenied ? (
        <LoadMore
          onClick={() => void labs.fetchNextPage()}
          disabled={labs.isFetchingNextPage}
          pending={labs.isFetchingNextPage}
          label="Load more labs"
          pendingLabel="Loading…"
        />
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
            <ActionLink variant="secondary" href={`/live/labs/${lab.id}`}>
              Open lab
            </ActionLink>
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
              <ActionLink href={`/live/labs/${lab.id}/result`}>View my result</ActionLink>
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
    queryFn: ({ signal }) => readLabReadiness(lab.id, signal),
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
        <ActionLink variant="secondary" href={`/live/labs/${lab.id}/reviews`}>
          Open review queue
        </ActionLink>
        <ActionButton
          variant="secondary"
          disabled={readiness.isFetching}
          onClick={() => void readiness.refetch()}
        >
          {readiness.isFetching ? "Checking readiness…" : "Refresh readiness"}
        </ActionButton>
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
        Readiness covers the whole lab. A TA must resolve every violation, unsure finding, and pass
        selected for review, then explicitly publish. The server checks readiness again at
        publication.
      </p>
    </>
  );
}
