import type { OperationsSpan, OperationsTrace } from "../../lib/live/operations-api";
import { summarizeTrace } from "../../lib/live/operations-trace";
import {
  formatCount,
  formatDuration,
  formatSpend,
  OperationsFact,
  OperationsStatus,
  Timestamp,
} from "./operations-values";
import styles from "./operations.module.css";

const stageLabels: Record<OperationsSpan["name"], string> = {
  "http.request": "HTTP request",
  "judge.queue": "Judge queue",
  "judge.sandbox": "Sandbox judge",
  "judge.store": "Store judge result",
  "check.queue": "Checker queue",
  "check.run": "Checker run",
  "check.analyzer": "Static analysis",
  "check.hard_rules": "Hard rules",
  "model.call": "Model call",
  "model.budget": "Model budget",
  "model.offline": "Offline model decision",
  "check.store": "Store checker verdict",
};

const statusLabels: Record<OperationsSpan["status"], string> = {
  ok: "OK",
  error: "Error",
  timeout: "Timeout",
  cancelled: "Cancelled",
  stale: "Stale",
  rejected: "Rejected",
};

function SpanStatus({ status }: { readonly status: OperationsSpan["status"] }) {
  const tone =
    status === "ok" ? "success" : status === "error" || status === "timeout" ? "danger" : "warning";
  return <OperationsStatus tone={tone}>{statusLabels[status]}</OperationsStatus>;
}

function traceTrees(spans: OperationsSpan[]) {
  const traces = new Map<string, OperationsSpan[]>();
  for (const span of spans) {
    const trace = traces.get(span.traceId);
    if (trace) trace.push(span);
    else traces.set(span.traceId, [span]);
  }

  return Array.from(traces, ([traceId, trace]) => {
    trace.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    const children = new Map<string | null, OperationsSpan[]>();
    const ids = new Set(trace.map((span) => span.spanId));
    for (const span of trace) {
      const parent = span.parentSpanId && ids.has(span.parentSpanId) ? span.parentSpanId : null;
      const siblings = children.get(parent);
      if (siblings) siblings.push(span);
      else children.set(parent, [span]);
    }

    const ordered: { span: OperationsSpan; depth: number }[] = [];
    const visited = new Set<string>();
    function visit(span: OperationsSpan, depth: number) {
      if (visited.has(span.spanId)) return;
      visited.add(span.spanId);
      ordered.push({ span, depth });
      for (const child of children.get(span.spanId) ?? []) visit(child, depth + 1);
    }
    for (const root of children.get(null) ?? []) visit(root, 0);
    for (const span of trace) visit(span, 0);

    let start = Number.POSITIVE_INFINITY;
    let end = Number.NEGATIVE_INFINITY;
    for (const span of trace) {
      start = Math.min(start, Date.parse(span.startedAt));
      end = Math.max(end, Date.parse(span.endedAt));
    }
    return { traceId, ordered, start, width: Math.max(end - start, 1) };
  });
}

function SpanRow({
  span,
  depth,
  start,
  width,
}: {
  readonly span: OperationsSpan;
  readonly depth: number;
  readonly start: number;
  readonly width: number;
}) {
  const offset = (100 * (Date.parse(span.startedAt) - start)) / width;
  const elapsed = Date.parse(span.endedAt) - Date.parse(span.startedAt);
  const duration = (100 * Math.max(elapsed, 0)) / width;
  return (
    <li>
      <details>
        <summary style={{ paddingInlineStart: `${Math.min(depth, 4) * 10 + 8}px` }}>
          <span className={styles["spanName"]}>
            <span>{stageLabels[span.name]}</span>
            {span.name === "model.call" && span.modelAttempt !== undefined
              ? ` · attempt ${span.modelAttempt}`
              : null}
          </span>
          <span className={styles["waterfall"]} aria-hidden="true">
            <span
              data-failed={span.status !== "ok"}
              style={{
                insetInlineStart: `${Math.min(offset, 100)}%`,
                width: `${Math.min(duration, 100)}%`,
              }}
            />
          </span>
          <span className={styles["spanDuration"]}>{formatDuration(span.durationMs, "ms")}</span>
          <SpanStatus status={span.status} />
        </summary>
        <dl className={styles["spanDetails"]}>
          <OperationsFact label="Service">{span.service}</OperationsFact>
          <OperationsFact label="Started">
            <Timestamp value={span.startedAt} />
          </OperationsFact>
          <OperationsFact label="Ended">
            <Timestamp value={span.endedAt} />
          </OperationsFact>
          <OperationsFact label="Span ID">
            <code>{span.spanId}</code>
          </OperationsFact>
          <OperationsFact label="Parent span">
            {span.parentSpanId === null ? "Root" : <code>{span.parentSpanId}</code>}
          </OperationsFact>
          {span.attempt === null ? null : (
            <OperationsFact label="Job attempt">{span.attempt}</OperationsFact>
          )}
          {span.modelAttempt === undefined ? null : (
            <OperationsFact label="Model attempt">{span.modelAttempt}</OperationsFact>
          )}
          {span.model === undefined ? null : (
            <OperationsFact label="Model">{span.model}</OperationsFact>
          )}
          {span.inputTokens === undefined ? null : (
            <OperationsFact label="Input tokens">{formatCount(span.inputTokens)}</OperationsFact>
          )}
          {span.outputTokens === undefined ? null : (
            <OperationsFact label="Output tokens">{formatCount(span.outputTokens)}</OperationsFact>
          )}
          {span.costMicros === undefined ? null : (
            <OperationsFact label="Cost">{formatSpend(span.costMicros)}</OperationsFact>
          )}
          {span.verdict === undefined ? null : (
            <OperationsFact label="Verdict">{span.verdict}</OperationsFact>
          )}
        </dl>
      </details>
    </li>
  );
}

export function SubmissionTelemetry({ trace }: { readonly trace: OperationsTrace }) {
  const traces = traceTrees(trace.spans);
  const { primaryId, verdict, stored, missingParents, calls, timeouts, offline, blocked } =
    summarizeTrace(trace);
  const primaryTrace = traces.find((item) => item.traceId === primaryId);
  const relatedTraces = traces.filter((item) => item !== primaryTrace);
  return (
    <div className={styles["telemetry"]}>
      <p className={styles["muted"]} role="status">
        <code>{trace.submissionId}</code> · {formatCount(trace.spans.length)} spans ·{" "}
        {formatCount(trace.logs.length)} log entries
      </p>
      <section aria-labelledby="operations-trace-heading">
        <h3 id="operations-trace-heading">Trace</h3>
        {traces.length === 0 ? (
          <p className={styles["muted"]}>No trace spans have been recorded.</p>
        ) : null}
        {primaryTrace ? (
          <>
            <dl className={styles["snapshot"]} aria-label="Primary trace summary">
              <OperationsFact label="Stored judge result">
                {verdict ?? "Not recorded"}
              </OperationsFact>
              <OperationsFact label="Checker verdict">
                {stored ? "Stored" : verdict && verdict !== "AC" ? "Not required" : "Not recorded"}
              </OperationsFact>
              <OperationsFact label="Recorded model calls">
                {formatCount(calls)} · {formatCount(timeouts)} timed out
              </OperationsFact>
            </dl>
            {offline ? (
              <p className={styles["muted"]}>Offline decisions are excluded from the call count.</p>
            ) : null}
            {blocked ? (
              <p className={styles["muted"]}>The budget blocked a model attempt before dispatch.</p>
            ) : null}
            {missingParents ? (
              <p role="status">Some parent spans are missing. Refresh the trace to check again.</p>
            ) : null}
            <TraceGroup trace={primaryTrace} />
          </>
        ) : null}
        {relatedTraces.length > 0 ? (
          <details className={styles["relatedTraces"]}>
            <summary>Related traces ({relatedTraces.length})</summary>
            {relatedTraces.map((item) => (
              <TraceGroup key={item.traceId} trace={item} />
            ))}
          </details>
        ) : null}
      </section>
      <section aria-labelledby="operations-log-heading">
        <h3 id="operations-log-heading">Structured logs</h3>
        {trace.logs.length === 0 ? (
          <p className={styles["muted"]}>No log entries have been recorded.</p>
        ) : (
          <ol className={styles["records"]}>
            {trace.logs.map((entry, index) => (
              <li key={`${entry.traceId}:${entry.event}:${entry.time}:${index}`}>
                <div className={styles["recordHeading"]}>
                  <Timestamp value={entry.time} />
                  <OperationsStatus
                    tone={
                      entry.level === "error"
                        ? "danger"
                        : entry.level === "warn"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {entry.level}
                  </OperationsStatus>
                  <strong>{entry.service}</strong>
                  <code>{entry.event}</code>
                </div>
                <dl className={styles["detailFacts"]}>
                  <OperationsFact label="Submission ID">
                    <code>{entry.submissionId}</code>
                  </OperationsFact>
                  <OperationsFact label="Trace ID">
                    <code>{entry.traceId}</code>
                  </OperationsFact>
                  <OperationsFact label="Status">{statusLabels[entry.status]}</OperationsFact>
                  {entry.attempt === null ? null : (
                    <OperationsFact label="Job attempt">{entry.attempt}</OperationsFact>
                  )}
                  {entry.modelAttempt === undefined ? null : (
                    <OperationsFact label="Model attempt">{entry.modelAttempt}</OperationsFact>
                  )}
                  {entry.method && entry.route ? (
                    <OperationsFact label="Request">
                      <code>
                        {entry.method} {entry.route}
                      </code>
                    </OperationsFact>
                  ) : null}
                  {entry.httpStatus === undefined ? null : (
                    <OperationsFact label="HTTP status">{entry.httpStatus}</OperationsFact>
                  )}
                </dl>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function TraceGroup({ trace }: { readonly trace: ReturnType<typeof traceTrees>[number] }) {
  const { traceId, ordered, start, width } = trace;
  return (
    <div className={styles["trace"]}>
      <p>
        Trace ID <code>{traceId}</code>
      </p>
      <ol className={styles["spans"]}>
        {ordered.map(({ span, depth }) => (
          <SpanRow key={span.spanId} span={span} depth={depth} start={start} width={width} />
        ))}
      </ol>
    </div>
  );
}
