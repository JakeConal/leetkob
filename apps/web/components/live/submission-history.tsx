"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";

import { listSubmissions } from "../../lib/live/api";
import type { SubmissionSummary } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";
import { submissionPollInterval } from "../../lib/live/submission-polling";
import { verdictLabels } from "../../lib/live/view-rules";
import { LiveError } from "./live-status";

export function submissionHistoryKey(labId: string, userId: string, scope: number) {
  return ["live", "submission-history", scope, userId, labId] as const;
}

function Verdict({ item }: { readonly item: SubmissionSummary }) {
  if (item.verdict) {
    return (
      <span
        className={`live-status ${item.verdict === "AC" ? "live-status--ok" : "live-status--bad"}`}
      >
        {verdictLabels[item.verdict]}
      </span>
    );
  }
  if (item.state === "infrastructure-failed") {
    return <span className="live-status live-status--warn">System error</span>;
  }
  return (
    <span className="live-status live-status--info">
      {item.state === "queued" ? "Queued" : "Judging"}
    </span>
  );
}

export function SubmissionHistory({
  labId,
  userId,
  scope,
}: {
  readonly labId: string;
  readonly userId: string;
  readonly scope: number;
}) {
  const history = useInfiniteQuery({
    queryKey: submissionHistoryKey(labId, userId, scope),
    queryFn: ({ pageParam, signal }) => listSubmissions(labId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page, _pages, _last, cursors) =>
      cursors.includes(page.nextCursor) ? null : page.nextCursor,
    refetchInterval: (query) => {
      const active = query.state.data?.pages.some((page) =>
        page.items.some((item) => item.state === "queued" || item.state === "judging"),
      );
      return active || query.state.error
        ? submissionPollInterval(undefined, query.state.error)
        : false;
    },
    retry: false,
    gcTime: 0,
  });
  const rows = history.isSuccess ? history.data.pages.flatMap((page) => page.items) : [];
  return (
    <>
      <div className="panel-heading">
        <h3>Submission history</h3>
      </div>
      {history.isPending ? (
        <p className="live-loading" role="status">
          Loading submissions…
        </p>
      ) : null}
      {history.isError ? <LiveError error={history.error} /> : null}
      {history.isSuccess && rows.length === 0 ? (
        <p className="live-empty">You have not submitted a solution for this lab yet.</p>
      ) : null}
      {rows.length > 0 ? (
        <ul className="lab-history-list" aria-label="Your submissions">
          {rows.map((item) => (
            <li key={item.id}>
              <Link href={`/live/submissions/${encodeURIComponent(item.id)}`}>
                <span className="sr-only">View submission from </span>
                <time dateTime={item.receivedAt}>{formatDateTime(item.receivedAt, true)}</time>
              </Link>
              <Verdict item={item} />
            </li>
          ))}
        </ul>
      ) : null}
      {!history.isPending ? (
        <div className="live-release-actions">
          <button
            type="button"
            className="live-button live-button-secondary"
            disabled={history.isFetching}
            onClick={() => void history.refetch()}
          >
            {history.isRefetching
              ? "Refreshing…"
              : history.isError && rows.length === 0
                ? "Retry"
                : "Refresh history"}
          </button>
          {history.hasNextPage ? (
            <button
              type="button"
              className="live-button live-button-secondary"
              disabled={history.isFetching}
              onClick={() => void history.fetchNextPage()}
            >
              {history.isFetchingNextPage ? "Loading…" : "Load older submissions"}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
