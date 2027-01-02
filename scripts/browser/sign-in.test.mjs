/* global window, document */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URL } from "node:url";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin();
const reflection = "SYNTHETIC-PRIVATE-DETAIL";
const syntheticEmail = "synthetic@example.test";
const syntheticPassword = "synthetic-browser-input";
const user = { id: "synthetic-ta", displayName: "Synthetic Teaching Assistant", role: "ta" };
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

function problem(route, status, headers = {}) {
  return route.fulfill({
    status,
    headers: { "content-type": "application/problem+json", ...headers },
    json: { status, type: "about:blank", detail: reflection },
  });
}

function gate() {
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

test("sign-in prevents duplicate requests, preserves safe feedback and redirects only after acceptance", async (t) => {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 320, height: 900 },
  });
  const first = gate();
  t.after(async () => {
    first.release();
    await context.close();
  });
  let attempts = 0;
  let accepted = false;
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/v2/auth/login" && request.method() === "POST") {
      attempts++;
      // Use synthetic data only; do not print or snapshot request credentials.
      const input = request.postDataJSON();
      assert.equal(input.email === syntheticEmail && input.password === syntheticPassword, true);
      if (attempts === 1) {
        await first.wait;
        return problem(route, 401);
      }
      if (attempts === 2) return problem(route, 429, { "retry-after": "12" });
      if (attempts === 3) return problem(route, 503);
      accepted = true;
      return route.fulfill({
        json: { user, csrfToken: "synthetic-csrf", expiresAt: "2099-01-01T00:00:00Z" },
      });
    }
    if (path === "/v2/auth/me")
      return accepted ? route.fulfill({ json: { user, classes: [] } }) : problem(route, 401);
    if (path === "/v2/classes") return route.fulfill({ json: { items: [], nextCursor: null } });
    return route.abort();
  });
  const page = await context.newPage();
  const exposed = [];
  page.on("console", (message) => {
    if (message.text().includes(reflection) || message.text().includes(syntheticPassword))
      exposed.push("console");
  });
  await page.goto("/live");
  const email = page.getByLabel("Email", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  await email.fill(syntheticEmail);
  await password.fill(syntheticPassword);
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await submit.click();
  await expect(page.getByRole("button", { name: "Signing in." })).toBeDisabled();
  await expect(email).toBeDisabled();
  await expect(password).toBeDisabled();
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("form", { name: "Sign in" }).dispatchEvent("submit");
  await expect.poll(() => attempts).toBe(1);
  await expect(page).toHaveURL(new URL("/live", origin).href);
  first.release();
  await expect(
    page.getByRole("alert").filter({ hasText: "The email or password is incorrect." }),
  ).toBeVisible();
  await expect(password).toHaveValue("");
  await expect(password).toBeFocused();
  await expect(email).toHaveValue(syntheticEmail);
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-describedby", "sign-in-error");
  await expect(page.getByText(reflection)).toHaveCount(0);
  await password.fill(syntheticPassword);
  await expect(email).not.toHaveAttribute("aria-invalid", "true");
  await submit.click();
  await expect(page.locator("#sign-in-error")).toContainText("Try again in 12 seconds.");
  await expect(password).toHaveValue("");
  await password.fill(syntheticPassword);
  await submit.click();
  await expect(page.locator("#sign-in-error")).toContainText("Sign-in could not be completed.");
  await expect(password).toHaveValue("");
  await expect(page.getByText(reflection)).toHaveCount(0);
  await password.fill(syntheticPassword);
  await submit.click();
  await expect(page).toHaveURL(new URL("/live/dashboard", origin).href);
  assert.equal(attempts, 4);
  assert.deepEqual(exposed, []);
});

test("session checking, retry and switching accounts conceal identity and credentials until ready", async (t) => {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 320, height: 900 },
  });
  await context.addInitScript(() =>
    window.sessionStorage.setItem("leetkob.live.csrf", "synthetic-csrf"),
  );
  const initial = gate();
  const retry = gate();
  const logout = gate();
  t.after(async () => {
    initial.release();
    retry.release();
    logout.release();
    await context.close();
  });
  const longName = "Synthetic Account " + "LongUnbrokenName".repeat(9);
  let reads = 0;
  let logouts = 0;
  await context.route("**/v2/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/v2/auth/me") {
      reads++;
      if (reads === 1) {
        await initial.wait;
        return problem(route, 503);
      }
      await retry.wait;
      return route.fulfill({ json: { user: { ...user, displayName: longName }, classes: [] } });
    }
    if (path === "/v2/auth/logout" && route.request().method() === "POST") {
      logouts++;
      assert.equal(route.request().headers()["x-csrf-token"] === "synthetic-csrf", true);
      await logout.wait;
      return route.fulfill({ status: 204 });
    }
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto("/live");
  await expect(page.getByRole("status")).toContainText("Checking session.");
  await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Switch account" })).toHaveCount(0);
  initial.release();
  const retryButton = page.getByRole("button", { name: "Retry session check" });
  await expect(retryButton).toBeVisible();
  await expect(page.getByText(reflection)).toHaveCount(0);
  await retryButton.click();
  await expect(page.getByRole("status")).toContainText("Checking session.");
  await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0);
  retry.release();
  await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();
  await expect(page.getByText(longName, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open dashboard" })).toHaveAttribute(
    "href",
    "/live/dashboard",
  );
  await expect(page.getByRole("link", { name: "Open dashboard" })).toBeFocused();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
    false,
  );
  await page.getByRole("button", { name: "Switch account" }).click();
  await expect(page.getByRole("status")).toContainText("Signing out.");
  await expect(page.getByText(longName, { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0);
  logout.release();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  assert.equal(logouts, 1);
});
