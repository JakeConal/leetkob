"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { ApiProblem, ContractError, getCurrentUser, isGradeNotFound } from "../../lib/live/api";
import { myGradeDetailKey, readMyGradeDetail } from "../../lib/live/appeals";
import { formatDateTime } from "../../lib/live/format";
import { AdjustmentDetails } from "./appeal-details";
import { LiveError, LiveNotFound } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";
import { StudentAppeals } from "./student-appeals";
import { PublishedResultView } from "./published-result-view";

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

export function PublishedResult({ labId }: { readonly labId: string }) {
  const session = useLiveSession();
  const router = useRouter();
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const grade = useQuery({
    queryKey: myGradeDetailKey(labId, session.cacheScope, me.data?.user.id ?? ""),
    queryFn: ({ signal }) => readMyGradeDetail(labId, me.data?.user.id ?? "", signal),
    enabled: session.ready && !session.closing && me.data?.user.role === "student",
    ...queryOptions,
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.deductions.some((item) => item.appeal?.status === "pending")
        ? 10_000
        : false,
  });

  const meSignedOut = me.error instanceof ApiProblem && me.error.status === 401;
  const signedOut = grade.error instanceof ApiProblem && grade.error.status === 401;
  const labNotFound =
    grade.error instanceof ApiProblem &&
    grade.error.status === 404 &&
    !isGradeNotFound(grade.error);
  useEffect(() => {
    if (signedOut || meSignedOut) router.replace("/live");
    else if (labNotFound) router.replace("/live/not-found");
  }, [labNotFound, meSignedOut, router, signedOut]);

  if (!session.ready || session.closing) return <p className="live-loading">Loading…</p>;
  if (me.isPending) return <p className="live-loading">Checking your role…</p>;
  if (meSignedOut) return <p className="live-muted">Sign in required.</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (me.data.user.role === "admin") {
    return (
      <section className="live-page" aria-labelledby="admin-result-heading">
        <header className="live-page-head">
          <div className="live-heading-group">
            <p className="live-role-badge">Administrator view</p>
            <h1 id="admin-result-heading">Published result</h1>
            <p className="live-muted">
              Students can view their own final marks and confirmed deductions.
            </p>
          </div>
          <div className="live-release-actions">
            <Link className="live-button" href={`/live/labs/${labId}/reviews`}>
              Open review queue
            </Link>
            <Link className="live-button live-button-secondary" href="/live/classes">
              Back to classes
            </Link>
          </div>
        </header>
      </section>
    );
  }
  if (me.data.user.role !== "student") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Published result"
        detail="Final marks and confirmed deductions are visible only to the student they belong to."
      />
    );
  }
  if (signedOut) return <p className="live-muted">Sign in required.</p>;
  if (labNotFound) return <LiveNotFound />;
  if (grade.isPending) return <p className="live-loading">Loading published result…</p>;
  const refreshResult = (
    <button
      className="live-button live-button-secondary"
      type="button"
      disabled={grade.isFetching}
      onClick={() => void grade.refetch()}
    >
      {grade.isFetching ? "Refreshing…" : "Refresh result"}
    </button>
  );
  if (isGradeNotFound(grade.error)) {
    return <PublishedResultView labId={labId} grade={null} refresh={refreshResult} />;
  }
  if (
    !grade.data ||
    grade.error instanceof ContractError ||
    (grade.error instanceof ApiProblem && grade.error.status === 403)
  ) {
    return (
      <>
        <LiveError error={grade.error} />
        {refreshResult}
      </>
    );
  }
  const detail = grade.data;
  return (
    <PublishedResultView
      labId={labId}
      grade={{
        ...detail,
        deductions: detail.deductions.filter((item) => item.status === "confirmed"),
      }}
      refresh={refreshResult}
      publicationDetails={
        <>
          <div>
            <dt>Published</dt>
            <dd>
              <time dateTime={detail.publishedAt}>{formatDateTime(detail.publishedAt, true)}</time>
            </dd>
          </div>
          <div>
            <dt>Grade version</dt>
            <dd>{detail.gradeVersion}</dd>
          </div>
        </>
      }
    >
      {grade.isError ? <LiveError error={grade.error} /> : null}
      {detail.manualAdjustment ? (
        <section className="live-panel" aria-labelledby="grade-adjustment-heading">
          <h2 id="grade-adjustment-heading">Published grade adjustment</h2>
          <AdjustmentDetails adjustment={detail.manualAdjustment} />
        </section>
      ) : null}
      <StudentAppeals
        key={`${session.cacheScope}:${me.data.user.id}:${labId}`}
        grade={detail}
        studentId={me.data.user.id}
      />
    </PublishedResultView>
  );
}
