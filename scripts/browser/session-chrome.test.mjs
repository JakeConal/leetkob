/* global window */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin();
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

test("cross-tab identity changes remove obsolete account and role actions before showing the new role", async (t) => {
  const context = await browser.newContext({ baseURL: origin.origin });
  t.after(() => context.close());
  await context.addInitScript(() =>
    window.sessionStorage.setItem("leetkob.live.csrf", "synthetic-ui-csrf"),
  );
  let identity = "ta";
  const writes = [];
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    if (request.method() !== "GET") {
      writes.push(request.url());
      return route.abort();
    }
    if (!request.url().endsWith("/v2/auth/me")) return route.abort();
    if (identity === "denied")
      return route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        json: {
          type: "https://leetkob.example/problems/forbidden",
          title: "Forbidden",
          status: 403,
          detail: "Synthetic identity denial",
          instance: "/v2/auth/me",
        },
      });
    return route.fulfill({
      json: {
        user: {
          id: `synthetic-${identity}`,
          displayName: identity === "ta" ? "Synthetic TA" : "Synthetic administrator",
          role: identity,
        },
        classes: [],
      },
    });
  });
  const catalog = await context.newPage();
  const signIn = await context.newPage();
  const signal = await context.newPage();
  await Promise.all([catalog.goto("/labs"), signIn.goto("/live"), signal.goto("/")]);
  const nav = catalog.getByRole("navigation", { name: "Workspace" });
  const masthead = catalog.getByRole("banner");
  await expect(masthead.getByText("Synthetic TA", { exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Release results" })).toBeVisible();
  await expect(
    catalog.getByRole("heading", { name: "Set the work. Review the evidence." }),
  ).toBeVisible();
  await expect(signIn.getByRole("heading", { name: "Signed in", exact: true })).toBeVisible();
  await expect(signIn.getByText("Synthetic TA", { exact: true })).toBeVisible();

  identity = "denied";
  await signal.evaluate(() =>
    window.localStorage.setItem("leetkob.live.session-change", "audit-denied"),
  );
  await expect(catalog.getByText("Access denied", { exact: true })).toBeVisible();
  await expect(masthead.getByText("Synthetic TA", { exact: true })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Release results" })).toHaveCount(0);
  await expect(
    catalog.getByRole("heading", { name: "Set the work. Review the evidence." }),
  ).toHaveCount(0);
  await expect(signIn.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(signIn.getByText("Synthetic TA", { exact: true })).toHaveCount(0);

  identity = "admin";
  await signal.evaluate(() =>
    window.localStorage.setItem("leetkob.live.session-change", "audit-admin"),
  );
  await expect(masthead.getByText("Synthetic administrator", { exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "TA administration" })).toBeVisible();
  await expect(
    catalog.getByRole("heading", { name: "Every class. Clear oversight." }),
  ).toBeVisible();
  await expect(masthead.getByText("Synthetic TA", { exact: true })).toHaveCount(0);
  await expect(masthead.getByRole("link", { name: "Sign in again" })).toBeVisible();
  await expect(signIn.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  assert.deepEqual(writes, []);
});
