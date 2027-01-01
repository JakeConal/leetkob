"use client";

import { PageLoading } from "../ui/recovery";
import { LoadingState } from "../ui/surfaces";

import { useQuery } from "@tanstack/react-query";

import { ContractError, getCurrentUser, readSubmission } from "../../lib/live/api";
import { submissionPollInterval, submissionStatusKey } from "../../lib/live/submission-polling";
import { projectStudentStatus } from "../../lib/live/view-rules";
import { useReplaceNotFound } from "./live-feedback";
import { LiveNotFound, LiveReadError } from "./live-status";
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
  const Loading = embedded ? LoadingState : PageLoading;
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
  if (!session.ready || session.closing) return <Loading>Loading…</Loading>;
  if (me.isPending) return <Loading>Checking your role…</Loading>;
  if (me.isError)
    return (
      <LiveReadError
        title="Submission status unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
        headingLevel={embedded ? 2 : 1}
      />
    );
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
  if (submission.isPending) return <Loading>Loading submission status…</Loading>;
  const reconnecting =
    submission.isError && submissionPollInterval(submission.data, submission.error) !== false;
  if (submission.isError && !reconnecting)
    return (
      <LiveReadError
        title="Submission status unavailable"
        error={submission.error}
        retry={() => void submission.refetch()}
        pending={submission.isFetching}
        headingLevel={embedded ? 2 : 1}
      />
    );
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
