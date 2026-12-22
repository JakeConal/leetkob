import type { OperationsTrace } from "./operations-api";

// Retries and status reads have their own HTTP roots. Prefer the trace that
// actually leased the judge job, even when a replay was recorded first.
export function summarizeTrace(trace: OperationsTrace) {
  const primaryId =
    trace.spans.find((span) => span.name === "judge.queue")?.traceId ??
    trace.logs.find((log) => log.event === "http.request" && log.method === "POST")?.traceId ??
    trace.spans[0]?.traceId;
  const spans = trace.spans.filter((span) => span.traceId === primaryId);
  const ids = new Set(spans.map((span) => span.spanId));
  const missingParents = spans.some(
    (span) => span.parentSpanId !== null && !ids.has(span.parentSpanId),
  );
  const verdict = spans.findLast(
    (span) => span.name === "judge.store" && span.status === "ok",
  )?.verdict;
  const stored = spans.some((span) => span.name === "check.store" && span.status === "ok");
  const calls = spans.filter((span) => span.name === "model.call");
  return {
    primaryId,
    verdict,
    stored,
    missingParents,
    calls: calls.length,
    timeouts: calls.filter((span) => span.status === "timeout").length,
    offline: spans.some((span) => span.name === "model.offline"),
    blocked: spans.some((span) => span.name === "model.budget" && span.status === "rejected"),
  };
}

// Stop after a bounded number of reads even if an old or incomplete trace
// never acquires a terminal span. Manual refresh remains available.
export function traceRefreshInterval(trace: OperationsTrace | undefined, reads: number) {
  if (!trace || reads >= 30) return false;
  const { verdict, stored, missingParents } = summarizeTrace(trace);
  if (missingParents || !verdict || (verdict === "AC" && !stored)) return 3000;
  return false;
}
