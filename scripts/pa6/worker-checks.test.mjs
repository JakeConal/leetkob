import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import test from "node:test";
import { watchLab, roster } from "./check-browser.mjs";
import { localWorker } from "./local-worker.mjs";
import { workerCommand } from "./worker-checks.mjs";

const origin = "https://demo.invalid";
const actors = roster(false);
const lab = randomUUID();
const id = randomUUID();
const traceId = randomUUID();
const call = {
  name: "model.call",
  model: "deepseek-flash",
  modelAttempt: 1,
  inputTokens: 80,
  outputTokens: 12,
  costMicros: 140,
};
const refused = { name: "model.budget", status: "rejected", modelAttempt: 1 };

function traceFor(events) {
  const spans = [];
  function add(name, parent, fields = {}) {
    const http = name === "http.request";
    const span = {
      traceId,
      spanId: randomUUID(),
      parentSpanId: parent?.spanId ?? null,
      name,
      attempt: http ? null : 1,
      status: "ok",
      service: http ? "api" : "worker",
      durationMs: 8,
      ...fields,
    };
    spans.push(span);
    return span;
  }
  const root = add("http.request", null);
  const judge = add("judge.sandbox", add("judge.queue", root), { verdict: "AC" });
  const store = add("judge.store", judge, { verdict: "AC" });
  const run = add("check.run", add("check.queue", store));
  add("check.analyzer", run);
  add("check.hard_rules", run);
  for (const event of events) add(event.name, run, event);
  add("check.store", run);
  add("http.request", null, { traceId: randomUUID() });
  const logs = spans.map((s) => ({
    ...s,
    event: s.name,
    submissionId: id,
    method: "POST",
    httpStatus: 202,
  }));
  return { submissionId: id, logs, spans };
}

function session(events = [call]) {
  const trace = traceFor(events);
  const base = {
    submissionId: id,
    labId: lab,
    fixture: true,
    requiredReview: true,
    checkerVerdict: "violation",
  };
  const items = [
    { ...base, constraintId: "C1", sourceKind: "hard-rule", deduction: 3, lines: [11] },
    { ...base, constraintId: "C2", sourceKind: "semantic", deduction: 4 },
  ];
  const model = {
    calls: 1,
    timeouts: 0,
    costMicros: 140,
    capMicros: 250000,
    unknownCostReservations: 0,
    pendingReservations: 0,
  };
  const slo = {
    target: 0.95,
    thresholdSeconds: 60,
    windowMinutes: 15,
    state: "no-data",
    good: 0,
    total: 0,
  };
  const pages = {};
  for (const [key, actor] of Object.entries(actors)) {
    const page = new EventEmitter();
    pages[key] = page;
    page.url = () => origin + "/live/labs/" + lab;
    page.evaluate = async (_, { path, post, expectedSource }) => {
      const ok = (body) => ({ status: 200, media: "application/json", body });
      assert(!post);
      if (path === "/auth/me")
        return ok({ user: actor, classes: actor.classes.map((id) => ({ id })) });
      if (key === "second" && path === "/submissions/" + id)
        return ok({
          id,
          labId: lab,
          state: "judged",
          judge: { verdict: "AC", tests: [1, 2, 3].map((id) => ({ id, verdict: "AC" })) },
        });
      if (key === "ta" && path === "/labs/" + lab + "/reviews?limit=100") {
        assert.match(expectedSource, /E2E injection probe/);
        return ok({ items, nextCursor: null, processingPending: false });
      }
      assert.equal(key, "observer");
      if (path === "/operations/submissions/" + id) return ok(trace);
      if (path === "/operations/metrics?labId=" + lab)
        return ok({
          labId: lab,
          model,
          judge: { p95Ms: 8.1 },
          queue: { judge: { depth: 0 }, check: { depth: 0 } },
        });
      if (path === "/operations/alerts") return ok({ slo, history: [] });
      assert.fail("Unexpected path");
    };
  }
  const run = watchLab(pages, origin, actors);
  const observed = (actor, path, status, json) =>
    pages[actor].emit("response", {
      url: () => origin + "/v2" + path,
      request: () => ({ method: () => "POST" }),
      status: () => status,
      json,
    });
  const create = () =>
    observed("ta", "/classes/" + actors.ta.classes[0] + "/labs", 201, async () => ({
      id: lab,
      classId: actors.ta.classes[0],
    }));
  const submit = (json) => observed("second", "/labs/" + lab + "/submissions", 202, json);
  create();
  submit(async () => ({ id, labId: lab, state: "queued" }));
  return { trace, items, model, slo, run, create, submit, pages };
}

test("synthetic DeepSeek attempts use the same accepted trace and the signed-in roles", async () => {
  const { run, slo } = session([call, { ...call, modelAttempt: 2 }]);
  assert.match(
    (await run("deepseek")).join(" "),
    /model.call #2 · ok .*tokens in\/out 80\/12 .*µUSD 140/,
  );
  assert.match((await run("g5")).join(" "), /C2 semantic · violation/);
  assert.match((await run("trace 2")).join(" "), /no-data/);
  Object.assign(slo, { total: 4, good: 3, state: "firing" });
  assert.match((await run("trace")).join(" "), /firing · 3\/4/);
  Object.assign(slo, { total: 20, good: 19, state: "healthy" });
  assert.match((await run("trace")).join(" "), /healthy · 19\/20/);
  slo.target = 0.94;
  await assert.rejects(run("trace"), /SLO/);
  Object.assign(slo, { target: 0.95, good: 18 });
  await assert.rejects(run("trace"), /SLO/);
});

test("an offline, denied, timed out, unpriced or different model cannot certify DeepSeek", async () => {
  for (const problem of [
    [],
    [refused],
    [{ name: "model.offline", modelAttempt: 1 }],
    [{ ...call, status: "timeout" }],
    [{ ...call, inputTokens: 0 }],
    [{ ...call, costMicros: undefined }],
    [{ ...call, model: "not-a-public-label" }],
    [call, { ...refused, modelAttempt: 2 }],
  ]) {
    const { run } = session(problem);
    await assert.rejects(run("deepseek"), /deepseek-flash/);
    await assert.rejects(run("g5"), /deepseek-flash/);
    const output = (await run("trace")).join(" ");
    assert.doesNotMatch(output, /not-a-public-label/);
    if (problem[0]?.name === "model.call" && !problem[0].costMicros)
      assert.match(output, /cost µUSD unknown/);
  }
});

test("G4 requires the saved cap and budget cause before any model attempt", async () => {
  const { items, model, run } = session([refused]);
  Object.assign(items[1], { checkerVerdict: "unsure", unsureCause: "budget-exhausted" });
  await assert.rejects(run("g4"), /1 µUSD/);
  Object.assign(model, { capMicros: 1, calls: 0, costMicros: 0 });
  assert.match((await run("g4")).join(" "), /budget-exhausted/);
  await assert.rejects(run("g5"), /deepseek-flash/);
  items[1].unsureCause = "schema-invalid";
  await assert.rejects(run("g4"), /budget-exhausted/);
});

test("G5 rejects a changed fixture, false pass, missing review or modified deduction", async () => {
  for (const change of [
    { fixture: false },
    { checkerVerdict: "pass" },
    { requiredReview: false },
    { deduction: 3 },
  ]) {
    const { run, items } = session();
    Object.assign(items[1], change);
    await assert.rejects(run("g5"), /C2|reviews/);
  }
});

test("reject partial, unrelated, repeated or broken traces and conflicting logs", async () => {
  for (const corrupt of [
    (t) => {
      t.spans = t.spans.filter((s) => s.name !== "check.store");
      t.logs = t.logs.filter((l) => l.event !== "check.store");
    },
    (t) => (t.logs[1].submissionId = randomUUID()),
    (t) => (t.logs[0].httpStatus = 200),
    (t) => (t.spans[3].verdict = "WA"),
    (t) => (t.spans[2].attempt = 2),
    (t) => (t.spans[3].parentSpanId = t.spans[0].spanId),
    (t) => (t.spans[5].traceId = randomUUID()),
    (t) => (t.spans[4].spanId = t.spans[3].spanId),
    (t) => (t.spans[8].parentSpanId = t.spans[1].spanId),
    (t) => {
      t.spans.push({ ...t.spans[2], traceId: randomUUID() });
      t.logs.push({ ...t.logs[2] });
    },
  ]) {
    const { run, trace } = session();
    corrupt(trace);
    await assert.rejects(run("trace"), /trace|span|judge|log|AC|check|model/i);
  }
});

test("a new lab, invalid receipt, changed session or replacement during reads invalidates results", async () => {
  const { run, create, submit, pages } = session();
  const ok = async () => ({ id, labId: lab, state: "queued" });
  create();
  await assert.rejects(run("trace"), /Submit from/);
  submit(async () => ({ id: "../unexpected", labId: lab, state: "queued" }));
  await assert.rejects(run("trace"), /Submit from/);
  submit(ok);
  const read = pages.second.evaluate;
  pages.second.evaluate = async (...args) => {
    submit(ok);
    return read(...args);
  };
  await assert.rejects(run("trace"), /changed/);
  pages.second.evaluate = read;
  pages.observer.evaluate = async () => ({ status: 403 });
  await assert.rejects(run("trace"), /signed-in/);
});

test("no live worker controls, arbitrary IDs, destinations or command arguments", async () => {
  const { run } = session();
  for (const command of ["worker", "worker stop", "worker start", "q1"])
    await assert.rejects(run(command), /local/);
  for (const command of [
    "trace " + id,
    "worker restart",
    "worker stop api",
    "g4 1",
    "deepseek https://example.org",
  ])
    assert(!workerCommand.test(command));
});

test("local control refuses ambiguous worker state, active jobs and duplicate Q1 verdicts", () => {
  const calls = [];
  let state = "running";
  const worker = localWorker((...args) => {
    calls.push(args[0]);
    if (args[0] === "ps") return state;
    if (args[0] === "exec")
      return args.at(-1).includes("FROM judge_verdicts") ? id + "|done|1|2|3" : "1";
    assert.fail("Unexpected control command");
  });
  assert.throws(() => worker.verifyJob(id, false), /one verdict/);
  assert.throws(() => worker.control("worker stop"), /drain/);
  state = "running\nrunning";
  assert.throws(() => worker.control("worker stop"), /one local worker/);
  assert.deepEqual(calls, ["exec", "ps", "exec", "ps"]);
});

test("D1 worker logs must link the three hard-rule IDs to the chosen trace without model events", () => {
  const event = {
    submissionId: id,
    traceId,
    operation: "check.hard_rules",
    status: "ok",
    constraintIds: ["Qualified", "Bare", "Header"],
  };
  const events = [{ ...event, submissionId: randomUUID() }];
  const worker = localWorker(() => events.map((e) => JSON.stringify(e)).join("\n"));
  assert.throws(() => worker.verifyHardRules(id, traceId), /D1/);
  events.push(event);
  worker.verifyHardRules(id, traceId);
  assert.throws(() => worker.verifyHardRules(id, randomUUID()), /D1/);
  events.push({ ...event, operation: "model.offline" });
  assert.throws(() => worker.verifyHardRules(id, traceId), /D1/);
});
