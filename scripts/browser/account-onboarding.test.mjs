/* global window */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URL } from "node:url";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin();
const detail = "SYNTHETIC-PRIVATE-DETAIL";
const email = "synthetic@example.test";
const alternateEmail = "another@example.test";
const token = "B".repeat(43);
const password = "synthetic-browser-password";
const displayName = "Synthetic Student";
const user = { id: "synthetic-student", displayName, role: "student" };
let browser;

before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

function gate() {
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

function problem(route, status, type, headers = {}) {
  return route.fulfill({
    status,
    headers: { "content-type": "application/problem+json", ...headers },
    json: { status, type: `https://leetkob.example/problems/${type}`, detail },
  });
}

function monitor(page) {
  const exposed = [];
  page.on("console", (message) => {
    if ([detail, token, password].some((value) => message.text().includes(value)))
      exposed.push("console");
  });
  return exposed;
}

test("registration locks the accepted address, preserves neutral receipts and makes resend deliberate", async (t) => {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 320, height: 900 },
  });
  const registration = gate();
  const resend = gate();
  t.after(async () => {
    registration.release();
    resend.release();
    await context.close();
  });
  const registrations = [];
  const resends = [];
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/v2/auth/register" && request.method() === "POST") {
      registrations.push(request.postDataJSON().email);
      if (registrations.length === 1) {
        await registration.wait;
        return problem(route, 400, "invalid-request");
      }
      return route.fulfill({ status: 202, json: { status: "accepted" } });
    }
    if (path === "/v2/auth/verifications/resend" && request.method() === "POST") {
      resends.push(request.postDataJSON().email);
      if (resends.length === 1) {
        await resend.wait;
        return problem(route, 429, "rate-limited", { "retry-after": "5" });
      }
      return route.fulfill({ status: 202, json: { status: "accepted" } });
    }
    if (path === "/v2/auth/me") return problem(route, 401, "authentication-required");
    return route.abort();
  });
  const page = await context.newPage();
  const exposed = monitor(page);
  await page.goto("/onboarding/register");
  const field = page.getByLabel("Email", { exact: true });
  const submit = page.getByRole("button", { name: "Send verification link" });
  await field.fill(email);
  await submit.click();
  await expect(field).toBeDisabled();
  await expect(page.getByRole("button", { name: "Sending.", exact: true })).toBeDisabled();
  await page.getByRole("form", { name: "Create account" }).dispatchEvent("submit");
  await expect.poll(() => registrations.length).toBe(1);
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toHaveCount(0);
  registration.release();
  await expect(page.locator("#register-error")).toContainText("Check that your email address");
  await expect(field).toHaveValue(email);
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(detail)).toHaveCount(0);
  await submit.click();
  const receipt = page.getByRole("heading", { name: "Check your inbox" });
  await expect(receipt).toBeFocused();
  const neutral = page.getByText(
    "If this address is eligible, look for a verification email. Open the link within 24 hours to finish creating your account.",
    { exact: true },
  );
  await expect(neutral).toBeVisible();
  await expect(field).toHaveCount(0);
  const resendButton = page.getByRole("button", { name: "Resend verification email" });
  const another = page.getByRole("button", { name: "Use another email" });
  await resendButton.click();
  await expect(another).toBeDisabled();
  await expect(page.getByRole("button", { name: "Sending.", exact: true })).toBeDisabled();
  await expect.poll(() => resends.length).toBe(1);
  resend.release();
  await expect(
    page.getByRole("alert").filter({ hasText: "Try again in 5 seconds." }),
  ).toBeVisible();
  await expect(resendButton).toBeFocused();
  await expect(page.getByText(detail)).toHaveCount(0);
  await resendButton.click();
  await expect(
    page.getByText("If this address is eligible, look for another verification email.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(resendButton).toBeFocused();
  await another.click();
  await expect(field).toBeFocused();
  await field.fill(alternateEmail);
  await submit.click();
  await expect(neutral).toBeVisible();
  assert.deepEqual(registrations, [email, email, alternateEmail]);
  assert.deepEqual(resends, [email, email]);
  assert.deepEqual(exposed, []);
});

test("missing, malformed, reloaded and rejected verification links recover without exposing the token", async (t) => {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 320, height: 900 },
  });
  const refused = gate();
  t.after(async () => {
    refused.release();
    await context.close();
  });
  let writes = 0;
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/v2/auth/verifications/complete" && request.method() === "POST") {
      writes++;
      const body = request.postDataJSON();
      assert.equal(
        body.token === token && body.password === password && body.displayName === displayName,
        true,
      );
      await refused.wait;
      return problem(route, 409, "verification-unavailable");
    }
    if (path === "/v2/auth/me") return problem(route, 401, "authentication-required");
    return route.abort();
  });
  const page = await context.newPage();
  const exposed = monitor(page);
  const missing = page.getByRole("heading", { name: "Verification link" });
  await page.goto("/onboarding/verify");
  await expect(missing).toBeVisible();
  await expect(page.getByRole("link", { name: "Start registration" })).toHaveAttribute(
    "href",
    "/onboarding/register",
  );
  await page.goto("/onboarding/register");
  await page.goto("/onboarding/verify#token=%E0%A4%A");
  await expect(missing).toBeVisible();
  assert.equal(await page.evaluate(() => window.location.hash), "");
  await page.goto("/onboarding/register");
  await page.goto(`/onboarding/verify#token=${token}`);
  const heading = page.getByRole("heading", { name: "Finish your account" });
  await expect(heading).toBeVisible();
  assert.equal(await page.evaluate(() => window.location.hash), "");
  await expect(page.locator("input[name=token]")).toHaveCount(0);
  await page.reload();
  await expect(missing).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0);
  assert.equal(writes, 0);
  await page.goto("/onboarding/register");
  await page.goto(`/onboarding/verify#token=${token}`);
  await expect(heading).toBeVisible();
  const name = page.getByLabel("Display name", { exact: true });
  const secret = page.getByLabel("Password", { exact: true });
  await name.fill(displayName);
  await secret.fill(password);
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(secret).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(name).toBeDisabled();
  await expect(secret).toBeDisabled();
  await expect(secret).toHaveAttribute("type", "password");
  await page.getByRole("form", { name: "Finish your account" }).dispatchEvent("submit");
  await expect.poll(() => writes).toBe(1);
  refused.release();
  await expect(missing).toBeVisible();
  const recovery = page.getByRole("link", { name: "Request a new verification link" });
  await expect(recovery).toHaveAttribute("href", "/onboarding/register");
  await expect(recovery).toBeFocused();
  await expect(
    page.getByRole("main").getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(name).toHaveCount(0);
  await expect(secret).toHaveCount(0);
  await expect(page.getByText(detail)).toHaveCount(0);
  await expect(page.getByText(token)).toHaveCount(0);
  assert.equal(writes, 1);
  assert.deepEqual(exposed, []);
});

test("verification preserves the display name, clears attempted passwords and redirects only after acceptance", async (t) => {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 320, height: 900 },
  });
  t.after(() => context.close());
  let attempts = 0;
  let accepted = false;
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/v2/auth/verifications/complete" && request.method() === "POST") {
      attempts++;
      const body = request.postDataJSON();
      assert.equal(
        body.token === token && body.password === password && body.displayName === displayName,
        true,
      );
      if (attempts === 1) return problem(route, 400, "invalid-request");
      if (attempts === 2) return problem(route, 429, "rate-limited", { "retry-after": "9" });
      if (attempts === 3) return problem(route, 503, "service-unavailable");
      accepted = true;
      return route.fulfill({
        status: 201,
        json: { user, csrfToken: "synthetic-verification-csrf", expiresAt: "2099-01-01T00:00:00Z" },
      });
    }
    if (path === "/v2/auth/me")
      return accepted
        ? route.fulfill({ json: { user, classes: [] } })
        : problem(route, 401, "authentication-required");
    if (path === "/v2/classes") return route.fulfill({ json: { items: [], nextCursor: null } });
    return route.abort();
  });
  const page = await context.newPage();
  const exposed = monitor(page);
  await page.goto(`/onboarding/verify#token=${token}`);
  const name = page.getByLabel("Display name", { exact: true });
  const secret = page.getByLabel("Password", { exact: true });
  const submit = page.getByRole("button", { name: "Create account", exact: true });
  await name.fill(displayName);
  for (const message of [
    "Check your display name and password",
    "Try again in 9 seconds.",
    "Account creation could not be confirmed.",
  ]) {
    await secret.fill(password);
    await submit.click();
    await expect(page.locator("#verify-error")).toContainText(message);
    await expect(secret).toHaveValue("");
    await expect(secret).toBeFocused();
    await expect(name).toHaveValue(displayName);
    await expect(page.getByText(detail)).toHaveCount(0);
    await expect(page).toHaveURL(new URL("/onboarding/verify", origin).href);
  }
  await secret.fill(password);
  await submit.click();
  await expect(page).toHaveURL(new URL("/live/classes", origin).href);
  assert.equal(attempts, 4);
  assert.deepEqual(exposed, []);
});
