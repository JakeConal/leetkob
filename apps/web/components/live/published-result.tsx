"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect } from "react";

import { ApiProblem, getCurrentUser, isGradeNotFound, readMyGrade } from "../../lib/live/api";
import type { MyGrade } from "../../lib/live/api";
import { LiveError, LiveNotFound } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";

void React;

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

export function PublishedResult({ labId }: { readonly labId: string }) {
  const session = useLiveSession();
  const router = useRouter();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const grade = useQuery({
    queryKey: ["live", "grade", "me", session.cacheScope, labId],
    queryFn: ({ signal }) => readMyGrade(labId, signal),
    enabled: me.data?.user.role === "student",
    ...queryOptions,
    refetchOnWindowFocus: true,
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
  if (grade.isPending || grade.isFetching)
    return <p className="live-loading">Loading published result…</p>;
  if (isGradeNotFound(grade.error)) return <PublishedResultView labId={labId} grade={null} />;
  if (grade.isError) return <LiveError error={grade.error} />;
  if (!grade.data) return null;
  return <PublishedResultView labId={labId} grade={grade.data} />;
}

export function PublishedResultView({
  labId,
  grade,
}: {
  readonly labId: string;
  readonly grade: MyGrade | null;
}) {
  if (grade === null) {
    return (
      <section className="live-page" aria-labelledby="result-heading">
        <header className="live-page-head">
          <div className="live-heading-group">
            <h1 id="result-heading">Published result</h1>
            <p className="live-muted">Your grade for this lab</p>
          </div>
          <a className="live-button live-button-secondary" href={`/live/labs/${labId}`}>
            Back to lab
          </a>
        </header>
        <section className="live-panel live-result-empty" aria-labelledby="pending-heading">
          <h2 id="pending-heading">No published grade yet</h2>
          <p>
            Your grade and confirmed deductions appear only after the assigned teaching assistant
            publishes this lab. Nothing is deducted before publication.
          </p>
        </section>
      </section>
    );
  }

  return (
    <section className="live-page" aria-labelledby="result-heading">
      <header className="live-page-head">
        <div className="live-heading-group">
          <h1 id="result-heading">Published result</h1>
          <p className="live-muted">Your grade for this lab</p>
        </div>
        <a className="live-button live-button-secondary" href={`/live/labs/${labId}`}>
          Back to lab
        </a>
      </header>
      <section className="live-panel live-result-summary" aria-labelledby="grade-heading">
        <div className="published-grade">
          <h2 id="grade-heading" className="live-label">
            Final grade
          </h2>
          <p className="live-result-grade">
            <strong>{grade.grade}</strong>
            <span>/ 10</span>
          </p>
        </div>
        <dl className="live-facts">
          <div>
            <dt>Formula grade</dt>
            <dd>{grade.formulaGrade}</dd>
          </div>
          <div>
            <dt>Confirmed deductions</dt>
            <dd>{grade.deductions.length}</dd>
          </div>
        </dl>
      </section>
      <section className="live-panel published-deductions" aria-labelledby="deductions-heading">
        <h2 id="deductions-heading">Confirmed deductions</h2>
        {grade.deductions.length === 0 ? (
          <p>No confirmed deductions.</p>
        ) : (
          <div className="live-table-wrap">
            <table className="live-table live-table--stack">
              <caption>Only deductions confirmed by a teaching assistant are listed.</caption>
              <thead>
                <tr>
                  <th scope="col">Constraint</th>
                  <th scope="col">Reason</th>
                  <th scope="col" className="live-num">
                    Deduction
                  </th>
                </tr>
              </thead>
              <tbody>
                {grade.deductions.map((deduction, index) => (
                  <tr key={`${deduction.constraintId}-${index}`}>
                    <th scope="row" data-label="Constraint">
                      <code>{deduction.constraintId}</code>
                    </th>
                    <td data-label="Reason">{deduction.reason || "No reason recorded."}</td>
                    <td data-label="Deduction" className="live-num">
                      −{deduction.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
