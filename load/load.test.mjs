import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import test from "node:test";
import { URL } from "node:url";
import { createClient, readConfig, retryAfterMs } from "./api.mjs";
import { runLoad } from "./run.mjs";

const commit = "d495ad3".padEnd(40, "0");
const makeAccount = (label, role = "student") => ({
  email: `${label}@mock.invalid`,
  password: `mock-${randomUUID()}`,
  id: randomUUID(),
  role,
  label,
  token: randomUUID(),
  csrf: randomUUID(),
});

async function mockDeployment(t, { faulty = false, stallJudge = false } = {}) {
  const classId = randomUUID();
  const labId = randomUUID();
  const ta = makeAccount("ta", "ta");
  const observer = makeAccount("observer");
  const students = Array.from({ length: 80 }, (_, index) => makeAccount(index + 1));
  const accounts = [ta, observer, ...students];
  const credentials = JSON.stringify({
    classId,
    ta: { email: ta.email, password: ta.password },
    observer: { email: observer.email, password: observer.password },
    students: students.map(({ email, password }) => ({ email, password })),
  });
  const arrivals = new Map();
  const owners = new Map();
  const ownedHistoryReads = new Set();
  const violations = [];
  const allArrived = Promise.withResolvers();
  let labCreated = false;
  let preflightMetricsRead = false;
  let activeLogins = 0;
  let peakLogins = 0;
  let judgeReadyAt = null;
  const postRequests = new Map();
  const send = (response, status, data, headers = {}) => {
    response.writeHead(status, { "Content-Type": "application/json", ...headers });
    response.end(JSON.stringify(data));
  };
  const server = createServer(async (request, response) => {
    try {
      const { pathname, searchParams } = new URL(request.url, "http://localhost");
      const finish = (status, data, headers) => send(response, status, data, headers);
      let body;
      if (request.method === "POST") {
        let raw = "";
        for await (const chunk of request) raw += chunk;
        body = JSON.parse(raw);
      }
      if (pathname === "/version") return finish(200, { commit });
      if (pathname === "/v2/auth/login") {
        const account = accounts.find(({ email }) => email === body.email);
        assert.equal(body.password, account?.password);
        activeLogins++;
        peakLogins = Math.max(peakLogins, activeLogins);
        await wait(5);
        activeLogins--;
        return finish(
          200,
          { user: { id: account.id, role: account.role }, csrfToken: account.csrf },
          {
            "Set-Cookie": `leetkob_session=${account.token}; HttpOnly; Secure; SameSite=Lax`,
          },
        );
      }
      const session = accounts.find(
        ({ token }) => request.headers.cookie === `leetkob_session=${token}`,
      );
      assert(session, "every scoped request uses the correct opaque session");
      assert.equal(request.headers.origin, `http://127.0.0.1:${server.address().port}`);
      if (request.method === "POST") assert.equal(request.headers["x-csrf-token"], session.csrf);
      if (pathname === "/v2/auth/me")
        return finish(200, {
          user: { id: session.id, role: session.role },
          classes: session === observer ? [] : [{ id: classId }],
        });
      if (pathname === `/v2/classes/${classId}/labs`) {
        assert.equal(session, ta);
        assert.equal(labCreated, false);
        assert(request.headers["idempotency-key"]);
        assert(Date.parse(body.opensAt) < Date.now() && Date.parse(body.deadline) > Date.now());
        assert.equal(body.constraints.length, 2);
        assert.equal(body.tests.length, 3);
        labCreated = true;
        return finish(201, { id: labId, classId });
      }
      assert(labCreated);
      if (pathname === "/v2/operations/metrics") {
        assert.equal(session, observer);
        assert.equal(searchParams.get("labId"), labId);
        preflightMetricsRead = true;
        const stored = [...owners.values()].flat().length;
        const drained = judgeReadyAt && Date.now() >= judgeReadyAt;
        const drainedAt = drained ? new Date(judgeReadyAt).toISOString() : null;
        const depth = drained ? 0 : stored;
        const oldestAgeSeconds = depth ? 0.125 : null;
        return finish(200, {
          labId,
          observedAt: new Date().toISOString(),
          queue: {
            judge: { depth, oldestAgeSeconds, drainedAt },
            check: { depth, oldestAgeSeconds, drainedAt },
          },
          model: {
            calls: drained ? 77 : 0,
            submissions: drained ? 77 : 0,
            errors: 0,
            timeouts: 0,
            capBlockedSubmissions: drained ? 3 : 0,
            costMicros: drained ? 19_250 : 0,
            reservedMicros: 0,
            pendingReservations: 0,
            unknownCostReservations: Number(faulty && drained),
            unknownCostMicros: faulty && drained ? 500 : 0,
            chargedMicros: drained ? 19_250 + (faulty ? 500 : 0) : 0,
            capMicros: 250_000,
          },
        });
      }
      assert.equal(pathname, `/v2/labs/${labId}/submissions`);
      assert.notEqual(session, observer);
      if (request.method === "GET") {
        const all = session === ta;
        if (!all) ownedHistoryReads.add(session.label);
        const rows = all ? [...owners.values()].flat() : (owners.get(session.label) ?? []);
        const visible = rows.map(({ id, receivedAt, author }) => {
          const terminal = judgeReadyAt && Date.now() >= judgeReadyAt;
          const infra = terminal && faulty && author === 2;
          return {
            id,
            receivedAt,
            labId,
            state: infra ? "infrastructure-failed" : terminal ? "judged" : "queued",
            judge: terminal && !infra ? { verdict: "AC", tests: [] } : undefined,
          };
        });
        // Force pagination regardless of page size and verify that all records count.
        const offset = Number(searchParams.get("cursor") ?? 0);
        return finish(200, {
          items: visible.slice(offset, offset + 30),
          nextCursor: offset + 30 < visible.length ? String(offset + 30) : null,
        });
      }
      assert(preflightMetricsRead);
      assert.equal(typeof session.label, "number");
      assert.match(body.source, /merge_sort/);
      const key = request.headers["idempotency-key"];
      assert(key);
      const prior = postRequests.get(session.label) ?? [];
      prior.push({ key, at: Date.now() });
      postRequests.set(session.label, prior);
      if (!arrivals.has(session.label)) arrivals.set(session.label, Date.now());
      if (arrivals.size === 80) allArrived.resolve();
      // Prove every student request arrives before the server sends any acknowledgement.
      await Promise.race([allArrived.promise, wait(3000, undefined, { ref: false })]);
      assert.equal(arrivals.size, 80, "submissions must arrive concurrently");
      if (session.label === 1 && prior.length === 1) {
        return finish(429, { detail: session.password }, { "Retry-After": "1" });
      }
      if (faulty && session.label === 3) return finish(409, { detail: session.password });
      let entries = owners.get(session.label);
      if (!entries) {
        const make = () => ({
          id: randomUUID(),
          author: session.label,
          receivedAt: new Date().toISOString(),
        });
        entries = [make()];
        if (faulty && session.label === 1) entries.push(make());
        owners.set(session.label, entries);
      }
      judgeReadyAt = stallJudge ? null : Date.now() + 20;
      if (faulty && session.label === 4 && prior.length === 1) {
        return finish(502, { detail: session.password });
      }
      if (faulty && session.label === 5 && prior.length === 1) {
        response.destroy();
        return;
      }
      return finish(202, { id: entries[0].id, labId, state: "queued" });
    } catch (error) {
      violations.push(error);
      send(response, 500, {});
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    credentials,
    accounts,
    arrivals,
    ownedHistoryReads,
    postRequests,
    violations,
    peakLogins: () => peakLogins,
  };
}

for (const faulty of [false, true]) {
  test(
    faulty
      ? "reports refused, failed, retried and duplicate submissions"
      : "runs an 80-student burst against the HTTP contract",
    async (t) => {
      const mock = await mockDeployment(t, { faulty });
      const logs = [];
      const report = await runLoad(mock, {
        runMs: 7_000,
        reportSlackMs: 0,
        submissionHeadroomMs: 1000,
        pollMs: 30,
        auditIntervalMs: 100,
        log: (event) => logs.push(event),
      });
      assert.deepEqual(mock.violations, []);
      assert.equal(report.status, faulty ? "failed" : "passed");
      assert.equal(report.startCommit, commit);
      assert.equal(report.endCommit, commit);
      assert.equal(report.initialSent, 80);
      assert(report.initialSendSpreadMs <= 10_000);
      assert.equal(mock.arrivals.size, 80);
      assert(Math.max(...mock.arrivals.values()) - Math.min(...mock.arrivals.values()) <= 10_000);
      assert(mock.peakLogins() > 1 && mock.peakLogins() <= 6);
      assert.equal(mock.ownedHistoryReads.size, 80);
      assert.equal(report.historiesReconciled, true);
      assert.equal(report.labSubmissionsObserved, 80);
      assert.equal(report.accepted, faulty ? 79 : 80);
      assert.equal(report.finalJudgeResults, faulty ? 78 : 80);
      assert.equal(report.latencyMs.samples, report.finalJudgeResults);
      assert.equal(report.queueAndOpenModelReservationsDrained, true);
      assert(report.queue.judge.drainMsFromFirstReceipt >= 0);
      assert.equal(report.model.submissions, 77);
      assert.equal(report.model.costMicros, 19_250);
      assert.equal(report.model.capBlockedSubmissions, 3);
      assert.equal(report.duplicateSubmissions, faulty ? 1 : 0);
      assert.equal(report.http5xx, faulty ? 1 : 0);
      assert.deepEqual(report.failedByStatus, faulty ? { 409: 1, "infrastructure-failed": 1 } : {});
      assert.equal(report.attemptsByStatus[429], 1);
      const [initial, retry] = mock.postRequests.get(1);
      assert.equal(initial.key, retry.key);
      assert(retry.at - initial.at >= 1000);
      if (faulty) {
        assert.equal(report.attemptsByStatus[502], 1);
        assert.equal(report.attemptsByStatus.NETWORK_ERROR, 1);
        assert.equal(report.model.unknownCostMicros, 500);
        assert.equal(mock.postRequests.get(4)[0].key, mock.postRequests.get(4)[1].key);
        assert.equal(mock.postRequests.get(5)[0].key, mock.postRequests.get(5)[1].key);
      }
      const output = JSON.stringify(logs);
      for (const { email, password, token, csrf } of mock.accounts) {
        for (const sensitive of [email, password, token, csrf]) assert(!output.includes(sensitive));
      }
    },
  );
}

test("emits a final partial result at the work deadline", async (t) => {
  const mock = await mockDeployment(t, { stallJudge: true });
  const logs = [];
  const report = await runLoad(mock, {
    runMs: 2500,
    reportSlackMs: 250,
    submissionHeadroomMs: 500,
    pollMs: 30,
    auditIntervalMs: 100,
    log: (event) => logs.push(event),
  });
  assert.deepEqual(mock.violations, []);
  assert.equal(report.status, "failed");
  assert.equal(report.stoppedAt, "deadline");
  assert.equal(report.accepted, 80);
  assert.equal(report.finalJudgeResults, 0);
  assert.equal(report.unfinished, 80);
  assert.equal(report.queue.judge.depth, 80);
  assert.equal(report.queue.judge.drainMsFromFirstReceipt, null);
  assert.equal(report.queueAndOpenModelReservationsDrained, false);
  assert.equal(logs.at(-1), report);
});

test("keeps credentials on the configured origin when it sends a redirect", async (t) => {
  let followed = false;
  const server = createServer(async (request, response) => {
    for await (const chunk of request) void chunk;
    if (request.url === "/login") {
      response.writeHead(307, { Location: `/redirect-target` });
    } else {
      followed = true;
    }
    response.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const request = createClient(`http://127.0.0.1:${server.address().port}`, {}, () => 2000);
  const { status } = await request("login", "/login", { body: makeAccount("redirect-test") });
  assert.equal(status, 307);
  assert.equal(followed, false);
});

test("validates eighty distinct accounts and accepts both Retry-After formats", async (t) => {
  const mock = await mockDeployment(t);
  const config = JSON.parse(mock.credentials);
  config.students[79] = { ...config.students[0], email: config.students[0].email.toUpperCase() };
  assert.throws(() => readConfig(mock.baseUrl, JSON.stringify(config)), /INVALID_LOAD_CREDENTIALS/);
  assert.throws(() => readConfig("http://mock.invalid", mock.credentials), /INVALID_BASE_URL/);
  const now = Date.parse("2026-12-13T00:00:00Z");
  assert.equal(retryAfterMs("2", now), 2000);
  assert.equal(retryAfterMs("Sun, 13 Dec 2026 00:00:04 GMT", now), 4000);
  assert.equal(retryAfterMs(null, now), null);
});
