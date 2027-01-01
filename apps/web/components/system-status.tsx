"use client";

import { Feedback } from "./ui/feedback";
import { ActionButton } from "./ui/actions";
import { Panel, StatusCue, LoadingState } from "./ui/surfaces";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { fetchHealth } from "../lib/health";

const STATE_TONE = {
  ready: "ok",
  loading: "warn",
  error: "bad",
} as const;

function StatusRow({
  detail,
  label,
  state = "ready",
}: Readonly<{
  detail: string;
  label: string;
  state?: "error" | "loading" | "ready";
}>) {
  return (
    <li>
      <strong>{label}</strong>
      <StatusCue tone={STATE_TONE[state]}>{detail}</StatusCue>
    </li>
  );
}

export function SystemStatus() {
  const health = useQuery({
    queryKey: ["api-health"],
    queryFn: () => fetchHealth(),
    refetchInterval: 60_000,
  });

  let apiState: "error" | "loading" | "ready" = "ready";
  let apiDetail = "Connected";
  if (health.isPending) {
    apiState = "loading";
    apiDetail = "Checking";
  } else if (health.isError) {
    apiState = "error";
    apiDetail = "Unavailable";
  }

  let problemDetails: ReactNode = <p className="live-muted">No system problems detected.</p>;
  if (health.isPending) {
    problemDetails = <LoadingState>Checking system status…</LoadingState>;
  } else if (health.isError) {
    problemDetails = (
      <div className="live-stack-sm">
        <Feedback tone="error" announce="assertive">
          Failed to connect to API.
        </Feedback>
        <ActionButton
          variant="secondary"
          compact
          pending={health.isFetching}
          onClick={() => void health.refetch()}
        >
          {health.isFetching ? "Checking." : "Retry"}
        </ActionButton>
      </div>
    );
  }

  return (
    <Panel as="aside" className="live-checks" aria-labelledby="system-checks-heading">
      <h2 id="system-checks-heading">System checks</h2>
      <ul aria-live="polite">
        <StatusRow label="API status" detail={apiDetail} state={apiState} />
        <StatusRow label="Contract tests" detail="Configured" />
        <StatusRow label="Identity verification" detail="Signed claims" />
      </ul>
      <section aria-labelledby="problem-heading">
        <h3 id="problem-heading">Problem details</h3>
        {problemDetails}
      </section>
    </Panel>
  );
}
