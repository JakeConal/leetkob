"use client";

import { PageLoading, RecoveryPanel } from "../ui/recovery";

import { Feedback } from "../ui/feedback";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { FormEvent } from "react";

import { ActionButton, ActionLink } from "../ui/actions";
import { InputField } from "../ui/fields";
import { ApiConnectionError, ApiProblem, ContractError } from "../../lib/live/api";
import {
  readOperationsAlerts,
  readOperationsMetrics,
  readOperationsTrace,
} from "../../lib/live/operations-api";
import {
  defaultOperationsFilters,
  isOperationsId,
  operationsWindows,
  validateOperationsFilters,
} from "../../lib/live/operations-paths";
import type { OperationsFilters } from "../../lib/live/operations-paths";
import { traceRefreshInterval } from "../../lib/live/operations-trace";
import { useLiveSession } from "./live-shell";
import { AlertsOverview, MetricsOverview } from "./operations-metrics";
import { SubmissionTelemetry } from "./operations-trace";
import styles from "./operations.module.css";

const queryOptions = { retry: false, gcTime: 0 } as const;
const refreshIntervalMs = 15_000;

function accessError(error: unknown): error is ApiProblem {
  return error instanceof ApiProblem && (error.status === 401 || error.status === 403);
}

function ReadError({
  error,
  retry,
  pending = false,
}: {
  readonly error: unknown;
  readonly retry?: () => void;
  readonly pending?: boolean;
}) {
  let message = "Monitoring data is temporarily unavailable.";
  if (error instanceof ApiProblem && error.status === 404)
    message = "No telemetry was found for this ID.";
  if (error instanceof ApiProblem && error.status === 400)
    message = "The API rejected this ID or time range.";
  if (error instanceof ApiConnectionError) message = "Could not reach the monitoring API.";
  if (error instanceof ContractError) message = "The monitoring API returned an invalid response.";
  return (
    <Feedback as="div" tone="error">
      <p role="alert">{message}</p>
      {retry ? (
        <ActionButton
          type="button"
          variant="secondary"
          className={styles["action"]}
          onClick={retry}
          pending={pending}
        >
          {pending ? "Refreshing…" : "Retry"}
        </ActionButton>
      ) : null}
    </Feedback>
  );
}

function MetricFilters({
  draft,
  onChange,
  onApply,
}: {
  readonly draft: OperationsFilters;
  readonly onChange: (filters: OperationsFilters) => void;
  readonly onApply: (filters: OperationsFilters) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filters = { ...draft, labId: draft.labId.trim().toLowerCase() };
    const problem = validateOperationsFilters(filters, Date.now());
    setError(problem);
    if (problem === null) onApply(filters);
  }

  function change(filters: OperationsFilters) {
    setError(null);
    onChange(filters);
  }

  return (
    <form className={styles["filterForm"]} onSubmit={apply}>
      <label>
        Time window
        <select
          value={draft.window}
          onChange={(event) =>
            change({
              ...draft,
              window: event.target.value as OperationsFilters["window"],
            })
          }
        >
          {Object.entries(operationsWindows).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Lab ID <span className={styles["muted"]}>(optional)</span>
        <input
          value={draft.labId}
          placeholder="All labs"
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change({ ...draft, labId: event.target.value })}
        />
      </label>
      {draft.window === "custom" ? (
        <div className={styles["dateFields"]}>
          <label>
            Start (UTC)
            <input
              type="datetime-local"
              step="0.001"
              value={draft.from}
              onChange={(event) => change({ ...draft, from: event.target.value })}
              required
            />
          </label>
          <label>
            End (UTC)
            <input
              type="datetime-local"
              step="0.001"
              value={draft.to}
              onChange={(event) => change({ ...draft, to: event.target.value })}
              required
            />
          </label>
        </div>
      ) : null}
      <ActionButton type="submit" className={styles["action"]}>
        Apply filters
      </ActionButton>
      {error ? (
        <Feedback tone="error" announce="assertive" className={styles["formError"]}>
          {error}
        </Feedback>
      ) : null}
    </form>
  );
}

export function OperationsDashboard() {
  const session = useLiveSession();
  if (!session.ready || session.closing) {
    return <PageLoading>Checking monitoring access.</PageLoading>;
  }
  return <OperationsScope key={session.cacheScope} scope={session.cacheScope} />;
}

function OperationsScope({ scope }: { readonly scope: number }) {
  const [draftFilters, setDraftFilters] = useState(defaultOperationsFilters);
  const [filters, setFilters] = useState(defaultOperationsFilters);
  const [draftId, setDraftId] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const metricsHeading = useRef<HTMLHeadingElement>(null);
  const metrics = useQuery({
    queryKey: ["operations", scope, "metrics", filters],
    queryFn: ({ signal }) => readOperationsMetrics(filters, signal),
    refetchInterval: (query) => (accessError(query.state.error) ? false : refreshIntervalMs),
    ...queryOptions,
  });
  const alerts = useQuery({
    queryKey: ["operations", scope, "alerts"],
    queryFn: ({ signal }) => readOperationsAlerts(signal),
    refetchInterval: (query) => (accessError(query.state.error) ? false : refreshIntervalMs),
    ...queryOptions,
  });
  const trace = useQuery({
    queryKey: ["operations", scope, "submission", submissionId],
    queryFn: ({ signal }) => readOperationsTrace(submissionId, signal),
    enabled: submissionId !== "" && !accessError(metrics.error) && !accessError(alerts.error),
    refetchInterval: (query) =>
      query.state.error
        ? false
        : traceRefreshInterval(query.state.data, query.state.dataUpdateCount),
    refetchOnWindowFocus: false,
    ...queryOptions,
  });

  const denied = [metrics.error, alerts.error, trace.error].find(accessError);
  if (denied) {
    return (
      <RecoveryPanel
        headingLevel={2}
        variant="inline"
        title={denied.status === 401 ? "Sign in to monitor LeeTKOB" : "Observer access required"}
        detail="Use the dedicated observer account to view operational data."
        actions={denied.status === 401 ? <ActionLink href="/live">Sign in</ActionLink> : null}
      />
    );
  }
  if (!metrics.data && !alerts.data) {
    if (metrics.isPending || alerts.isPending)
      return <PageLoading>Checking monitoring access.</PageLoading>;
    return (
      <ReadError
        error={metrics.error}
        retry={() => {
          void metrics.refetch();
          void alerts.refetch();
        }}
      />
    );
  }

  function applyFilters(next: OperationsFilters) {
    setDraftFilters(next);
    setFilters(next);
    if (
      next.window === filters.window &&
      next.labId === filters.labId &&
      next.from === filters.from &&
      next.to === filters.to
    )
      void metrics.refetch();
  }

  function viewAlertWindow(from: string, to: string) {
    applyFilters({
      window: "custom",
      labId: "",
      from: new Date(from).toISOString().slice(0, -1),
      to: new Date(to).toISOString().slice(0, -1),
    });
    metricsHeading.current?.focus();
    metricsHeading.current?.scrollIntoView({ block: "start" });
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = draftId.trim().toLowerCase();
    if (!isOperationsId(id)) {
      setLookupError("Enter a complete submission ID.");
      return;
    }
    setLookupError(null);
    setDraftId(id);
    if (id === submissionId) void trace.refetch();
    else setSubmissionId(id);
  }

  return (
    <>
      <nav className={styles["sectionIndex"]} aria-label="Operations sections">
        <a href="#operations-metrics">Metrics</a>
        <a href="#operations-submission">Submission lookup</a>
        <a href="#operations-alerts">SLO and alerts</a>
      </nav>
      <section className={styles["section"]} aria-labelledby="operations-metrics">
        <div className={styles["sectionHeader"]}>
          <h2 id="operations-metrics" ref={metricsHeading} tabIndex={-1}>
            Service metrics
          </h2>
          <ActionButton
            type="button"
            variant="secondary"
            className={styles["action"]}
            disabled={metrics.isFetching}
            onClick={() => void metrics.refetch()}
          >
            {metrics.isFetching ? "Refreshing…" : "Refresh metrics"}
          </ActionButton>
        </div>
        <MetricFilters draft={draftFilters} onChange={setDraftFilters} onApply={applyFilters} />
        {metrics.isError ? (
          <ReadError error={metrics.error} />
        ) : metrics.data ? (
          <MetricsOverview metrics={metrics.data} />
        ) : (
          <p role="status">Loading metrics…</p>
        )}
      </section>
      <section className={styles["section"]} aria-labelledby="operations-submission">
        <h2 id="operations-submission">Submission lookup</h2>
        <form className={styles["lookupForm"]} onSubmit={search}>
          <InputField
            id="operations-submission-id"
            label="Submission ID"
            fieldClassName={styles["lookupField"]}
            value={draftId}
            required
            maxLength={64}
            spellCheck={false}
            autoComplete="off"
            error={lookupError ?? undefined}
            onChange={(event) => {
              setDraftId(event.target.value);
              setLookupError(null);
            }}
          />
          <ActionButton type="submit" className={styles["action"]}>
            {submissionId && draftId === submissionId ? "Refresh trace" : "Find submission"}
          </ActionButton>
        </form>
        {submissionId ? (
          trace.isPending ? (
            <p role="status">Loading submission trace…</p>
          ) : trace.isError ? (
            <ReadError error={trace.error} />
          ) : trace.data ? (
            <SubmissionTelemetry trace={trace.data} />
          ) : null
        ) : (
          <p className={styles["muted"]}>
            Enter a submission ID to open its trace and structured logs.
          </p>
        )}
      </section>
      <section className={styles["section"]} aria-labelledby="operations-alerts">
        <h2 id="operations-alerts">SLO and alerts</h2>
        <p className={styles["muted"]}>Evaluated across all labs.</p>
        {alerts.isError ? (
          <ReadError
            error={alerts.error}
            retry={() => void alerts.refetch()}
            pending={alerts.isFetching}
          />
        ) : alerts.data ? (
          <AlertsOverview alerts={alerts.data} onViewWindow={viewAlertWindow} />
        ) : (
          <p role="status">Loading alert history…</p>
        )}
      </section>
    </>
  );
}
