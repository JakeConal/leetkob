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

test("landing navigation reaches the real catalog and the example stays illustrative", async (t) => {
  const context = await browser.newContext({ baseURL: origin.origin, reducedMotion: "reduce" });
  t.after(() => context.close());
  const writes = [];
  await context.route("**/v2/**", async (route) => {
    if (route.request().method() !== "GET") {
      writes.push(route.request().url());
      return route.abort();
    }
    return route.fulfill({
      status: 401,
      contentType: "application/problem+json",
      json: {
        type: "https://leetkob.example/problems/unauthorized",
        title: "Authentication required",
        detail: "Synthetic visitor",
        status: 401,
        instance: "/v2/auth/me",
      },
    });
  });
  const page = await context.newPage();
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const labs = nav.getByRole("link", { name: "Labs", exact: true });
    await expect(labs).toHaveAttribute("href", "/labs");
    await expect(nav.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute(
      "href",
      "/live",
    );
    const preview = page.getByRole("figure");
    await expect(preview.getByText("Example lab", { exact: true })).toBeVisible();
    await expect(preview.getByText("Sample passed", { exact: true })).toBeVisible();
    await expect(preview.getByText("2 3", { exact: true })).toBeVisible();
    await expect(preview.getByText("5", { exact: true })).toBeVisible();
    await expect(preview.getByRole("button")).toHaveCount(0);
    assert.ok((await labs.boundingBox()).height >= 44);
    await labs.focus();
    await expect(labs).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new URL("/labs", origin).href);
    await expect(
      page.getByRole("heading", { name: "A little practice. A better programmer.", exact: true }),
    ).toBeVisible();
  }
  assert.deepEqual(writes, []);
});
