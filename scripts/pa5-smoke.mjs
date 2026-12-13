// Exercise only the disposable, model-off PA5 stack with synthetic identities.
/* global AbortSignal, console, fetch, process */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { URL } from "node:url";

const origin = new URL(process.env.PA5_LOCAL_URL ?? "http://127.0.0.1:3000");
assert.equal(origin.hostname, "127.0.0.1");
assert.equal(origin.protocol, "http:");
assert.equal(origin.href, origin.origin + "/");
assert.equal(process.env.MODEL_OFF, "1", "Use the model-off local worker");
const { walkthrough, load } = JSON.parse(
  await readFile(process.env.PA5_LOCAL_ACCOUNTS ?? ".env.pa5-access.json", "utf8"),
);
const fixture = (name) => readFile(new URL("./e2e/" + name, import.meta.url), "utf8");
const { statement, constraints, tests } = JSON.parse(await fixture("data.json"));
const sessions = [];

async function request(session, path, options = {}) {
  const { method = "GET", status = 200, body, key } = options;
  const headers = { Origin: origin.origin };
  if (session) {
    headers.Cookie = session.cookie;
    if (method !== "GET") headers["X-CSRF-Token"] = session.csrf;
  }
  if (key) headers["Idempotency-Key"] = key;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(origin.origin + "/v2" + path, {
    headers,
    method,
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(
    res.status,
    status,
    method + " " + path + " returned " + res.status + ", expected " + status,
  );
  if (status === 204) return;
  if (status >= 400)
    assert.match(res.headers.get("content-type") ?? "", /^application\/problem\+json/);
  if (path.endsWith("/source")) return res.text();
  const data = await res.json();
  if (path === "/auth/login") {
    const cookie = res.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
      .join("; ");
    const auth = { cookie, csrf: data.csrfToken, id: data.user.id };
    sessions.push(auth);
    return auth;
  }
  return data;
}

const post = (session, path, body, status = 200, key = randomUUID()) =>
  request(session, path, { method: "POST", body, status, key });

async function check() {
  const [ta, first, second, observer] = await Promise.all(
    [walkthrough.ta, ...walkthrough.students, load.observer].map((a) =>
      post(null, "/auth/login", a),
    ),
  );
  const deadline = Date.now() + 20000;
  const { id } = await post(
    ta,
    "/classes/" + walkthrough.classId + "/labs",
    {
      title: "PA5 synthetic appeals smoke",
      statement,
      constraints,
      tests,
      opensAt: new Date(Date.now() - 10000).toISOString(),
      deadline: new Date(deadline).toISOString(),
      limits: { cpuSeconds: 2, memoryMiB: 128 },
    },
    201,
  );
  const lab = "/labs/" + id;
  const sort = await fixture("fixtures/sort.cpp");
  const submissions = await Promise.all(
    [first, second].map(async (who) =>
      post(
        who,
        lab + "/submissions",
        { source: who === first ? await fixture("fixtures/merge.cpp") : sort },
        202,
      ),
    ),
  );
  console.log("Queued two synthetic submissions in lab", id);
  for (const row of submissions) assert.equal(row.state, "queued");
  const detail = lab + "/grades/me/detail";
  await request(second, detail, { status: 404 });
  const explanation = { explanation: "Please review this individual deduction." };
  const appeals = (deduction) => "/deductions/" + deduction + "/appeals";
  await post(second, appeals(randomUUID()), explanation, 404);
  await post(ta, lab + "/publish", undefined, 409);
  const reviews = lab + "/reviews";
  let queue;
  do {
    await wait(600);
    queue = await request(ta, reviews);
    assert(Date.now() < deadline + 150000, "Worker did not finish");
  } while (queue.processingPending);
  assert.equal(queue.items.length, 4);
  for (const [index, row] of submissions.entries()) {
    const result = await request([first, second][index], "/submissions/" + row.id);
    assert.equal(result.judge.verdict, "AC");
  }
  await wait(Math.max(0, deadline - Date.now() + 250));
  await post(ta, lab + "/publish", undefined, 409);
  for (const finding of queue.items) {
    if (!finding.requiredReview) continue;
    const violation = finding.submissionId === submissions[1].id;
    const lines = finding.source.split("\n");
    const index = lines.findIndex((line) => line.includes("std::sort"));
    if (violation) assert(index >= 0);
    await post(ta, reviews + "/" + finding.id + "/decision", {
      expectedRevision: finding.revision,
      verdict: violation ? "violation" : "pass",
      reason: violation
        ? "Library sort used instead of the assigned algorithm."
        : "Confirmed merge sort.",
      evidence: violation ? { line: index + 1, text: lines[index] } : null,
    });
  }
  const publishKey = randomUUID();
  const published = await post(ta, lab + "/publish", undefined, 200, publishKey);
  assert.deepEqual(await post(ta, lab + "/publish", undefined, 200, publishKey), published);
  const own = await request(first, detail);
  assert.equal(own.grade, "10.00");
  const before = await request(second, detail);
  assert.equal(before.grade, "3.00");
  assert.equal(before.deductions.length, 2);
  const source = "/submissions/" + submissions[1].id + "/source";
  assert.equal(await request(second, source), sort);
  await request(first, source, { status: 404 });
  for (const deduction of before.deductions) {
    const path = appeals(deduction.id);
    await post(first, path, explanation, 404);
    const key = randomUUID();
    const appeal = await post(second, path, explanation, 201, key);
    assert.equal((await post(second, path, explanation, 201, key)).id, appeal.id);
    const outcome = deduction.constraintId === "C1" ? "rejected" : "accepted";
    const reason = "Synthetic TA decision: " + outcome;
    const resolved = await post(ta, path + "/" + appeal.id + "/resolution", {
      expectedRevision: appeal.revision,
      outcome,
      reason,
    });
    assert.equal(resolved.resolution.resolvedBy, ta.id);
    assert.equal(resolved.status, outcome);
    await post(second, path, explanation, 409);
  }
  const final = await request(second, detail);
  assert.equal(final.grade, "7.00");
  for (const item of final.deductions) {
    assert.equal(item.appeal.resolution.reason, "Synthetic TA decision: " + item.appeal.status);
  }
  assert.equal((await request(second, lab + "/grades/me")).deductions.length, 1);
  assert.equal((await request(first, detail)).grade, "10.00");
  const tracePath = "/operations/submissions/" + submissions[1].id;
  await request(second, tracePath, { status: 403 });
  const trace = await request(observer, tracePath);
  const names = trace.spans.map((s) => s.name);
  for (const step of [
    "http.request",
    "judge.queue",
    "judge.sandbox",
    "check.queue",
    "check.hard_rules",
    "check.store",
  ]) {
    assert(names.includes(step), "Missing trace span " + step);
  }
  const metrics = await request(observer, "/operations/metrics?labId=" + id);
  assert.equal(metrics.model.calls, 0);
  assert.equal(metrics.judge.count, 2);
  await request(observer, "/operations/alerts");
  console.log("PASS publication, both appeal outcomes, access, trace, metrics", submissions[1].id);
}

try {
  await check();
} finally {
  await Promise.all(sessions.map((s) => post(s, "/auth/logout", undefined, 204)));
}
