import type { ReactNode } from "react";

import { ActionButton } from "../ui/actions";
import type { OperationsAlerts, OperationsMetrics } from "../../lib/live/operations-api";
import {
  formatCount,
  formatDuration,
  formatPercentage,
  formatSpend,
  OperationsFact,
  OperationsStatus,
  Timestamp,
} from "./operations-values";
import styles from "./operations.module.css";

function MetricGroup({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className={styles["metricGroup"]}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function QueueMetric({
  label,
  queue,
}: {
  readonly label: string;
  readonly queue: OperationsMetrics["queue"]["judge"];
}) {
  return (
    <div className={styles["queueItem"]}>
      <h4>{label}</h4>
      <dl className={styles["detailFacts"]}>
        <OperationsFact label="Depth">{formatCount(queue.depth)} jobs</OperationsFact>
        <OperationsFact label="Oldest job">
          {queue.oldestAgeSeconds === null ? "—" : formatDuration(queue.oldestAgeSeconds, "s")}
        </OperationsFact>
        <OperationsFact label="Last drained">
          {queue.drainedAt ? (
            <Timestamp value={queue.drainedAt} />
          ) : queue.depth > 0 ? (
            "Queue active"
          ) : (
            "No drain recorded"
          )}
        </OperationsFact>
      </dl>
    </div>
  );
}

export function MetricsOverview({ metrics }: { readonly metrics: OperationsMetrics }) {
  const { requests, queue, judge, model, findings, labId, from, to, observedAt } = metrics;
  const cap = model.capMicros;
  const charge = model.chargedMicros;
  return (
    <>
      <dl className={styles["snapshot"]}>
        <OperationsFact label="Scope">{labId ? <code>{labId}</code> : "All labs"}</OperationsFact>
        <OperationsFact label="Window">
          <Timestamp value={from} /> to <Timestamp value={to} />
        </OperationsFact>
        <OperationsFact label="Observed">
          <Timestamp value={observedAt} />
        </OperationsFact>
      </dl>
      <div className={styles["metricGrid"]}>
        <MetricGroup title="HTTP traffic">
          <p className={styles["figure"]}>
            {requests.ratePerSecond > 0 && requests.ratePerSecond < 0.01
              ? "<0.01"
              : formatCount(requests.ratePerSecond)}{" "}
            <span>requests/s</span>
          </p>
          <dl className={styles["facts"]}>
            <OperationsFact label="Total requests">{formatCount(requests.count)}</OperationsFact>
            <OperationsFact label="Client errors (4xx)">
              {formatCount(requests.clientErrors)}
            </OperationsFact>
            <OperationsFact label="Server errors (5xx)">
              {formatCount(requests.serverErrors)}
            </OperationsFact>
          </dl>
        </MetricGroup>
        <MetricGroup title="Live queues">
          <p className={styles["muted"]}>At the observation time</p>
          <QueueMetric label="Judge" queue={queue.judge} />
          <QueueMetric label="Checker" queue={queue.check} />
        </MetricGroup>
        <MetricGroup title="Judge duration">
          <p className={styles["figure"]}>
            {formatDuration(judge.p95Ms, "ms")} <span>p95</span>
          </p>
          <dl className={styles["facts"]}>
            <OperationsFact label="p50">{formatDuration(judge.p50Ms, "ms")}</OperationsFact>
            <OperationsFact label="Measured runs">{formatCount(judge.count)}</OperationsFact>
          </dl>
        </MetricGroup>
        <MetricGroup title="Model calls">
          <p className={styles["figure"]}>
            {formatCount(model.calls)} <span>calls</span>
          </p>
          <dl className={styles["facts"]}>
            <OperationsFact label="Distinct submissions">
              {formatCount(model.submissions)}
            </OperationsFact>
            <OperationsFact label="Errors (including timeouts)">
              {formatCount(model.errors)}
            </OperationsFact>
            <OperationsFact label="Timeouts">{formatCount(model.timeouts)}</OperationsFact>
            <OperationsFact label="p50 latency">{formatDuration(model.p50Ms, "ms")}</OperationsFact>
            <OperationsFact label="p95 latency">{formatDuration(model.p95Ms, "ms")}</OperationsFact>
          </dl>
        </MetricGroup>
        <MetricGroup title="Checker findings">
          <p className={styles["figure"]}>
            {formatPercentage(findings.unsureShare)} <span>unsure</span>
          </p>
          <dl className={styles["facts"]}>
            <OperationsFact label="Unsure findings">{formatCount(findings.unsure)}</OperationsFact>
            <OperationsFact label="Total findings">{formatCount(findings.total)}</OperationsFact>
            <OperationsFact label="Submissions blocked by cap">
              {formatCount(model.capBlockedSubmissions)}
            </OperationsFact>
          </dl>
        </MetricGroup>
        <MetricGroup title="Model budget">
          <p className={styles["figure"]}>
            {formatSpend(model.costMicros)} <span>settled in window</span>
          </p>
          <dl className={styles["facts"]}>
            <OperationsFact label="Open reservations">
              {formatSpend(model.reservedMicros)} / {formatCount(model.pendingReservations)}
            </OperationsFact>
            <OperationsFact label="Held for calls with unknown cost">
              {formatSpend(model.unknownCostMicros)} / {formatCount(model.unknownCostReservations)}
            </OperationsFact>
          </dl>
          {cap !== null ? (
            <div className={styles["budget"]}>
              <p>
                <strong>{formatSpend(model.settledToDateMicros)}</strong> settled against a{" "}
                <strong>{formatSpend(cap)}</strong> lab cap
              </p>
              {cap > 0 ? (
                <meter aria-hidden="true" min={0} max={cap} value={Math.min(cap, charge)} />
              ) : null}
              <p className={styles["muted"]}>
                {formatSpend(charge)} used to date, including budget holds.
              </p>
            </div>
          ) : (
            <p className={styles["muted"]}>
              {labId
                ? "No configured cap was found for this lab ID."
                : "Filter by lab ID to see its configured cap."}
            </p>
          )}
        </MetricGroup>
      </div>
    </>
  );
}

export function AlertsOverview({
  alerts,
  onViewWindow,
}: {
  readonly alerts: OperationsAlerts;
  readonly onViewWindow: (from: string, to: string) => void;
}) {
  const { slo, history } = alerts;
  return (
    <>
      <div className={styles["objective"]}>
        <OperationsStatus
          tone={slo.state === "healthy" ? "success" : slo.state === "firing" ? "danger" : "neutral"}
        >
          {slo.state === "healthy"
            ? "Meeting target"
            : slo.state === "firing"
              ? "Alert firing"
              : "Insufficient data"}
        </OperationsStatus>
        <p>
          At least <strong>{formatPercentage(slo.target)}</strong> of accepted submissions get a
          judge result within <strong>{slo.thresholdSeconds} seconds</strong> in each{" "}
          {slo.windowMinutes}-minute evaluation window.
        </p>
        <p className={styles["muted"]}>
          The window ends {slo.thresholdSeconds} seconds before evaluation. Infrastructure failures
          and missing judge results count as late.
        </p>
        <dl className={styles["detailFacts"]}>
          <OperationsFact label="On time">
            {formatPercentage(slo.ratio)} ({formatCount(slo.good)} / {formatCount(slo.total)})
          </OperationsFact>
          {slo.windowStart && slo.windowEnd ? (
            <OperationsFact label="Evaluation window">
              <Timestamp value={slo.windowStart} /> to <Timestamp value={slo.windowEnd} />
            </OperationsFact>
          ) : null}
          {slo.evaluatedAt ? (
            <OperationsFact label="Last evaluated">
              <Timestamp value={slo.evaluatedAt} />
            </OperationsFact>
          ) : null}
        </dl>
      </div>
      <h3>Alert history</h3>
      {history.length === 0 ? (
        <p className={styles["muted"]}>No alerts have fired.</p>
      ) : (
        <ul className={styles["records"]}>
          {history.map((alert) => (
            <li key={alert.id}>
              <div className={styles["recordHeading"]}>
                <strong>
                  Fired <Timestamp value={alert.firedAt} />
                </strong>
                <OperationsStatus tone={alert.resolvedAt === null ? "danger" : "success"}>
                  {alert.resolvedAt === null ? "Firing" : "Resolved"}
                </OperationsStatus>
              </div>
              <dl className={styles["detailFacts"]}>
                <OperationsFact label="Alert ID">
                  <code>{alert.id}</code>
                </OperationsFact>
                <OperationsFact label="On time">
                  {formatPercentage(alert.ratio)} ({formatCount(alert.good)} /{" "}
                  {formatCount(alert.total)})
                </OperationsFact>
                <OperationsFact label="Evaluation window">
                  <Timestamp value={alert.windowStart} /> to <Timestamp value={alert.windowEnd} />
                </OperationsFact>
                {alert.resolvedAt ? (
                  <OperationsFact label="Resolved">
                    <Timestamp value={alert.resolvedAt} />
                  </OperationsFact>
                ) : null}
              </dl>
              <ActionButton
                variant="secondary"
                className={styles["action"]}
                type="button"
                onClick={() => onViewWindow(alert.windowStart, alert.windowEnd)}
              >
                View metrics for this window
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
