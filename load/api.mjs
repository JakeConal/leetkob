/* global AbortSignal, fetch */
import { setTimeout as wait } from "node:timers/promises";
import { URL } from "node:url";

export const studentCount = 80;
export const isId = (value) =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export class LoadError extends Error {
  constructor(code, account = null) {
    super(code);
    this.code = code;
    this.account = account;
  }
}

export function readConfig(baseUrl, rawCredentials) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new LoadError("INVALID_BASE_URL");
  }
  const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new LoadError("INVALID_BASE_URL");
  }
  let config;
  try {
    config = JSON.parse(rawCredentials);
  } catch {
    throw new LoadError("INVALID_LOAD_CREDENTIALS");
  }
  const accounts = [
    config?.ta,
    config?.observer,
    ...(Array.isArray(config?.students) ? config.students : []),
  ];
  const validAccount = (account) =>
    typeof account?.email === "string" &&
    /^[^\s@]+@[^\s@]+$/.test(account.email.trim()) &&
    typeof account.password === "string" &&
    account.password.length > 0;
  if (
    !isId(config?.classId) ||
    accounts.length !== studentCount + 2 ||
    !accounts.every(validAccount) ||
    new Set(accounts.map(({ email }) => email.trim().toLowerCase())).size !== accounts.length
  ) {
    throw new LoadError("INVALID_LOAD_CREDENTIALS");
  }
  return { ...config, origin: url.origin };
}

export function retryAfterMs(header, now = Date.now()) {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

export function count(bucket, status) {
  bucket[status] = (bucket[status] ?? 0) + 1;
}

// Discard server error bodies and sanitize transport errors. Never follow redirects
// from a request that may contain a password, cookie, or CSRF token.
export function createClient(origin, requestStatuses, remaining) {
  return async function request(phase, path, { body, session, key, until, onSend } = {}) {
    const timeLeft = remaining(until);
    if (timeLeft <= 0) return { status: "RUN_DEADLINE" };
    const signal = AbortSignal.timeout(Math.max(1, Math.ceil(Math.min(timeLeft, 25_000))));
    const headers = { Origin: origin, Accept: "application/json" };
    if (session) {
      headers.Cookie = session.cookie;
      if (body !== undefined) headers["X-CSRF-Token"] = session.csrf;
    }
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    const note = (status) => count((requestStatuses[phase] ??= {}), status);
    let response;
    try {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      onSend?.();
      response = await fetch(new URL(path, origin), {
        method: payload === undefined ? "GET" : "POST",
        headers,
        body: payload,
        redirect: "manual",
        signal,
      });
      note(response.status);
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        return { status: response.status, retryAfter: response.headers.get("Retry-After") };
      }
      return {
        status: response.status,
        data: await response.json(),
        headers: response.headers,
      };
    } catch (error) {
      const status = signal.aborted
        ? "REQUEST_TIMEOUT"
        : error instanceof SyntaxError
          ? "INVALID_RESPONSE"
          : "NETWORK_ERROR";
      note(status);
      return { status };
    }
  };
}

export async function mapLimit(values, concurrency, task) {
  let index = 0;
  const results = new Array(values.length);
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (index < values.length) {
        const current = index++;
        results[current] = await task(values[current], current);
      }
    }),
  );
  return results;
}

export async function requestWithRetry(send, remaining, { transientRetries = 0 } = {}) {
  let rateLimits = 0;
  let transientFailures = 0;
  while (true) {
    const result = await send();
    let delay;
    if (result.status === 429) {
      delay = retryAfterMs(result.retryAfter) ?? Math.min(1000 * 2 ** rateLimits, 5000);
      rateLimits++;
    } else if (
      (result.status >= 500 || ["NETWORK_ERROR", "REQUEST_TIMEOUT"].includes(result.status)) &&
      transientFailures < transientRetries
    ) {
      delay = 500 * 2 ** transientFailures;
      transientFailures++;
    } else {
      return result;
    }
    // A zero delay is allowed by Retry-After. Keep a floor to bound retry traffic.
    delay = Math.max(100, delay);
    if (delay >= remaining()) return result;
    await wait(delay);
  }
}

const verdicts = new Set(["AC", "WA", "TLE", "CE", "RE", "MLE"]);
export async function readHistory(request, phase, path, session, labId) {
  const rows = new Map();
  const seenCursors = new Set();
  let cursor = null;
  do {
    const query = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : "?limit=100";
    const { status, data } = await request(phase, path + query, { session });
    if (status !== 200) return { status };
    if (!Array.isArray(data?.items)) return { status: "INVALID_RESPONSE" };
    for (const row of data.items) {
      if (
        !isId(row?.id) ||
        row.labId !== labId ||
        !Number.isFinite(Date.parse(row.receivedAt)) ||
        !["queued", "judging", "judged", "infrastructure-failed"].includes(row.state) ||
        (row.state === "judged" && !verdicts.has(row.judge?.verdict)) ||
        rows.has(row.id)
      ) {
        return { status: "INVALID_RESPONSE" };
      }
      rows.set(row.id, {
        id: row.id,
        receivedAt: row.receivedAt,
        state: row.state,
        verdict: row.judge?.verdict ?? null,
      });
    }
    cursor = data.nextCursor;
    if (cursor !== null && (typeof cursor !== "string" || !cursor || seenCursors.has(cursor))) {
      return { status: "INVALID_RESPONSE" };
    }
    seenCursors.add(cursor);
  } while (cursor);
  return { status: 200, rows };
}

const metricsFields = [
  "calls",
  "submissions",
  "errors",
  "timeouts",
  "capBlockedSubmissions",
  "costMicros",
  "reservedMicros",
  "pendingReservations",
  "unknownCostReservations",
  "unknownCostMicros",
  "chargedMicros",
  "capMicros",
];
const nonnegativeInteger = (value) => Number.isSafeInteger(value) && value >= 0;

export async function readMetrics(request, session, labId) {
  const { status, data } = await request("labMetrics", `/v2/operations/metrics?labId=${labId}`, {
    session,
  });
  if (status !== 200) return { status };
  const queue = {};
  for (const name of ["judge", "check"]) {
    const entry = data?.queue?.[name];
    if (
      !nonnegativeInteger(entry?.depth) ||
      (entry.oldestAgeSeconds !== null &&
        (!Number.isFinite(entry.oldestAgeSeconds) || entry.oldestAgeSeconds < 0)) ||
      (entry.drainedAt !== null && !Number.isFinite(Date.parse(entry.drainedAt)))
    ) {
      return { status: "INVALID_RESPONSE" };
    }
    queue[name] = {
      depth: entry.depth,
      oldestAgeSeconds: entry.oldestAgeSeconds,
      drainedAt: entry.drainedAt,
    };
  }
  if (
    data?.labId !== labId ||
    !Number.isFinite(Date.parse(data.observedAt)) ||
    !metricsFields.every((field) => nonnegativeInteger(data?.model?.[field]))
  ) {
    return { status: "INVALID_RESPONSE" };
  }
  return {
    status: 200,
    data: {
      observedAt: data.observedAt,
      queue,
      model: Object.fromEntries(metricsFields.map((field) => [field, data.model[field]])),
    },
  };
}
