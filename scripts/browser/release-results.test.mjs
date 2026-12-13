/* global window, document */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import process from "node:process";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { URL } from "node:url";

const origin = new URL(process.env.TA_PUBLISH_TEST_ORIGIN ?? "http://127.0.0.1:31061");
assert.equal(origin.hostname, "127.0.0.1", "Never run publication fixtures on a deployed site.");
assert.equal(origin.protocol, "http:");
assert.ok(process.env.TA_PUBLISH_PLAYWRIGHT_DIR);
const requirePlaywright = createRequire(
  resolve(process.env.TA_PUBLISH_PLAYWRIGHT_DIR, "package.json"),
);
const { chromium } = requirePlaywright("playwright");
const { expect } = requirePlaywright("playwright/test");
const classA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const classB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const labA = "11111111-1111-4111-8111-111111111111";
const labB = "22222222-2222-4222-8222-222222222222";
const csrf = "synthetic-release-browser-csrf";
const summary = (id, classId, title) => ({
  id,
  classId,
  title,
  opensAt: "2023-01-01T00:00:00Z",
  deadline: "2024-01-01T00:00:00Z",
  revision: 1,
});
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function fixture(t, options = {}) {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: options.width ?? 1100, height: 800 },
  });
  t.after(() => context.close());
  const state = {
    role: options.role ?? "ta",
    reviewPending: options.reviewPending ?? 0,
    processingPending: options.processingPending ?? false,
    posts: [],
    reads: [],
    stale: options.stale ?? false,
    reviewsFail: false,
    delayed: options.delayed ?? null,
    signedOut: false,
  };
  await context.addInitScript((token) => {
    if (window.sessionStorage.getItem("synthetic-fixture-started") === null) {
      window.sessionStorage.setItem("leetkob.live.csrf", token);
      window.sessionStorage.setItem("synthetic-fixture-started", "true");
    }
  }, csrf);
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    state.reads.push(path);
    const problem = (status, code) =>
      route.fulfill({
        status,
        contentType: "application/problem+json",
        json: { status, type: `https://leetkob.example/problems/${code}`, detail: code },
      });
    if (state.signedOut) return problem(401, "authentication-required");
    if (path === "/v2/auth/me")
      return route.fulfill({
        json: {
          user: { id: `${state.role}-a`, displayName: "Synthetic User", role: state.role },
          classes: options.noClasses
            ? []
            : [
                { id: classA, name: "Class A" },
                { id: classB, name: "Class B" },
              ],
        },
      });
    if (path === "/v2/auth/logout") {
      state.signedOut = true;
      return route.fulfill({ status: 204 });
    }
    if (path === `/v2/classes/${classA}/labs`)
      return route.fulfill({
        json: {
          items: options.empty
            ? []
            : options.paginated && url.searchParams.has("cursor")
              ? [summary(labB, classA, "Second-page lab")]
              : [
                  {
                    ...summary(labA, classA, "Sorting lab"),
                    deadline: options.deadline ?? "2024-01-01T00:00:00Z",
                  },
                ],
          nextCursor: options.paginated && !url.searchParams.has("cursor") ? "page-two" : null,
        },
      });
    if (path === `/v2/classes/${classB}/labs`)
      return route.fulfill({
        json: { items: [summary(labB, classB, "Searching lab")], nextCursor: null },
      });
    if (/\/reviews$/.test(path)) {
      assert.ok(
        state.role === "ta" || state.role === "admin",
        "Only staff may read private readiness.",
      );
      if (state.delayed && path.includes(labA)) await state.delayed;
      if (state.reviewsFail) return problem(503, "unavailable");
      return route.fulfill({
        json: {
          items: [],
          nextCursor: "more-findings",
          reviewPending: options.delayed && path.includes(labA) ? 0 : state.reviewPending,
          processingPending: state.processingPending,
        },
      });
    }
    if (/\/appeals$/.test(path)) return problem(409, "grades-not-published");
    if (/\/publish$/.test(path)) {
      assert.equal(state.role, "ta", "Only the assigned TA may publish.");
      state.posts.push({ path, headers: request.headers(), body: request.postData() });
      if (options.refreshFailsAfterSuccess) state.reviewsFail = true;
      if (options.alreadyPublished) return problem(409, "lab-already-published");
      if (options.transportFail && state.posts.length === 1) return route.abort("failed");
      if (options.ambiguousFailure === "503" && state.posts.length === 1) {
        return problem(503, "service-unavailable");
      }
      if (options.ambiguousFailure === "malformed" && state.posts.length === 1) {
        return route.fulfill({ json: { status: "unknown" } });
      }
      if (state.stale) {
        state.reviewPending = 2;
        return problem(409, "reviews-pending");
      }
      return route.fulfill({
        json: {
          labId: path.split("/")[3],
          status: "published",
          publishedAt: "2024-01-02T12:00:00Z",
          publishedBy: "ta-a",
        },
      });
    }
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto("/publication");
  return { page, state, context };
}

test("release page loads real class/lab selectors, not example data", async (t) => {
  const { page, state } = await fixture(t);
  await expect(page.getByLabel("Class", { exact: true })).toHaveValue(classA);
  await expect(page.getByLabel("Lab", { exact: true })).toHaveValue(labA);
  await expect(page.getByRole("heading", { name: "Sorting lab" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeEnabled();
  for (const name of ["Class", "Lab"]) {
    const box = await page.getByLabel(name, { exact: true }).boundingBox();
    assert.ok(box && box.height >= 44, "Selectors must have usable touch targets.");
  }
  await expect(page.getByText("Workflow preview")).toHaveCount(0);
  await expect(page.getByText("PA#2 Quality Gate")).toHaveCount(0);
  assert.equal(state.posts.length, 0, "Loading readiness is read-only.");
});

test("all server blockers apply even when the first queue page is empty", async (t) => {
  const { page, state } = await fixture(t, { reviewPending: 3, processingPending: true });
  await expect(page.getByText("Pending reviews: 3", { exact: true })).toBeVisible();
  await expect(page.getByText("Processing incomplete.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Open review queue" })).toHaveAttribute(
    "href",
    `/live/labs/${labA}/reviews`,
  );
  assert.equal(state.posts.length, 0);
});

test("an open or invalid deadline blocks release even with zero pending work", async (t) => {
  for (const deadline of ["2099-01-01T00:00:00Z", "invalid"]) {
    const { page, state } = await fixture(t, { deadline });
    await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeDisabled();
    await expect(
      page.getByText("Submission deadline has not passed.", { exact: true }),
    ).toBeVisible();
    assert.equal(state.posts.length, 0);
  }
});

test("labs beyond the first page remain selectable", async (t) => {
  const { page } = await fixture(t, { paginated: true });
  await page.getByRole("button", { name: "Load more labs" }).click();
  await expect(page.getByRole("button", { name: "Load more labs" })).toHaveCount(0);
  await page.getByLabel("Lab", { exact: true }).selectOption(labB);
  await expect(page.getByRole("heading", { name: "Second-page lab" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open review queue" })).toHaveAttribute(
    "href",
    `/live/labs/${labB}/reviews`,
  );
});

test("320px keyboard cancellation and confirmation publish only the selected lab", async (t) => {
  const { page, state } = await fixture(t, { width: 320 });
  const start = page.getByRole("button", { name: "Publish lab", exact: true });
  await expect(start).toBeEnabled();
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  assert.equal(state.posts.length, 0);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Publish final grades" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByText("Publication complete", { exact: true })).toBeFocused();
  assert.equal(state.posts.length, 1);
  assert.equal(state.posts[0].path, `/v2/labs/${labA}/publish`);
  assert.equal(state.posts[0].body, null);
  assert.equal(state.posts[0].headers["x-csrf-token"], csrf);
  assert.match(state.posts[0].headers["idempotency-key"], /^[0-9a-f-]{36}$/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
});

test("class switching discards confirmation and never publishes the previous selection", async (t) => {
  const { page, state } = await fixture(t);
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByLabel("Class", { exact: true }).selectOption(classB);
  await expect(page.getByRole("heading", { name: "Searching lab" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Confirm publication" })).toHaveCount(0);
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("Publication complete", { exact: true })).toBeVisible();
  assert.deepEqual(
    state.posts.map((r) => r.path),
    [`/v2/labs/${labB}/publish`],
  );
});

test("switching classes cancels the previous readiness request and keeps the new lab blocked", async (t) => {
  let finish;
  const delayed = new Promise((resolve) => {
    finish = resolve;
  });
  const { page, state } = await fixture(t, { delayed });
  t.after(() => finish());
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeDisabled();
  const previousPath = `/v2/labs/${labA}/reviews`;
  await expect.poll(() => state.reads.includes(previousPath)).toBe(true);
  const previousReadCancelled = page.waitForEvent(
    "requestfailed",
    (request) => new URL(request.url()).pathname === previousPath,
  );
  state.reviewPending = 4;
  await page.getByLabel("Class", { exact: true }).selectOption(classB);
  const cancelled = await previousReadCancelled;
  assert.match(cancelled.failure()?.errorText ?? "", /ERR_ABORTED/);
  await expect(page.getByText("Pending reviews: 4", { exact: true })).toBeVisible();
  finish();
  await expect(page.getByRole("heading", { name: "Searching lab" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeDisabled();
  assert.equal(state.posts.length, 0);
});

test("readiness refresh handles server refusal and unavailable reads fail closed", async (t) => {
  const { page, state } = await fixture(t, { stale: true });
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("reviews-pending", { exact: true })).toBeVisible();
  await expect(page.getByText("Pending reviews: 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeDisabled();
  state.reviewsFail = true;
  await page.getByRole("button", { name: "Refresh readiness" }).click();
  await expect(page.getByText("unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  assert.equal(state.posts.length, 1);
});

test("a deliberate retry after a resolved refusal uses a new key", async (t) => {
  const { page, state } = await fixture(t, { stale: true });
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("Pending reviews: 2", { exact: true })).toBeVisible();
  state.stale = false;
  state.reviewPending = 0;
  await page.getByRole("button", { name: "Refresh readiness" }).click();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("Publication complete", { exact: true })).toBeVisible();
  assert.equal(state.posts.length, 2);
  assert.notEqual(
    state.posts[0].headers["idempotency-key"],
    state.posts[1].headers["idempotency-key"],
  );
});

test("an ambiguous transport failure retries the same publication key", async (t) => {
  const { page, state } = await fixture(t, { transportFail: true });
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not reach the API" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("Publication complete", { exact: true })).toBeVisible();
  assert.equal(state.posts.length, 2);
  assert.equal(
    state.posts[0].headers["idempotency-key"],
    state.posts[1].headers["idempotency-key"],
  );
});

test("already-published refusal is terminal, not another enabled Publish", async (t) => {
  const { page, state } = await fixture(t, { alreadyPublished: true });
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("Already published", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  assert.equal(state.posts.length, 1);
});

for (const ambiguousFailure of ["503", "malformed"]) {
  test(`an ambiguous ${ambiguousFailure} response retains the publication key without claiming success`, async (t) => {
    const { page, state } = await fixture(t, { ambiguousFailure });
    await page.getByRole("button", { name: "Publish lab", exact: true }).click();
    await page.getByRole("button", { name: "Publish final grades" }).click();
    await expect(
      page.getByRole("region", { name: "Publication not completed" }).getByRole("alert"),
    ).toBeVisible();
    await expect(page.getByText("Publication complete", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Publish final grades" }).click();
    await expect(page.getByText("Publication complete", { exact: true })).toBeVisible();
    assert.equal(state.posts.length, 2);
    assert.equal(
      state.posts[0].headers["idempotency-key"],
      state.posts[1].headers["idempotency-key"],
    );
  });
}

test("a confirmed publication is not forgotten if its follow-up readiness read fails", async (t) => {
  const { page, state } = await fixture(t, { refreshFailsAfterSuccess: true });
  await page.getByRole("button", { name: "Publish lab", exact: true }).click();
  await page.getByRole("button", { name: "Publish final grades" }).click();
  await expect(page.getByText("Publication complete", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  assert.equal(state.posts.length, 1);
});

test("students get only their result links and never private readiness or publication", async (t) => {
  const { page, state } = await fixture(t, { role: "student" });
  await expect(page.getByRole("link", { name: "View my result" })).toHaveAttribute(
    "href",
    `/live/labs/${labA}/result`,
  );
  await expect(page.getByRole("link", { name: "Open review queue" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  assert.equal(
    state.reads.some((p) => p.endsWith("/reviews") || p.endsWith("/publish")),
    false,
  );
  assert.equal(state.posts.length, 0);
});

test("administrator observes live readiness across classes without publication or student grades", async (t) => {
  const { page, state } = await fixture(t, {
    role: "admin",
    width: 320,
    reviewPending: 3,
    processingPending: true,
  });
  await expect(page.getByText(/Administrator view · read-only/)).toBeVisible();
  await expect(page.getByText("Pending reviews: 3", { exact: true })).toBeVisible();
  await expect(page.getByText("Processing incomplete.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish final grades" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "View my result" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open review queue" })).toHaveAttribute(
    "href",
    `/live/labs/${labA}/reviews`,
  );
  state.reviewPending = 0;
  state.processingPending = false;
  await page.getByRole("button", { name: "Refresh readiness" }).click();
  await expect(page.getByRole("heading", { name: "Readiness checks complete" })).toBeVisible();
  await expect(
    page.getByText(/This does not indicate whether results have already been published/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Publish/ })).toHaveCount(0);
  await page.getByLabel("Class", { exact: true }).selectOption(classB);
  await expect(page.getByRole("heading", { name: "Searching lab" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open review queue" })).toHaveAttribute(
    "href",
    `/live/labs/${labB}/reviews`,
  );
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  assert.equal(
    state.reads.some((p) => /\/grades\/me(?:\/detail)?$/.test(p) || p.endsWith("/publish")),
    false,
  );
  assert.equal(state.posts.length, 0);
});

test("administrator readiness failures expose no stale ready state or Publish action", async (t) => {
  const { page, state } = await fixture(t, { role: "admin" });
  await expect(page.getByRole("heading", { name: "Readiness checks complete" })).toBeVisible();
  state.reviewsFail = true;
  await page.getByRole("button", { name: "Refresh readiness" }).click();
  await expect(page.getByText("unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Readiness checks complete" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Publish/ })).toHaveCount(0);
  assert.equal(state.posts.length, 0);
});

test("administrator readiness loading never includes even a disabled Publish action", async (t) => {
  const response = Promise.withResolvers();
  t.after(() => response.resolve());
  const { page, state } = await fixture(t, { role: "admin", delayed: response.promise });
  await expect(
    page.getByText("Publication blocked. The review queue is still loading."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Publish/ })).toHaveCount(0);
  response.resolve();
  await expect(page.getByRole("heading", { name: "Readiness checks complete" })).toBeVisible();
  assert.equal(state.posts.length, 0);
});

test("empty assignments and labs never show example progress", async (t) => {
  for (const options of [{ noClasses: true }, { empty: true }]) {
    const { page, state } = await fixture(t, options);
    await expect(
      page.getByText(
        options.noClasses
          ? "No classes are assigned to this account."
          : "No labs in this class yet.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Workflow preview")).toHaveCount(0);
    assert.equal(
      state.reads.some((p) => p.endsWith("/reviews")),
      false,
    );
  }
});

test("logout clears private readiness and publication controls", async (t) => {
  const { page, state } = await fixture(t);
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.goto("/publication");
  await expect(page.getByText("Sign in to manage or view lab results.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  assert.equal(state.posts.length, 0);
});
