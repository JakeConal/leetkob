/* global window */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URL } from "node:url";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin();
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

test("a denied next page conceals previously loaded class and lab records and actions", async (t) => {
  const context = await browser.newContext({ baseURL: origin.origin });
  t.after(() => context.close());
  await context.clock.setFixedTime(new Date("2026-12-02T11:00:00Z"));
  await context.addInitScript(() =>
    window.sessionStorage.setItem("leetkob.live.csrf", "synthetic-ui-csrf"),
  );
  const classId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const classes = [{ id: classId, name: "Synthetic algorithms class" }];
  const lab = {
    id: "11111111-1111-4111-8111-111111111111",
    classId,
    title: "Synthetic sorting lab",
    opensAt: "2025-01-01T00:00:00Z",
    deadline: "2026-01-01T00:00:00Z",
    revision: 1,
  };
  const writes = [];
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === "/v2/auth/me")
      return route.fulfill({
        json: { user: { id: "synthetic-ta", displayName: "Synthetic TA", role: "ta" }, classes },
      });
    const denied = () =>
      route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        json: {
          type: "https://leetkob.example/problems/forbidden",
          title: "Forbidden",
          status: 403,
          detail: "Synthetic private class detail",
          instance: url.pathname,
        },
      });
    if (url.pathname === `/v2/labs/${lab.id}/reviews`)
      return route.fulfill({
        json: { items: [], nextCursor: null, reviewPending: 0, processingPending: false },
      });
    if (url.pathname === `/v2/labs/${lab.id}`) return denied();
    const classPage = url.pathname === "/v2/classes";
    if (classPage || url.pathname === `/v2/classes/${classId}/labs`) {
      if (url.searchParams.has("cursor")) return denied();
      return route.fulfill({ json: { items: classPage ? classes : [lab], nextCursor: "next" } });
    }
    return route.abort();
  });
  const page = await context.newPage();
  for (const { path, button, first } of [
    { path: "/live/classes", button: "Load more classes", first: classes[0].name },
    { path: `/live/classes/${classId}`, button: "Load more labs", first: lab.title },
    { path: "/labs", button: "Load more labs", first: lab.title },
  ]) {
    await page.goto(path);
    const main = page.getByRole("main");
    const loadMore = main.getByRole("button", { name: button });
    await expect(main.getByRole("link", { name: new RegExp(first) })).toBeVisible();
    await loadMore.click();
    await expect(main.getByText("Access denied", { exact: true })).toBeVisible();
    await expect(main.getByText(first, { exact: true })).toHaveCount(0);
    await expect(main.getByText("Synthetic private class detail")).toHaveCount(0);
    await expect(loadMore).toHaveCount(0);
    await expect(main.getByRole("link", { name: "Create lab" })).toHaveCount(0);
    await expect(main.getByRole("link", { name: "Open your account" })).toHaveAttribute(
      "href",
      "/live",
    );
  }
  await page.goto("/publication");
  const main = page.getByRole("main");
  const labs = main.getByRole("combobox", { name: "Lab" });
  const loadMore = main.getByRole("button", { name: "Load more labs" });
  await expect(labs.getByRole("option", { name: lab.title })).toHaveCount(1);
  await expect(main.getByRole("button", { name: "Publish lab", exact: true })).toBeEnabled();
  await loadMore.click();
  await expect(main.getByText("Access denied", { exact: true })).toBeVisible();
  await expect(labs.getByRole("option", { name: lab.title })).toHaveCount(0);
  await expect(labs).toBeDisabled();
  await expect(main.getByRole("combobox", { name: "Class" })).toBeEnabled();
  await expect(main.getByText("Synthetic private class detail")).toHaveCount(0);
  await expect(loadMore).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Retry labs" })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Open review queue" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);

  await page.goto("/live/dashboard");
  await expect(main.getByText("Access denied", { exact: true })).toBeVisible();
  await expect(main.getByText("Synthetic private class detail")).toHaveCount(0);
  await expect(main.getByText(lab.title, { exact: true })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Retry labs" })).toHaveCount(0);

  await page.goto(`/live/labs/${lab.id}/reviews`);
  await expect(main.getByText("Access denied", { exact: true })).toBeVisible();
  await expect(main.getByText("Synthetic private class detail")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);
  await expect(main.getByRole("checkbox", { name: "Show passes outside the sample" })).toHaveCount(
    0,
  );
  assert.deepEqual(writes, []);
});
