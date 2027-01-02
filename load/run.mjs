/* global console, process */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import {
  createClient,
  isId,
  LoadError,
  mapLimit,
  readConfig,
  readHistory,
  readMetrics,
  requestWithRetry,
  studentCount,
} from "./api.mjs";
import { summarize } from "./report.mjs";

const timestamp = () => new Date().toISOString();
const terminal = (row) => row.state === "judged" || row.state === "infrastructure-failed";
const print = (event) => console.log(JSON.stringify(event));

async function login(request, remaining, credentials) {
  const { status, data, headers } = await requestWithRetry(
    () =>
      request("login", "/v2/auth/login", {
        body: { email: credentials.email, password: credentials.password },
      }),
    remaining,
    { transientRetries: 1 },
  );
  if (status !== 200) return { status };
  const cookie = headers
    .getSetCookie()
    .map((line) => line.split(";", 1)[0])
    .find((pair) => pair.startsWith("leetkob_session=") && pair.length > "leetkob_session=".length);
  if (!cookie || typeof data?.csrfToken !== "string" || !data.csrfToken || !isId(data.user?.id)) {
    return { status: "INVALID_RESPONSE" };
  }
  return { status, session: { cookie, csrf: data.csrfToken, id: data.user.id } };
}

async function signIn(request, remaining, config, run) {
  const entries = [
    { credentials: config.ta, role: "ta", member: true, label: "ta" },
    { credentials: config.observer, role: "student", member: false, label: "observer" },
    ...config.students.map((credentials, index) => ({
      credentials,
      role: "student",
      member: true,
      label: index + 1,
    })),
  ];
  const logins = await mapLimit(entries, 6, async (entry) => {
    const result = await login(request, remaining, entry.credentials);
    if (result.status !== 200) return result;
    const { session } = result;
    const { status, data } = await requestWithRetry(
      () => request("membership", "/v2/auth/me", { session }),
      remaining,
      { transientRetries: 1 },
    );
    if (status !== 200) return { status };
    if (
      !Array.isArray(data?.classes) ||
      data.user?.id !== session.id ||
      data.user.role !== entry.role
    ) {
      return { status: "UNEXPECTED_ACCOUNT" };
    }
    const eligible = entry.member
      ? data.classes.some((item) => item?.id === config.classId)
      : data.classes.length === 0;
    return eligible ? result : { status: "UNEXPECTED_MEMBERSHIP" };
  });
  const failed = logins.findIndex(({ status }) => status !== 200);
  if (failed !== -1)
    throw new LoadError(`PREFLIGHT_${logins[failed].status}`, entries[failed].label);
  const sessions = logins.map(({ session }) => session);
  if (new Set(sessions.map(({ id }) => id)).size !== entries.length) {
    throw new LoadError("DUPLICATE_ACCOUNT_IDS");
  }
  const [ta, observer, ...studentSessions] = sessions;
  run.accounts.forEach((account, index) => {
    account.session = studentSessions[index];
  });
  return { ta, observer };
}

async function readVersion(request, until) {
  const { status, data } = await request("version", "/version", { until });
  return status === 200 && typeof data?.commit === "string" && /^[0-9a-f]{40}$/i.test(data.commit)
    ? data.commit.toLowerCase()
    : null;
}

async function submit(request, path, account, labId, source, until, remaining) {
  const key = randomUUID();
  await requestWithRetry(
    async () => {
      let sentAt = null;
      const result = await request("submit", path, {
        body: { source },
        session: account.session,
        key,
        until,
        onSend() {
          sentAt = timestamp();
          account.firstSentAt ??= sentAt;
          account.firstSentMs ??= performance.now();
        },
      });
      let { status } = result;
      if (status === 202) {
        const { data } = result;
        if (isId(data?.id) && data.labId === labId && data.state === "queued") {
          account.acknowledgedId = data.id;
        } else {
          status = "INVALID_ACKNOWLEDGEMENT";
        }
      }
      account.attempts.push({ sentAt, status });
      return { ...result, status };
    },
    () => remaining(until),
    { transientRetries: 2 },
  );
}

function observe(run, rows) {
  const observedMs = performance.now();
  const observedAt = timestamp();
  for (const row of rows.values()) {
    const previous = run.observations.get(row.id);
    if (!previous || !terminal(previous)) {
      run.observations.set(row.id, { ...row, observedMs, observedAt });
    }
  }
}

async function reconcile(run, request, path) {
  await mapLimit(run.accounts, 8, async (account) => {
    const { rows, status } = await readHistory(
      request,
      "studentHistory",
      path,
      account.session,
      run.labId,
    );
    if (!rows) {
      account.auditStatus = status;
      return;
    }
    const entries = [...rows.values()].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    account.ownedIds = entries.map(({ id }) => id);
    account.auditStatus = 200;
    observe(run, rows);
  });
}

function historiesMatch(accounts, labRows) {
  if (!labRows || !accounts.every(({ ownedIds, auditStatus }) => ownedIds && auditStatus === 200))
    return false;
  const rowIds = accounts.flatMap(({ ownedIds }) => ownedIds);
  return (
    rowIds.length === labRows.size &&
    new Set(rowIds).size === rowIds.length &&
    rowIds.every((id) => labRows.has(id)) &&
    accounts.every(
      ({ acknowledgedId, ownedIds }) => !acknowledgedId || ownedIds.includes(acknowledgedId),
    )
  );
}

async function monitor(run, options) {
  const { request, path, ta, observer, remaining, pollMs, auditIntervalMs } = options;
  let nextAudit = 0;
  while (remaining() > 0) {
    const taHistory = await readHistory(request, "judgeStatus", path, ta, run.labId);
    if (taHistory.rows) {
      run.labRows = taHistory.rows;
      observe(run, taHistory.rows);
    }
    const allRowsTerminal = taHistory.rows && [...taHistory.rows.values()].every(terminal);
    if (
      run.postsDone &&
      (allRowsTerminal || remaining() < 60_000) &&
      performance.now() >= nextAudit
    ) {
      if (!historiesMatch(run.accounts, run.labRows)) {
        await reconcile(run, request, path);
      }
      nextAudit = performance.now() + auditIntervalMs;
    }
    run.historiesReconciled = historiesMatch(run.accounts, run.labRows);
    const postsAlreadyDone = run.postsDone;
    const metrics = await readMetrics(request, observer, run.labId);
    if (metrics.data) {
      run.metrics = metrics.data;
      run.metricsAfterPosts = postsAlreadyDone;
    }
    run.drained =
      postsAlreadyDone &&
      Boolean(metrics.data) &&
      metrics.data.queue.judge.depth === 0 &&
      metrics.data.queue.check.depth === 0 &&
      metrics.data.model.pendingReservations === 0;
    if (run.historiesReconciled && allRowsTerminal && run.drained) {
      // An aborted acknowledgement may race a commit. Allow the server's admission
      // lease to expire before treating a missing row as a permanent loss.
      const possiblyLate = run.accounts.some(
        (account) =>
          !account.ownedIds.length &&
          account.attempts.some(
            ({ status }) =>
              status >= 500 ||
              [
                "NETWORK_ERROR",
                "REQUEST_TIMEOUT",
                "INVALID_RESPONSE",
                "INVALID_ACKNOWLEDGEMENT",
              ].includes(status),
          ),
      );
      if (!possiblyLate || performance.now() - run.postsDoneAt >= 30_000) return true;
    }
    const delay = Math.min(pollMs, remaining());
    if (delay > 0) await wait(delay);
  }
  return false;
}

export async function runLoad(
  { baseUrl, credentials },
  {
    runMs = 870_000,
    reportSlackMs = 10_000,
    submissionHeadroomMs = 35_000,
    pollMs = 3000,
    auditIntervalMs = 15_000,
    log = print,
  } = {},
) {
  const start = performance.now();
  const until = start + runMs;
  const remaining = (deadline = until) => Math.max(0, deadline - performance.now());
  const run = {
    startedAt: timestamp(),
    origin: null,
    startCommit: null,
    endCommit: null,
    labId: null,
    stage: "config",
    error: null,
    requestStatuses: {},
    observations: new Map(),
    labRows: null,
    metrics: null,
    metricsAfterPosts: false,
    drained: false,
    historiesReconciled: false,
    complete: false,
    postsDone: false,
    accounts: Array.from({ length: studentCount }, (_, index) => ({
      number: index + 1,
      firstSentAt: null,
      firstSentMs: null,
      acknowledgedId: null,
      ownedIds: null,
      attempts: [],
    })),
  };
  let request;
  const progress = (event) =>
    log({
      event,
      at: timestamp(),
      stage: run.stage,
      baseUrl: run.origin,
      commit: run.startCommit,
      labId: run.labId,
      acknowledged: run.accounts.filter(({ acknowledgedId }) => acknowledgedId).length,
      judged: [...run.observations.values()].filter(({ state }) => state === "judged").length,
      queueDepth: run.metrics
        ? {
            judge: run.metrics.queue.judge.depth,
            check: run.metrics.queue.check.depth,
          }
        : null,
    });
  const interval = globalThis.setInterval(() => progress("load_progress"), 15_000);
  try {
    const config = readConfig(baseUrl, credentials);
    run.origin = config.origin;
    request = createClient(run.origin, run.requestStatuses, remaining);
    progress("load_started");
    run.stage = "fixtures";
    const [source, labFixture] = await Promise.all([
      readFile(new URL("./solution.cpp", import.meta.url), "utf8"),
      readFile(new URL("./lab.json", import.meta.url), "utf8").then(JSON.parse),
    ]);
    run.stage = "version";
    run.startCommit = await readVersion(request);
    run.stage = "login-and-membership";
    const { ta, observer } = await signIn(request, remaining, config, run);
    run.stage = "create-lab";
    const now = Date.now();
    const labBody = {
      ...labFixture,
      title: `PA5 load ${run.startedAt} (${randomUUID().slice(0, 8)})`,
      opensAt: new Date(now - 300_000).toISOString(),
      deadline: new Date(now + 3_600_000).toISOString(),
    };
    const key = randomUUID();
    const { status, data } = await requestWithRetry(
      () =>
        request("createLab", `/v2/classes/${config.classId}/labs`, {
          body: labBody,
          key,
          session: ta,
        }),
      remaining,
      { transientRetries: 2 },
    );
    if (status !== 201 || !isId(data?.id) || data.classId !== config.classId) {
      throw new LoadError(status === 201 ? "INVALID_LAB_RESPONSE" : `CREATE_LAB_${status}`);
    }
    run.labId = data.id;
    run.stage = "metrics-preflight";
    const baseline = await readMetrics(request, observer, run.labId);
    if (baseline.status !== 200) throw new LoadError(`METRICS_${baseline.status}`);
    if (
      baseline.data.queue.judge.depth ||
      baseline.data.queue.check.depth ||
      baseline.data.model.calls
    ) {
      throw new LoadError("LAB_METRICS_NOT_EMPTY");
    }
    const submitUntil = until - submissionHeadroomMs;
    if (!remaining(submitUntil)) throw new LoadError("NO_TIME_FOR_SUBMISSIONS");
    run.stage = "submitting-and-monitoring";
    const path = `/v2/labs/${run.labId}/submissions`;
    progress("load_release");
    // Each submit starts its first fetch synchronously before awaiting a response.
    // The preparation pool is deliberately outside this burst.
    const posting = Promise.all(
      run.accounts.map((account) =>
        submit(request, path, account, run.labId, source, submitUntil, remaining),
      ),
    ).then(() => {
      run.postsDone = true;
      run.postsDoneAt = performance.now();
    });
    try {
      run.complete = await monitor(run, {
        request,
        path,
        ta,
        observer,
        remaining,
        pollMs,
        auditIntervalMs,
      });
    } finally {
      await posting;
    }
    run.stage = run.complete ? "complete" : "deadline";
  } catch (error) {
    run.error =
      error instanceof LoadError
        ? { code: error.code, account: error.account }
        : { code: "UNEXPECTED_RUN_ERROR", account: null };
  } finally {
    globalThis.clearInterval(interval);
  }
  if (run.labId) run.endCommit = await readVersion(request, until + reportSlackMs);
  const result = summarize(run, timestamp(), Math.round(performance.now() - start));
  log(result);
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const credentials = process.env.LOAD_CREDENTIALS;
  delete process.env.LOAD_CREDENTIALS;
  const report = await runLoad({ baseUrl: process.env.BASE_URL, credentials });
  if (report.status !== "passed") process.exitCode = 1;
}
