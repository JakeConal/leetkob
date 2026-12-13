/* global document, process, window */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { URL } from "node:url";

const origin = new URL(process.env.TA_PUBLISH_TEST_ORIGIN ?? "http://127.0.0.1:31061");
assert.equal(origin.hostname, "127.0.0.1", "Use the local Next.js server for this fixture.");
assert.equal(origin.protocol, "http:");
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
const labApi = `/v2/labs/${labId}`;
const reviewUrl = new URL(`/live/labs/${labId}/reviews`, origin);
const csrf = "synthetic-publish-browser-csrf";
const problemDetail = "All required reviews must be resolved before marks can be published.";
const lab = {
  id: labId,
  classId: "class-a",
  title: "Sorting lab",
  statement: "Sort values.",
  opensAt: "2023-01-01T00:00:00Z",
  deadline: "2024-01-01T00:00:00Z",
  revision: 1,
  modelNotice: "Accepted code may be checked.",
  constraints: [],
  sampleTests: [],
  limits: { cpuSeconds: 1, memoryMiB: 64 },
};

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function openReview(t, options = {}) {
  const page = await browser.newPage({ viewport: { width: options.width ?? 1100, height: 800 } });
  t.after(() => page.close());
  const requests = [];
  let published = false;
  await page.addInitScript((token) => {
    window.sessionStorage.setItem("leetkob.live.csrf", token);
  }, csrf);
  await page.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/v2/auth/me" && request.method() === "GET") {
      return route.fulfill({
        json: {
          user: {
            id: options.role === "admin" ? "admin" : "ta-a",
            displayName: "Synthetic review observer",
            role: options.role ?? "ta",
          },
          classes: [{ id: lab.classId, name: "Synthetic class" }],
        },
      });
    }
    if (path === `${labApi}/reviews` && request.method() === "GET") {
      return route.fulfill({
        json: {
          items: [],
          nextCursor: null,
          reviewPending: options.stale && requests.length > 0 ? 1 : (options.reviewPending ?? 0),
          processingPending: options.processingPending ?? false,
        },
      });
    }
    if (path === labApi && request.method() === "GET") {
      return route.fulfill({ json: { ...lab, deadline: options.deadline ?? lab.deadline } });
    }
    if (path === `${labApi}/appeals` && request.method() === "GET") {
      if (published) return route.fulfill({ json: { items: [], nextCursor: null } });
      return route.fulfill({
        status: 409,
        contentType: "application/problem+json",
        json: {
          status: 409,
          type: "https://leetkob.example/problems/grades-not-published",
          detail: "Publish the lab before viewing appeals.",
        },
      });
    }
    if (path === `${labApi}/grades` && request.method() === "GET") {
      return route.fulfill({ json: { items: [], nextCursor: null } });
    }
    if (path === `${labApi}/publish` && request.method() === "POST") {
      requests.push({ headers: request.headers(), body: request.postData() });
      if (options.stale) {
        return route.fulfill({
          status: 409,
          contentType: "application/problem+json",
          json: {
            type: "https://leetkob.example/problems/reviews-pending",
            title: "Reviews pending",
            status: 409,
            detail: problemDetail,
            instance: path,
          },
        });
      }
      published = true;
      return route.fulfill({
        json: {
          labId,
          status: "published",
          publishedAt: "2024-01-02T12:00:00Z",
          publishedBy: "ta-a",
        },
      });
    }
    return route.abort();
  });
  await page.goto(reviewUrl.href);
  return { page, requests };
}

test("the assigned TA sees all three blockers and cannot open confirmation", async (t) => {
  const { page, requests } = await openReview(t, {
    reviewPending: 2,
    processingPending: true,
    deadline: "2099-01-01T00:00:00Z",
  });
  const gate = page.getByRole("region", { name: "Publication blocked" });
  await expect(
    gate.getByText("Submission deadline has not passed.", { exact: true }),
  ).toBeVisible();
  await expect(gate.getByText("Processing incomplete.", { exact: true })).toBeVisible();
  await expect(gate.getByText("Pending reviews: 2", { exact: true })).toBeVisible();
  await expect(gate.getByRole("button", { name: "Publish lab" })).toBeDisabled();
  await expect(page.getByRole("group", { name: "Confirm publication" })).toHaveCount(0);
  assert.equal(requests.length, 0);
});

test("at 320px the keyboard can cancel and deliberately confirm a single Publish", async (t) => {
  const { page, requests } = await openReview(t, { width: 320 });
  const start = page.getByRole("button", { name: "Publish lab" });
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  const confirm = page.getByRole("button", { name: "Publish final grades" });
  await expect(start).toBeEnabled();
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(start).toBeFocused();
  assert.equal(requests.length, 0, "Opening or cancelling confirmation cannot publish.");

  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  const cancelBox = await cancel.boundingBox();
  const confirmBox = await confirm.boundingBox();
  assert.ok(cancelBox && confirmBox, "Both actions must be visible.");
  assert.ok(cancelBox.y + cancelBox.height <= confirmBox.y, "Narrow-screen actions must stack.");
  for (const box of [cancelBox, confirmBox]) {
    assert.ok(box.x >= 0 && box.x + box.width <= 320 && box.height >= 44);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);

  await page.keyboard.press("Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Space");
  const status = page.getByRole("status").filter({ hasText: "Publication complete" });
  await expect(status).toBeFocused();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body, null);
  assert.equal(requests[0].headers["x-csrf-token"], csrf);
  assert.match(requests[0].headers["idempotency-key"], /^[0-9a-f-]{36}$/);
});

test("a server refusal replaces stale readiness and leaves Publish disabled", async (t) => {
  const { page, requests } = await openReview(t, { stale: true });
  await page.getByRole("button", { name: "Publish lab" }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  const gate = page.getByRole("region", { name: "Publication not completed" });
  await expect(gate.getByRole("alert")).toHaveText(problemDetail);
  await expect(page.getByText("Pending reviews: 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab" })).toBeDisabled();
  await expect(page.getByText("Publication complete", { exact: true })).toHaveCount(0);
  assert.equal(requests.length, 1);
});

test("administrator sees the review queue without any publication action", async (t) => {
  const { page, requests } = await openReview(t, { role: "admin", width: 320 });
  await expect(page.getByRole("heading", { name: "Review queue", exact: true })).toBeVisible();
  await expect(page.getByText(/Administrator view · read-only/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish final grades" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Confirm publication" })).toHaveCount(0);
  assert.equal(requests.length, 0);
});
