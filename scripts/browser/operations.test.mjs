/* global document, window */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import process from "node:process";
import { after, before, test } from "node:test";
import { URL } from "node:url";

const origin = new URL(process.env.OPERATIONS_TEST_ORIGIN ?? "http://127.0.0.1:31073");
assert.equal(origin.protocol, "http:");
assert.equal(origin.hostname, "127.0.0.1");
assert.ok(
  process.env.TA_PUBLISH_PLAYWRIGHT_DIR,
  "Set TA_PUBLISH_PLAYWRIGHT_DIR to the tool directory.",
);
const requirePlaywright = createRequire(
  resolve(process.env.TA_PUBLISH_PLAYWRIGHT_DIR, "package.json"),
);
const { chromium } = requirePlaywright("playwright");
const { expect } = requirePlaywright("playwright/test");

const labId = "1b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";
const submissionId = "57000000-0000-4000-8000-000000000001";
const missingId = "57000000-0000-4000-8000-000000000002";
const traceId = "57000000-0000-4000-8000-000000000003";
const windowStart = "2026-12-13T01:00:00.000Z";
const windowEnd = "2026-12-13T01:15:00.000Z";
const observedAt = "2026-12-13T01:16:00.000Z";
const path = "/live/operations";
const metricsPath = "/v2/operations/metrics";
const alertsPath = "/v2/operations/alerts";
const submissionPath = "/v2/operations/submissions/";

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function openOperations(t, role, partial = false) {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 1440, height: 950 },
  });
  t.after(() => context.close());
  const requests = [];
  const denied = role === "guest" ? 401 : role === "observer" ? null : 403;
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push({ method: request.method(), url });
    const problem = (status) =>
      route.fulfill({
        status,
        contentType: "application/problem+json",
        json: { status, detail: "PRIVATE_PROBLEM_DETAIL" },
      });
    if (url.pathname === "/v2/auth/me" && role !== "guest") {
      return route.fulfill({
        json: {
          user: {
            id: submissionId,
            displayName: "Synthetic account",
            role: role === "admin" ? "admin" : "student",
          },
          classes: [],
        },
      });
    }
    if (denied) return problem(denied);
    if (url.pathname === metricsPath) {
      const selectedLab = url.searchParams.get("labId");
      return route.fulfill({
        json: {
          from: url.searchParams.get("from") ?? windowStart,
          to: url.searchParams.get("to") ?? windowEnd,
          observedAt,
          labId: selectedLab,
          requests: { count: 441, ratePerSecond: 0.49, clientErrors: 16, serverErrors: 3 },
          queue: {
            judge: { depth: 4, oldestAgeSeconds: 31.2, drainedAt: windowEnd },
            check: { depth: 0, oldestAgeSeconds: null, drainedAt: null },
          },
          judge: { count: 144, p50Ms: 66, p95Ms: 155 },
          model: {
            calls: 36,
            submissions: 28,
            errors: 1,
            timeouts: 2,
            capBlockedSubmissions: 1,
            p50Ms: 30,
            p95Ms: 49,
            costMicros: 171,
            reservedMicros: 32,
            pendingReservations: 2,
            unknownCostMicros: 16,
            unknownCostReservations: 1,
            settledToDateMicros: 181,
            chargedMicros: 219,
            capMicros: selectedLab ? 250000 : null,
          },
          findings: { total: 80, unsure: 3, unsureShare: 0.0375 },
        },
      });
    }
    if (url.pathname === alertsPath) {
      return route.fulfill({
        json: {
          slo: {
            state: "firing",
            target: 0.95,
            thresholdSeconds: 60,
            windowMinutes: 15,
            evaluatedAt: observedAt,
            windowStart,
            windowEnd,
            total: 4,
            good: 3,
            ratio: 0.75,
          },
          history: [
            {
              id: 1,
              firedAt: observedAt,
              resolvedAt: null,
              windowStart,
              windowEnd,
              total: 4,
              good: 3,
              ratio: 0.75,
            },
          ],
        },
      });
    }
    if (url.pathname === `${submissionPath}${submissionId}`) {
      const steps = [
        "http.request",
        "judge.queue",
        "judge.sandbox",
        "judge.store",
        "check.queue",
        "check.hard_rules",
        "model.call",
        "check.store",
      ];
      if (partial) {
        partial = false;
        steps.splice(4);
      }
      const spans = steps.map((name, index) => ({
        traceId,
        spanId: `58000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        parentSpanId:
          index === 0 ? null : `58000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        service: index === 0 ? "api" : "worker",
        name,
        startedAt: `2026-12-13T01:15:01.00${index}Z`,
        endedAt: `2026-12-13T01:15:01.10${index}Z`,
        durationMs: 100,
        status: "ok",
        attempt: index === 0 ? null : 1,
        ...(name === "judge.store" ? { verdict: "AC" } : {}),
        ...(name === "model.call"
          ? {
              modelAttempt: 1,
              model: "synthetic-model",
              inputTokens: 17,
              outputTokens: 4,
              costMicros: 83,
            }
          : {}),
        prompt: "PRIVATE_PROMPT",
      }));
      const logs = spans.map((span) => ({
        time: span.endedAt,
        level: "info",
        service: span.service,
        submissionId,
        traceId,
        event: span.name,
        status: span.status,
        attempt: span.attempt,
        source: "PRIVATE_SOURCE",
      }));
      return route.fulfill({ json: { submissionId, spans, logs } });
    }
    return problem(404);
  });
  const page = await context.newPage();
  await page.goto(path);
  return { page, requests };
}

test("observer can inspect metrics, filter by lab, open a trace and inspect the alert window", async (t) => {
  const { page, requests } = await openOperations(t, "observer");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
  await expect(main.getByText("0.49 requests/s")).toBeVisible();
  await expect(main.getByText("31.2 s")).toBeVisible();
  await expect(main.getByText("3.75% unsure")).toBeVisible();
  await expect(main.getByText("Alert firing")).toBeVisible();
  await expect(main.getByText("75% (3 / 4)")).toHaveCount(2);
  await expect(main.getByText("$0.000171 settled in window")).toBeVisible();

  await main.getByLabel("Lab ID (optional)").fill(labId.toUpperCase());
  await main.getByLabel("Time window").selectOption("15m");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(main.getByText("$0.000181 settled against a $0.25 lab cap")).toBeVisible();
  await expect(main.getByText("$0.000219 used to date, including budget holds.")).toBeVisible();
  const filteredRead = requests.find(
    ({ url }) => url.pathname === metricsPath && url.searchParams.get("labId") === labId,
  );
  assert.ok(filteredRead?.url.searchParams.has("from"));

  await main.getByLabel("Submission ID", { exact: true }).fill("not-a-uuid");
  await main.getByRole("button", { name: "Find submission" }).click();
  await expect(main.getByText("Enter a complete submission ID.")).toBeVisible();
  assert.equal(
    requests.some(({ url }) => url.pathname.startsWith(submissionPath)),
    false,
  );
  await main.getByLabel("Submission ID", { exact: true }).fill(submissionId);
  await main.getByRole("button", { name: "Find submission" }).click();
  await expect(main.getByRole("heading", { name: "Structured logs" })).toBeVisible();
  await expect(main.getByText("HTTP request", { exact: true })).toBeVisible();
  await expect(main.getByText("Sandbox judge", { exact: true })).toBeVisible();
  await expect(main.getByText("Hard rules", { exact: true })).toBeVisible();
  await expect(main.getByText("Store checker verdict", { exact: true })).toBeVisible();
  await main.getByText("Model call", { exact: true }).click();
  await expect(main.getByText("synthetic-model")).toBeVisible();
  await expect(main.getByText("Input tokens")).toBeVisible();
  await expect(main.getByText("$0.000083")).toBeVisible();
  await expect(main.getByText(/PRIVATE_/)).toHaveCount(0);

  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      false,
      `overflow at ${width}px`,
    );
  }

  await main.getByLabel("Submission ID", { exact: true }).fill(missingId);
  await main.getByRole("button", { name: "Find submission" }).click();
  await expect(main.getByText("No telemetry was found for this ID.")).toBeVisible();
  await expect(main.getByText("synthetic-model")).toHaveCount(0);
  await expect(main.getByText("PRIVATE_PROBLEM_DETAIL")).toHaveCount(0);
  await main.getByRole("button", { name: "View metrics for this window" }).click();
  await expect(main.getByLabel("Time window")).toHaveValue("custom");
  await expect(main.getByRole("heading", { name: "Service metrics" })).toBeFocused();
  await expect(main.getByText("All labs", { exact: true })).toBeVisible();
  assert.ok(
    requests.some(
      ({ url }) =>
        url.pathname === metricsPath &&
        url.searchParams.get("from") === windowStart &&
        url.searchParams.get("to") === windowEnd &&
        !url.searchParams.has("labId"),
    ),
  );
  await page.setViewportSize({ width: 320, height: 920 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
    "custom range overflows at 320px",
  );
  assert.ok(requests.every(({ method }) => method === "GET"));
});

test("signed-out visitors and other roles cannot open the dashboard controls", async (t) => {
  for (const [role, name] of [
    ["guest", "Sign in to monitor LeeTKOB"],
    ["student", "Observer access required"],
    ["admin", "Observer access required"],
  ]) {
    const { page } = await openOperations(t, role);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name })).toBeVisible();
    await expect(main.getByLabel("Submission ID")).toHaveCount(0);
    await expect(main.getByText(/PRIVATE_/)).toHaveCount(0);
  }
});

test("a fresh lookup follows the checker without closing expanded spans", async (t) => {
  const { page, requests } = await openOperations(t, "observer", true);
  const main = page.getByRole("main");
  await main.getByLabel("Submission ID", { exact: true }).fill(submissionId);
  await main.getByRole("button", { name: "Find submission" }).click();
  const summary = main.getByLabel("Primary trace summary");
  await expect(summary).toContainText("Not recorded");
  await main.getByText("Store judge result", { exact: true }).click();
  await expect(main.getByText("Verdict", { exact: true })).toBeVisible();
  await expect(summary).toContainText("1 · 0 timed out", { timeout: 8000 });
  await expect(summary).not.toContainText("Not recorded");
  await expect(main.getByText("Verdict", { exact: true })).toBeVisible();
  assert.equal(requests.filter(({ url }) => url.pathname.startsWith(submissionPath)).length, 2);
});
