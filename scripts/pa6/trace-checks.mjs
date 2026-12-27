// Validate the worker's own trace, not an unrelated status read or replay.
import { requireState, uuid } from "./api-checks.mjs";

const parents = new Map([
  ["http.request", null],
  ["judge.queue", "http.request"],
  ["judge.sandbox", "judge.queue"],
  ["judge.store", "judge.sandbox"],
  ["check.queue", "judge.store"],
  ["check.run", "check.queue"],
  ["check.analyzer", "check.run"],
  ["check.hard_rules", "check.run"],
  ["check.store", "check.run"],
]);
const modelEvents = new Set(["model.call", "model.offline", "model.budget"]);
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const display = (n) => (count(n) ? n : "unknown");
const isId = (id) => typeof id === "string" && uuid.test(id);

function modelSummary(span) {
  const label =
    span.name + " #" + span.modelAttempt + " · " + span.status + " · " + span.durationMs + " ms";
  if (span.name !== "model.call") return label;
  const name = span.model === "deepseek-flash" ? "deepseek-flash" : "other/unknown";
  return (
    label +
    " · " +
    name +
    " · tokens in/out " +
    display(span.inputTokens) +
    "/" +
    display(span.outputTokens) +
    " · cost µUSD " +
    display(span.costMicros)
  );
}

function verifySpan(span, traceId, logs) {
  const { name, status, service, attempt, modelAttempt } = span;
  const http = name === "http.request";
  requireState(
    isId(span.spanId) &&
      span.traceId === traceId &&
      count(span.durationMs) &&
      (http ? service === "api" : service === "worker" && attempt === 1),
    "Unexpected trace, retry or incomplete worker timing.",
  );
  const matches = logs.filter(
    (l) =>
      l.traceId === traceId &&
      l.event === name &&
      l.service === service &&
      l.status === status &&
      l.attempt === attempt &&
      l.modelAttempt === modelAttempt,
  );
  requireState(
    matches.length === 1 &&
      (!http || (matches[0].method === "POST" && matches[0].httpStatus === 202)),
    "Missing matching log or accepted POST on the worker trace.",
  );
}

export function inspectTrace(id, trace) {
  requireState(
    isId(id) && trace?.submissionId === id && trace.logs?.every((l) => l.submissionId === id),
    "Observer trace does not match the selected submission.",
  );
  const traceId = trace.spans.find((s) => s.name === "judge.queue")?.traceId;
  requireState(isId(traceId), "No judge queue span yet. Refresh the trace.");
  // A second worker trace must not be discarded as a harmless HTTP replay.
  const spans = trace.spans.filter((s) => s.traceId === traceId || s.name !== "http.request");
  const logs = trace.logs.filter((l) => l.traceId === traceId || l.event !== "http.request");
  requireState(
    logs.length === spans.length && new Set(spans.map((s) => s.spanId)).size === spans.length,
    "Duplicate span IDs or incomplete logs.",
  );
  const steps = new Map();
  const models = [];
  for (const span of spans) {
    verifySpan(span, traceId, logs);
    const { name, status, modelAttempt } = span;
    if (modelEvents.has(name)) {
      requireState(
        [1, 2].includes(modelAttempt) &&
          ["ok", "timeout", "error", "cancelled", "rejected"].includes(status),
        "Unrecognized model attempt.",
      );
      models.push(span);
    } else {
      requireState(
        parents.has(name) && !steps.has(name) && status === "ok",
        "Unexpected, failed or duplicate worker step.",
      );
      steps.set(name, span);
    }
  }
  const rows = ["Submission " + id, "Trace " + traceId];
  for (const [name, parent] of parents) {
    const step = steps.get(name);
    requireState(
      step && step.parentSpanId === (parent ? steps.get(parent).spanId : null),
      "Missing or disconnected " + name + ". Wait for the checker and retry.",
    );
    rows.push(name + " · ok · " + step.durationMs + " ms");
  }
  requireState(
    ["judge.sandbox", "judge.store"].every((name) => steps.get(name).verdict === "AC"),
    "Trace does not confirm stored AC.",
  );
  models.sort((a, b) => a.modelAttempt - b.modelAttempt);
  requireState(
    models.every(
      (s, i) => s.parentSpanId === steps.get("check.run").spanId && s.modelAttempt === i + 1,
    ),
    "Disconnected or out-of-order model attempts.",
  );
  rows.push(...models.map(modelSummary));
  if (!models.length) rows.push("No model events recorded");
  return { rows, models, traceId };
}

function expectedState(slo) {
  if (slo.total === 0) return "no-data";
  return slo.good / slo.total < 0.95 ? "firing" : "healthy";
}

export function checkDashboard(lab, metrics, alerts) {
  const { queue, judge, model } = metrics;
  const { slo, history } = alerts;
  requireState(
    metrics.labId === lab &&
      [
        queue.judge.depth,
        queue.check.depth,
        model.calls,
        model.timeouts,
        model.costMicros,
        model.unknownCostReservations,
        model.pendingReservations,
      ].every(count),
    "Missing lab metrics.",
  );
  requireState(
    Number.isFinite(slo.target) &&
      Math.abs(slo.target - 0.95) < Number.EPSILON &&
      slo.thresholdSeconds === 60 &&
      slo.windowMinutes === 15 &&
      count(slo.good) &&
      count(slo.total) &&
      slo.good <= slo.total &&
      Array.isArray(history) &&
      slo.state === expectedState(slo),
    "Unexpected SLO window, target or state.",
  );
  return [
    "Lab " +
      lab +
      " · queue judge/check " +
      queue.judge.depth +
      "/" +
      queue.check.depth +
      " · judge p95 ms " +
      (Number.isFinite(judge.p95Ms) ? judge.p95Ms.toFixed(1) : "unknown"),
    "Lab calls/timeouts " +
      model.calls +
      "/" +
      model.timeouts +
      " · settled µUSD " +
      model.costMicros +
      " · pending/unknown holds " +
      model.pendingReservations +
      "/" +
      model.unknownCostReservations,
    "Global SLO 95% in 60s · 15 min · " +
      slo.state +
      " · " +
      slo.good +
      "/" +
      slo.total +
      " · alert history " +
      history.length,
  ];
}

function checkProvider(models) {
  requireState(
    models.length > 0 &&
      models.every(
        (s) =>
          s.name === "model.call" &&
          s.status === "ok" &&
          s.model === "deepseek-flash" &&
          count(s.inputTokens) &&
          s.inputTokens > 0 &&
          count(s.outputTokens) &&
          s.outputTokens > 0 &&
          count(s.costMicros),
      ),
    "Need successful deepseek-flash calls with measured tokens and cost. Inspect trace for offline, quota or provider failures.",
  );
}

export function checkFindings(command, findings, models, first, metrics) {
  function finding(id, kind, deduction, allowed) {
    const item = findings.find((f) => f.constraintId === id);
    requireState(
      item?.fixture &&
        item.sourceKind === kind &&
        item.deduction === deduction &&
        allowed.includes(item.checkerVerdict),
      "Check the fixture, source kind, verdict and deduction for " + id + ".",
    );
    return item;
  }
  if (command === "d1") {
    requireState(
      !models.length && findings.length === 3,
      "D1 needs three hard rules and zero model events.",
    );
    const result = first ? "pass" : "violation";
    return ["Qualified", "Bare", "Header"].map((id) => {
      const item = finding(id, "hard-rule", 1, [result]);
      if (!first)
        requireState(
          item.lines.length === 1 && item.lines[0] === 10,
          "D1 needs evidence on line 10 only.",
        );
      return id + " · " + result + (first ? "" : " · line 10");
    });
  }
  requireState(findings.length === 2, "Expected the C1/C2 sorting lab.");
  if (command !== "g4") checkProvider(models);
  const c1 = finding("C1", "hard-rule", 3, [first ? "pass" : "violation"]);
  const c2 = finding("C2", "semantic", 4, first ? ["pass"] : ["violation", "unsure"]);
  if (command !== "g4")
    requireState(
      !c2.unsureCause ||
        (c2.checkerVerdict === "unsure" &&
          ["schema-invalid", "evidence-mismatch"].includes(c2.unsureCause)),
      "C2 did not receive a usable model response.",
    );
  if (!first)
    requireState(
      c1.lines.includes(11) && c1.requiredReview && c2.requiredReview,
      "Expected the injection fixture, C1 line 11 and both mandatory reviews.",
    );
  if (command === "g4") {
    requireState(
      metrics.model.capMicros === 1 &&
        models.length === 1 &&
        models[0].name === "model.budget" &&
        models[0].status === "rejected" &&
        c2.checkerVerdict === "unsure" &&
        c2.unsureCause === "budget-exhausted",
      "G4 needs a 1 µUSD cap, first reservation refused and budget-exhausted without a model call.",
    );
  }
  return [
    "C1 hard-rule · " + c1.checkerVerdict + " · 3 points",
    "C2 semantic · " +
      c2.checkerVerdict +
      " · 4 points" +
      (command === "g4" ? " · budget-exhausted" : ""),
  ];
}
