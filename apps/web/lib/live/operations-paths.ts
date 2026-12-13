import { fillLivePath } from "./paths";

export const operationsApiPathTemplates = {
  metrics: "/v2/operations/metrics",
  submission: "/v2/operations/submissions/{submissionId}",
  alerts: "/v2/operations/alerts",
} as const;

export const operationsWindows = {
  "15m": "Last 15 minutes",
  "1h": "Last hour",
  "24h": "Last 24 hours",
  custom: "Custom range (UTC)",
} as const;

export interface OperationsFilters {
  readonly window: keyof typeof operationsWindows;
  readonly labId: string;
  readonly from: string;
  readonly to: string;
}

export const defaultOperationsFilters: OperationsFilters = {
  window: "1h",
  labId: "",
  from: "",
  to: "",
};

const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;

export function isOperationsId(value: string): boolean {
  return /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
}

function parseOperationsDate(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value)) {
    return NaN;
  }
  const time = Date.parse(`${value}Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value) ? time : NaN;
}

export function validateOperationsFilters(filters: OperationsFilters, now: number): string | null {
  if (filters.labId && !isOperationsId(filters.labId)) return "Enter a complete lab ID.";
  if (filters.window !== "custom") return null;

  const from = parseOperationsDate(filters.from);
  const to = parseOperationsDate(filters.to);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return "Enter both UTC dates.";
  if (from >= to) return "The end must be after the start.";
  if (to > now) return "The end cannot be in the future.";
  if (to - from > 7 * dayMs) return "Choose a range of seven days or less.";
  return null;
}

export function operationsMetricsPath(filters: OperationsFilters, now: number): string {
  const params = new URLSearchParams();
  if (filters.labId) params.set("labId", filters.labId);
  switch (filters.window) {
    case "15m":
      params.set("from", new Date(now - 15 * minuteMs).toISOString());
      break;
    case "24h":
      params.set("from", new Date(now - dayMs).toISOString());
      break;
    case "custom":
      params.set("from", new Date(parseOperationsDate(filters.from)).toISOString());
      params.set("to", new Date(parseOperationsDate(filters.to)).toISOString());
      break;
  }
  const query = params.toString();
  return query
    ? `${operationsApiPathTemplates.metrics}?${query}`
    : operationsApiPathTemplates.metrics;
}

export function operationsSubmissionPath(submissionId: string): string {
  return fillLivePath(operationsApiPathTemplates.submission, { submissionId });
}
