import { ContractError, liveFetch } from "./api";
import {
  isOperationsId,
  operationsApiPathTemplates,
  operationsMetricsPath,
  operationsSubmissionPath,
} from "./operations-paths";
import type { OperationsFilters } from "./operations-paths";

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ContractError();
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) throw new ContractError();
  return value;
}

function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new ContractError();
  return value;
}

function count(value: unknown): number {
  const result = number(value);
  if (!Number.isSafeInteger(result)) throw new ContractError();
  return result;
}

function ratio(value: unknown): number {
  const result = number(value);
  if (result > 1) throw new ContractError();
  return result;
}

function timestamp(value: unknown): string {
  const result = text(value);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(result) ||
    !Number.isFinite(Date.parse(result))
  )
    throw new ContractError();
  return result;
}

function id(value: unknown): string {
  const result = text(value);
  if (!isOperationsId(result)) throw new ContractError();
  return result.toLowerCase();
}

function choice<const T extends string>(value: unknown, choices: readonly T[]): T {
  const selected = choices.find((item) => item === value);
  if (selected === undefined) throw new ContractError();
  return selected;
}

function nullable<T>(value: unknown, read: (value: unknown) => T): T | null {
  return value === null ? null : read(value);
}

function optional<T>(value: unknown, read: (value: unknown) => T): T | undefined {
  return value === undefined ? undefined : read(value);
}

function list<T>(value: unknown, read: (value: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ContractError();
  return value.map(read);
}

function queueMetrics(value: unknown) {
  const row = record(value);
  return {
    depth: count(row["depth"]),
    oldestAgeSeconds: nullable(row["oldestAgeSeconds"], number),
    drainedAt: nullable(row["drainedAt"], timestamp),
  };
}

export function parseOperationsMetrics(value: unknown) {
  const body = record(value);
  const requests = record(body["requests"]);
  const queue = record(body["queue"]);
  const judge = record(body["judge"]);
  const model = record(body["model"]);
  const findings = record(body["findings"]);
  return {
    from: timestamp(body["from"]),
    to: timestamp(body["to"]),
    observedAt: timestamp(body["observedAt"]),
    labId: nullable(body["labId"], id),
    requests: {
      count: count(requests["count"]),
      ratePerSecond: number(requests["ratePerSecond"]),
      clientErrors: count(requests["clientErrors"]),
      serverErrors: count(requests["serverErrors"]),
    },
    queue: {
      judge: queueMetrics(queue["judge"]),
      check: queueMetrics(queue["check"]),
    },
    judge: {
      count: count(judge["count"]),
      p50Ms: nullable(judge["p50Ms"], number),
      p95Ms: nullable(judge["p95Ms"], number),
    },
    model: {
      calls: count(model["calls"]),
      submissions: count(model["submissions"]),
      errors: count(model["errors"]),
      timeouts: count(model["timeouts"]),
      capBlockedSubmissions: count(model["capBlockedSubmissions"]),
      p50Ms: nullable(model["p50Ms"], number),
      p95Ms: nullable(model["p95Ms"], number),
      costMicros: count(model["costMicros"]),
      reservedMicros: count(model["reservedMicros"]),
      pendingReservations: count(model["pendingReservations"]),
      unknownCostMicros: count(model["unknownCostMicros"]),
      unknownCostReservations: count(model["unknownCostReservations"]),
      settledToDateMicros: count(model["settledToDateMicros"]),
      chargedMicros: count(model["chargedMicros"]),
      capMicros: nullable(model["capMicros"], count),
    },
    findings: {
      total: count(findings["total"]),
      unsure: count(findings["unsure"]),
      unsureShare: nullable(findings["unsureShare"], ratio),
    },
  };
}

const stages = [
  "http.request",
  "judge.queue",
  "judge.sandbox",
  "judge.store",
  "check.queue",
  "check.run",
  "check.analyzer",
  "check.hard_rules",
  "model.call",
  "model.budget",
  "model.offline",
  "check.store",
] as const;

const statuses = ["ok", "error", "timeout", "cancelled", "stale", "rejected"] as const;
const services = ["api", "worker"] as const;
const verdicts = ["AC", "WA", "TLE", "CE", "RE", "MLE"] as const;

function parseSpan(value: unknown) {
  const row = record(value);
  return {
    traceId: id(row["traceId"]),
    spanId: id(row["spanId"]),
    parentSpanId: nullable(row["parentSpanId"], id),
    service: choice(row["service"], services),
    name: choice(row["name"], stages),
    startedAt: timestamp(row["startedAt"]),
    endedAt: timestamp(row["endedAt"]),
    durationMs: number(row["durationMs"]),
    status: choice(row["status"], statuses),
    attempt: nullable(row["attempt"], count),
    modelAttempt: optional(row["modelAttempt"], count),
    verdict: optional(row["verdict"], (value) => choice(value, verdicts)),
    model: optional(row["model"], text),
    inputTokens: optional(row["inputTokens"], count),
    outputTokens: optional(row["outputTokens"], count),
    costMicros: optional(row["costMicros"], count),
  };
}

function parseLog(value: unknown) {
  const row = record(value);
  return {
    time: timestamp(row["time"]),
    level: choice(row["level"], ["info", "warn", "error"]),
    service: choice(row["service"], services),
    submissionId: id(row["submissionId"]),
    traceId: id(row["traceId"]),
    event: choice(row["event"], stages),
    status: choice(row["status"], statuses),
    attempt: nullable(row["attempt"], count),
    httpStatus: optional(row["httpStatus"], count),
    method: optional(row["method"], text),
    route: optional(row["route"], text),
    modelAttempt: optional(row["modelAttempt"], count),
  };
}

export function parseOperationsTrace(value: unknown) {
  const body = record(value);
  const submissionId = id(body["submissionId"]);
  const logs = list(body["logs"], parseLog);
  const spans = list(body["spans"], parseSpan);
  const spanIds = new Set(spans.map((span) => span.spanId));
  const traceIds = new Set(spans.map((span) => span.traceId));
  if (
    spanIds.size !== spans.length ||
    logs.some((entry) => entry.submissionId !== submissionId || !traceIds.has(entry.traceId))
  ) {
    throw new ContractError();
  }
  return { submissionId, logs, spans };
}

function parseAlertEvent(value: unknown) {
  const row = record(value);
  return {
    id: count(row["id"]),
    firedAt: timestamp(row["firedAt"]),
    resolvedAt: nullable(row["resolvedAt"], timestamp),
    windowStart: timestamp(row["windowStart"]),
    windowEnd: timestamp(row["windowEnd"]),
    total: count(row["total"]),
    good: count(row["good"]),
    ratio: ratio(row["ratio"]),
  };
}

export function parseOperationsAlerts(value: unknown) {
  const body = record(value);
  const slo = record(body["slo"]);
  return {
    slo: {
      state: choice(slo["state"], ["no-data", "healthy", "firing"]),
      target: ratio(slo["target"]),
      thresholdSeconds: number(slo["thresholdSeconds"]),
      windowMinutes: number(slo["windowMinutes"]),
      windowStart: nullable(slo["windowStart"], timestamp),
      windowEnd: nullable(slo["windowEnd"], timestamp),
      evaluatedAt: nullable(slo["evaluatedAt"], timestamp),
      total: count(slo["total"]),
      good: count(slo["good"]),
      ratio: nullable(slo["ratio"], ratio),
    },
    history: list(body["history"], parseAlertEvent),
  };
}

export type OperationsMetrics = ReturnType<typeof parseOperationsMetrics>;
export type OperationsTrace = ReturnType<typeof parseOperationsTrace>;
export type OperationsSpan = OperationsTrace["spans"][number];
export type OperationsAlerts = ReturnType<typeof parseOperationsAlerts>;

export async function readOperationsMetrics(filters: OperationsFilters, signal: AbortSignal) {
  const path = operationsMetricsPath(filters, Date.now());
  return parseOperationsMetrics(await liveFetch({ method: "GET", path, expect: 200, signal }));
}

export async function readOperationsTrace(submissionId: string, signal: AbortSignal) {
  const path = operationsSubmissionPath(submissionId);
  const trace = parseOperationsTrace(await liveFetch({ method: "GET", path, expect: 200, signal }));
  if (trace.submissionId !== submissionId) throw new ContractError();
  return trace;
}

export async function readOperationsAlerts(signal: AbortSignal) {
  const path = operationsApiPathTemplates.alerts;
  return parseOperationsAlerts(await liveFetch({ method: "GET", path, expect: 200, signal }));
}
