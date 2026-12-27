// End-to-end HTTP requests use the same Next.js origin and cookie jars as the UI.
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { URL } from "node:url";
import { expect } from "playwright/test";
import * as ui from "./ui.mjs";
import { Confirmation } from "./api-checks.mjs";
import { roster, watchLab } from "./check-browser.mjs";

const fixture = (name) => readFile(new URL("../e2e/" + name, import.meta.url), "utf8");
const { statement, constraints, tests } = JSON.parse(await fixture("data.json"));
const classA = "6f0c1a10-7b21-4a11-8c11-aaaaaaaaaaaa";

export async function signIn(browser, origin, { email, password }, timezoneId = "UTC") {
  const context = await browser.newContext({ baseURL: origin, timezoneId });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const [login] = await Promise.all([
    page.waitForResponse((r) => r.url() === origin + "/v2/auth/login"),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  await expect(page).toHaveURL(origin + "/live/dashboard");
  assert.equal(login.status(), 200, "Local login failed");
  const { csrfToken, user } = await login.json();
  assert(csrfToken && user.id);
  async function request(method, path, status, body, key) {
    const headers = { Origin: origin };
    if (method === "POST") {
      headers["X-CSRF-Token"] = csrfToken;
      headers["Idempotency-Key"] = key ?? randomUUID();
    }
    const res = await context.request.fetch("/v2" + path, {
      method,
      headers,
      data: body,
      maxRedirects: 0,
      timeout: 15000,
    });
    assert.equal(
      res.status(),
      status,
      method + " " + path + " returned " + res.status() + ", expected " + status,
    );
    const data = await res.json();
    if (status >= 400) {
      assert.match(res.headers()["content-type"], /^application\/problem\+json/);
      assert.equal(data.status, status);
      assert.match(data.type, /^https:\/\/leetkob\.example\/problems\//);
    }
    return data;
  }
  return {
    page,
    id: user.id,
    get: (path, status = 200) => request("GET", path, status),
    post: (path, body, status, key) => request("POST", path, status ?? 200, body, key),
  };
}

async function submit(page, lab, file) {
  await page.goto("/live" + lab);
  await page.getByLabel("C++17 source").fill(await fixture("fixtures/" + file));
  await expect(page.getByText("Lab model budget")).toHaveCount(0);
  let writes = 0,
    navigations = 0;
  const path = "/v2" + lab + "/submissions";
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === path) writes++;
    if (r.isNavigationRequest()) navigations++;
  });
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === path,
    ),
    page.getByRole("button", { name: "Submit for judging" }).click(),
  ]);
  assert.equal(response.status(), 202);
  const row = await response.json();
  assert.equal(row.state, "queued");
  await expect(page.getByText("Waiting for a judge.")).toBeVisible();
  await page.getByRole("tab", { name: "Submissions" }).click();
  const history = page.getByRole("list", { name: "Your submissions" });
  await expect(history).toContainText("Queued");
  return {
    id: row.id,
    async judged() {
      await expect(page.getByText("Overall verdict", { exact: true })).toBeVisible({
        timeout: 120000,
      });
      await expect(history).toContainText("Accepted");
      assert.equal(writes, 1);
      assert.equal(navigations, 0);
    },
  };
}

function assertFields(record, fields) {
  assert.deepEqual(new Set(Object.keys(record)), new Set(fields));
}

async function verifySubmissionReads(admin, first, second, a, b) {
  for (const [owner, peer, row] of [
    [first, second, a],
    [second, first, b],
  ]) {
    const path = "/submissions/" + row.id;
    const detail = await admin.get(path);
    assert.deepEqual(detail, await owner.get(path));
    assertFields(detail, ["id", "judge", "labId", "receivedAt", "state"]);
    assert.equal(detail.id, row.id);
    assert.equal(detail.judge.verdict, "AC");
    assertFields(detail.judge, ["tests", "verdict"]);
    assert(detail.judge.tests.length > 0);
    for (const result of detail.judge.tests) {
      assertFields(result, ["id", "timeMs", "verdict"]);
    }
    await peer.get(path, 404);
  }
  console.log(
    "PASS admin sees safe judge results, students cannot inspect each other's submissions",
  );
}

async function verifyTrace(observer, id) {
  const trace = await observer.get("/operations/submissions/" + id);
  assert.equal(trace.submissionId, id);
  assert(trace.logs.length && trace.logs.every((l) => l.submissionId === id));
  const runs = trace.spans.filter((s) => s.name === "judge.sandbox");
  assert.equal(runs.length, 1, "Expected exactly one judge run after restart");
  const main = trace.spans.filter((s) => s.traceId === runs[0].traceId);
  for (const name of [
    "http.request",
    "judge.queue",
    "judge.store",
    "check.queue",
    "check.run",
    "check.analyzer",
    "check.hard_rules",
    "check.store",
    "model.offline",
  ]) {
    assert(
      main.some((s) => s.name === name),
      "Missing span on submission trace: " + name,
    );
  }
  assert(!trace.spans.some((s) => s.name === "model.call"));
}

async function checkAppeals(ta, first, second, lab) {
  const detail = lab + "/grades/me/detail";
  assert.equal((await first.get(detail)).grade, "10.00");
  const before = await second.get(detail);
  assert.equal(before.grade, "3.00");
  assert.equal(before.deductions.length, 2);
  await first.page.goto("/live" + lab + "/result");
  await second.page.getByRole("button", { name: "Refresh result" }).click();
  const hardDeduction = ["C1", "3.00"];
  await ui.checkGrade(first.page, "10.00", []);
  await ui.checkGrade(second.page, "3.00", [hardDeduction, ["C2", "4.00"]]);
  const explanation = { explanation: "Please check this deduction." };
  for (const deduction of before.deductions) {
    const path = "/deductions/" + deduction.id + "/appeals";
    assert.equal(
      (await first.post(path, explanation, 404)).type,
      "https://leetkob.example/problems/deduction-not-found",
    );
    const { data: appeal, key } = await ui.sendAppeal(
      second.page,
      path,
      deduction.constraintId,
      explanation.explanation,
    );
    assert.equal((await second.post(path, explanation, 201, key)).id, appeal.id);
    const outcome = deduction.constraintId === "C1" ? "rejected" : "accepted";
    const reason = "PA6 decision: " + outcome;
    const resolved = await ui.resolveAppeal(
      ta.page,
      path + "/" + appeal.id + "/resolution",
      deduction.constraintId,
      outcome,
      reason,
    );
    assert.equal(resolved.resolution.reason, reason);
    await ui.checkResolution(second.page, deduction.constraintId, resolved.resolution);
    assert.equal(resolved.resolution.resolvedBy, ta.id);
    assert.equal(resolved.status, outcome);
    await second.post(path, explanation, 409);
  }
  const final = await second.get(detail);
  assert.equal(final.grade, "7.00");
  assert.equal(final.deductions.length, 2);
  for (const item of final.deductions) {
    assert.equal(item.appeal.resolution.reason, "PA6 decision: " + item.appeal.status);
  }
  assert.equal((await second.get(lab + "/grades/me")).deductions.length, 1);
  for (const [student, grade, deductions] of [
    [first, "10.00", []],
    [second, "7.00", [hardDeduction]],
  ]) {
    await ui.checkGrade(student.page, grade, deductions);
    await student.page.reload();
    await ui.checkGrade(student.page, grade, deductions);
  }
}

export async function runFlow(browser, origin, accounts, worker) {
  const sessions = await Promise.all(
    ["ta1", "ta2", "admin", "student1", "student2", "observer"].map((name) =>
      signIn(browser, origin, accounts[name]),
    ),
  );
  assert.equal(new Set(sessions.map((session) => session.id)).size, 6);
  const [ta, other, admin, first, second, observer] = sessions;
  console.log("PASS six independent browser sign-ins");
  const runCheck = watchLab(
    {
      ta: ta.page,
      other: other.page,
      first: first.page,
      second: second.page,
      observer: observer.page,
    },
    origin,
    roster(false),
    worker,
  );
  async function demoCheck(command) {
    const rows = await runCheck(command);
    console.log("PASS demo " + command.split(" ")[0] + " · " + rows.length + " checks");
    return rows;
  }
  const created = await ui.createLab(ta.page, classA, { statement, constraints, tests });
  const deadline = Date.parse(created.deadline);
  const lab = "/labs/" + created.id;
  const reviews = lab + "/reviews",
    publish = lab + "/publish",
    grade = lab + "/grades/me";
  assert.equal(created.limits.budgetCapMicros, 12345);
  assert.equal((await ta.get(lab)).limits.budgetCapMicros, 12345);
  for (const reader of [admin, first, second]) {
    const view = await reader.get(lab);
    assert(!("budgetCapMicros" in view.limits));
    assert.equal(view.sampleTests.length, 1);
    assert(!("tests" in view));
  }
  await other.get(lab, 404);
  await demoCheck("t1");
  console.log("PASS lab creation, membership, hidden tests and private budget");
  const [a, b] = await Promise.all([
    submit(first.page, lab, "merge.cpp"),
    submit(second.page, lab, "sort.cpp"),
  ]);
  assert.equal(
    (await ta.post(publish, undefined, 409)).type,
    "https://leetkob.example/problems/lab-still-open",
  );
  assert.equal(
    (await second.get(grade, 404)).type,
    "https://leetkob.example/problems/grade-not-found",
  );
  await demoCheck("a1");
  const early = await second.post(
    "/deductions/" + randomUUID() + "/appeals",
    { explanation: "Before Publish" },
    404,
  );
  assert.equal(early.type, "https://leetkob.example/problems/deduction-not-found");
  // A classless administrator cannot enqueue work in an open lab.
  const submissions = lab + "/submissions";
  const denied = await admin.post(
    submissions,
    { source: await fixture("fixtures/merge.cpp") },
    404,
  );
  assert.equal(denied.type, "https://leetkob.example/problems/resource-not-found");
  const history = await ta.get(submissions);
  assert.notEqual(a.id, b.id);
  assert.equal(history.items.length, 2);
  assert.deepEqual(new Set(history.items.map((item) => item.id)), new Set([a.id, b.id]));
  assert.equal(history.nextCursor, null);
  assert.deepEqual(await admin.get(submissions), history);
  console.log("PASS admin can list the two student receipts but cannot submit");
  for (const command of ["q1 1", "q1"]) {
    assert.match((await runCheck(command)).join(" "), /one pending job/);
  }
  await demoCheck("worker start");
  await Promise.all([a.judged(), b.judged()]);
  await verifySubmissionReads(admin, first, second, a, b);
  await ui.checkUnpublished(second.page, lab);
  console.log("PASS both submissions queued with worker stopped, accepted without reload");
  await expect
    .poll(async () => (await ta.get(reviews)).processingPending, { timeout: 90000 })
    .toBe(false);
  const queue = await ta.get(reviews);
  assert.equal(queue.items.length, 4);
  assert.equal(queue.reviewPending, 4);
  await other.get(reviews, 404);
  await first.get(reviews, 404);
  assert.deepEqual(await admin.get(reviews), queue);
  verifyFindings(queue, a, b);
  await demoCheck("q1 1");
  await demoCheck("q1");
  await demoCheck("worker stop");
  await demoCheck("worker start");
  await demoCheck("q1 1");
  await demoCheck("q1");
  for (const command of ["trace 1", "trace"]) {
    assert.match((await demoCheck(command)).join(" "), /model.offline/);
  }
  await assert.rejects(runCheck("deepseek 1"), /deepseek-flash/);
  await Promise.all([
    ui.openQueue(ta.page),
    ui.checkOtherClass(other.page, lab),
    ui.checkAdmin(admin.page, lab, b.id),
  ]);
  console.log(
    "PASS private queues, read-only administrator, other-class denial and unpublished result in the UI",
  );
  await wait(Math.max(0, deadline - Date.now() + 300));
  assert.equal(
    (await ta.post(publish, undefined, 409)).type,
    "https://leetkob.example/problems/reviews-pending",
  );
  await assert.rejects(runCheck("h2"), Confirmation);
  await demoCheck("h2 " + created.id.slice(-6));
  for (const finding of queue.items) {
    await ui.review(ta.page, reviews, finding, finding.submissionId === b.id);
  }
  assert.equal((await ta.get(reviews)).reviewPending, 0);
  for (const [actor, status] of [
    [first, 403],
    [admin, 403],
    [other, 404],
  ]) {
    const denial = await actor.post(publish, undefined, status);
    assert.equal(
      denial.type,
      "https://leetkob.example/problems/" +
        (status === 403 ? "role-required" : "resource-not-found"),
    );
    await second.get(grade, 404);
  }
  await demoCheck("h3");
  const { data: published, key } = await ui.publish(ta.page, publish);
  assert.deepEqual(await ta.post(publish, undefined, 200, key), published);
  console.log("PASS checker findings, mandatory review, Publish permissions and replay");
  const sourceDenied = await admin.get("/submissions/" + b.id + "/source", 404);
  assert.equal(sourceDenied.type, "https://leetkob.example/problems/submission-not-found");
  await demoCheck("a2");
  await checkAppeals(ta, first, second, lab);
  console.log("PASS own marks, both appeal outcomes and reloaded results");
  await second.get("/operations/submissions/" + b.id, 403);
  for (const row of [a, b]) await verifyTrace(observer, row.id);
  const metrics = await observer.get("/operations/metrics?labId=" + created.id);
  assert.equal(metrics.model.calls, 0);
  assert.equal(metrics.judge.count, 2);
  assert.equal(metrics.findings.total, 4);
  await ui.inspectOperations(observer.page, created.id, b.id);
  const alerts = await observer.get("/operations/alerts");
  assert.equal(alerts.slo.target, 0.95);
  assert.equal(alerts.slo.thresholdSeconds, 60);
  assert.equal(alerts.slo.windowMinutes, 15);
  assert(Array.isArray(alerts.history));
  console.log("PASS logs, traces, metrics, SLO and alerts, zero model calls");

  const hard = JSON.parse(await fixture("fixtures/d1-constraints.json"));
  const d1 = await ui.createLab(ta.page, classA, {
    statement,
    constraints: hard.constraints,
    tests,
  });
  await assert.rejects(runCheck("trace"), /Submit from/);
  await demoCheck("worker stop");
  const path = "/labs/" + d1.id;
  const pair = await Promise.all([
    submit(first.page, path, "own-sort.cpp"),
    submit(second.page, path, "sort.cpp"),
  ]);
  await demoCheck("worker start");
  await Promise.all(pair.map((row) => row.judged()));
  await expect
    .poll(async () => (await ta.get(path + "/reviews")).processingPending, { timeout: 90000 })
    .toBe(false);
  const evidence = await demoCheck("d1");
  assert.equal(evidence.filter((row) => row.startsWith("Offline worker log")).length, 2);
}

function verifyFindings(queue, a, b) {
  for (const row of [a, b]) {
    const findings = queue.items.filter((f) => f.submissionId === row.id);
    const hard = findings.find((f) => f.constraintId === "C1");
    const semantic = findings.find((f) => f.constraintId === "C2");
    assert.equal(hard.sourceKind, "hard-rule");
    assert.equal(hard.checkerVerdict, row === a ? "pass" : "violation");
    assert.equal(hard.deduction, 3);
    if (row === b) assert(hard.evidence.some((e) => e.text.includes("std::sort")));
    assert.equal(semantic.sourceKind, "semantic");
    assert.equal(semantic.checkerVerdict, "unsure");
    assert.equal(semantic.unsureCause, "schema-invalid");
    assert.equal(semantic.deduction, 4);
    assert(semantic.requiredReview && hard.requiredReview);
  }
}
