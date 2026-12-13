import assert from "node:assert/strict";
import test from "node:test";

import { ContractError } from "../lib/live/api.js";
import { parseOperationsTrace } from "../lib/live/operations-api.js";
import {
  defaultOperationsFilters,
  operationsMetricsPath,
  operationsSubmissionPath,
  validateOperationsFilters,
} from "../lib/live/operations-paths.js";

const submissionId = "57000000-0000-4000-8000-000000000001";
const labId = "1b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";
const traceId = "57000000-0000-4000-8000-000000000002";
const spanId = "57000000-0000-4000-8000-000000000003";
const time = "2026-12-13T08:00:00.123Z";

test("operations filters scope reads with a rolling window or explicit UTC range", () => {
  const now = Date.parse(time);
  const filters = { ...defaultOperationsFilters, labId, window: "15m" } as const;
  assert.equal(validateOperationsFilters(filters, now), null);
  const rolling = new URL(operationsMetricsPath(filters, now), "https://example.test");
  assert.equal(rolling.searchParams.get("labId"), labId);
  assert.equal(rolling.searchParams.get("from"), "2026-12-13T07:45:00.123Z");
  assert.equal(rolling.searchParams.has("to"), false);
  assert.equal(operationsMetricsPath(defaultOperationsFilters, now), "/v2/operations/metrics");

  const custom = {
    ...filters,
    window: "custom",
    from: "2026-12-13T06:00",
    to: "2026-12-13T07:00",
  } as const;
  const absolute = new URL(operationsMetricsPath(custom, now), "https://example.test");
  assert.equal(validateOperationsFilters(custom, now), null);
  assert.equal(absolute.searchParams.get("from"), "2026-12-13T06:00:00.000Z");
  assert.equal(absolute.searchParams.get("to"), "2026-12-13T07:00:00.000Z");
  assert.match(
    validateOperationsFilters({ ...custom, to: "2026-12-13T09:00" }, now) ?? "",
    /future/,
  );
  assert.match(
    validateOperationsFilters({ ...custom, from: "2026-12-01T06:00" }, now) ?? "",
    /seven days/,
  );
  assert.match(validateOperationsFilters({ ...custom, from: custom.to }, now) ?? "", /after/);
  assert.match(
    validateOperationsFilters({ ...custom, labId: "lab-incomplete" }, now) ?? "",
    /lab ID/,
  );
  assert.match(
    validateOperationsFilters({ ...custom, to: "2026-11-31T07:00" }, now) ?? "",
    /UTC dates/,
  );
});

test("submission lookup encodes the ID and keeps only structured telemetry fields", () => {
  assert.equal(
    operationsSubmissionPath(submissionId),
    `/v2/operations/submissions/${submissionId}`,
  );
  assert.equal(
    operationsSubmissionPath("id/with?query"),
    "/v2/operations/submissions/id%2Fwith%3Fquery",
  );
  const span = {
    traceId,
    spanId,
    parentSpanId: null,
    service: "worker",
    name: "model.call",
    startedAt: time,
    endedAt: "2026-12-13T08:00:00.165Z",
    durationMs: 42,
    status: "ok",
    attempt: 1,
    modelAttempt: 2,
    model: "fixture-model",
    inputTokens: 65,
    outputTokens: 14,
    costMicros: 8,
  };
  const log = {
    time,
    level: "info",
    service: "worker",
    submissionId,
    traceId,
    event: "model.call",
    status: "ok",
    attempt: 1,
    modelAttempt: 2,
  };
  const response = parseOperationsTrace({
    submissionId,
    source: "synthetic private source",
    spans: [{ ...span, prompt: "synthetic private prompt" }],
    logs: [{ ...log, studentEmail: "private@example.test" }],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(response)), {
    submissionId,
    spans: [span],
    logs: [log],
  });
  assert.throws(
    () => parseOperationsTrace({ submissionId, spans: [{ ...span, durationMs: -1 }], logs: [] }),
    ContractError,
  );
  assert.throws(
    () =>
      parseOperationsTrace({ submissionId, spans: [], logs: [{ ...log, submissionId: spanId }] }),
    ContractError,
  );
});
