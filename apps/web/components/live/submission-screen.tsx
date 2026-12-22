"use client";

import { useQuery } from "@tanstack/react-query";

import { ContractError, getCurrentUser, readSubmission } from "../../lib/live/api";
import { submissionPollInterval, submissionStatusKey } from "../../lib/live/submission-polling";
import { projectStudentStatus } from "../../lib/live/view-rules";
import { useReplaceNotFound } from "./live-feedback";
import { LiveError, LiveNotFound } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";
import { StudentSubmissionStatus } from "./student-submission-status";

export function SubmissionScreen({
  submissionId,
  labId,
  embedded = false,
}: {
  readonly submissionId: string;
  readonly labId?: string;
  readonly embedded?: boolean;
}) {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const submission = useQuery({
    queryKey: submissionStatusKey(submissionId, session.cacheScope),
    queryFn: async ({ signal }) => {
      const result = await readSubmission(submissionId, signal);
      try {
        const status = projectStudentStatus(result);
        if (status.id !== submissionId || (labId !== undefined && status.labId !== labId))
          throw new ContractError();
        return status;
      } catch {
        throw new ContractError();
      }
    },
    enabled:
      session.ready &&
      !session.closing &&
      (me.data?.user.role === "student" || me.data?.user.role === "admin"),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: (query) => submissionPollInterval(query.state.data, query.state.error),
  });
  const notFound = useReplaceNotFound(submission.error);
  if (!session.ready || session.closing) return <p className="live-loading">Loading…</p>;
  if (me.isPending) return <p className="live-loading">Checking your role…</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (me.data.user.role !== "student" && me.data.user.role !== "admin") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Submission status"
        detail="Submission verdicts are visible only to the student who submitted them and read-only administrators."
      />
    );
  }
  if (notFound) return <LiveNotFound />;
  if (submission.isPending) return <p className="live-loading">Loading submission status…</p>;
  const reconnecting =
    submission.isError && submissionPollInterval(submission.data, submission.error) !== false;
  if (submission.isError && !reconnecting) return <LiveError error={submission.error} />;
  const refreshStatus = (
    <button
      className="live-button live-button-secondary"
      type="button"
      disabled={submission.isFetching}
      onClick={() => void submission.refetch()}
    >
      Refresh status
    </button>
  );
  return (
    <div className={embedded ? "embedded-submission" : "live-submission-page"}>
      {submission.data ? (
        <StudentSubmissionStatus
          payload={submission.data}
          embedded={embedded}
          administrator={me.data.user.role === "admin"}
          refresh={refreshStatus}
        />
      ) : (
        <header className="live-page-head">
          {embedded ? null : <h1>Submission status</h1>}
          {refreshStatus}
        </header>
      )}
      {reconnecting ? (
        <p className="live-muted" role="status">
          The latest judge status is temporarily unavailable. Retrying automatically.
        </p>
      ) : null}
    </div>
  );
}
