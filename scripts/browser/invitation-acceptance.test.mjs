/* global window */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URL } from "node:url";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin("ONBOARDING_TEST_ORIGIN");
const csrf = "synthetic-invitation-csrf";
const token = "I".repeat(43);
const privateMarker = "SYNTHETIC-PRIVATE-DETAIL";
const link = "/invitations/accept#token=" + token;
const student = {
  id: "6f0c1a10-7b21-4a11-8c11-444444444444",
  displayName: "Invited Student",
  role: "student",
};
const otherStudent = {
  ...student,
  id: "6f0c1a10-7b21-4a11-8c11-555555555555",
  displayName: "Other Student",
};
const receipt = {
  classId: "6f0c1a10-7b21-4a11-8c11-aaaaaaaaaaaa",
  className: "Synthetic Invitation Class",
  enrolledAt: "2026-12-02T11:00:00Z",
  alreadyEnrolled: false,
};
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

function problem(route, status, kind) {
  return route.fulfill({
    status,
    json: {
      type: "https://example.test/problems/" + kind,
      status,
      title: privateMarker,
      detail: privateMarker,
      instance: privateMarker,
    },
  });
}

async function fixture(
  t,
  initialUser,
  joinResponse = (route) => route.fulfill({ status: 200, json: receipt }),
) {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 390, height: 844 },
  });
  t.after(() => context.close());
  let user = initialUser;
  const calls = [];
  const logins = [];
  if (user)
    await context.addInitScript(
      (value) => window.sessionStorage.setItem("leetkob.live.csrf", value),
      csrf,
    );
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/v2/auth/me")
      return user
        ? route.fulfill({ status: 200, json: { user, classes: [] } })
        : problem(route, 401, "unauthorized");
    if (path === "/v2/auth/login") {
      logins.push(request.postDataJSON());
      if (logins.at(-1).password !== "synthetic-correct-password")
        return problem(route, 401, "invalid-credentials");
      user = student;
      return route.fulfill({
        status: 200,
        json: { user, csrfToken: csrf, expiresAt: "2099-12-02T18:00:00Z" },
      });
    }
    if (path === "/v2/invitations/accept") {
      calls.push({
        method: request.method(),
        url: request.url(),
        body: request.postDataJSON(),
        headers: request.headers(),
      });
      return joinResponse(route, calls.length);
    }
    if (path === "/v2/classes")
      return route.fulfill({ status: 200, json: { items: [], nextCursor: null } });
    return problem(route, 404, "not-found");
  });
  return {
    context,
    calls,
    logins,
    setUser: (next) => {
      user = next;
    },
  };
}

test("opening and signing in do not enroll; explicit join uses only the JSON token and current CSRF", async (t) => {
  const { context, calls, logins } = await fixture(t, null);
  const page = await context.newPage();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Sign in to accept" })).toBeVisible();
  await expect(page).toHaveURL(/\/invitations\/accept$/);
  assert.equal(calls.length, 0);
  const email = page.getByLabel("Email", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  await email.fill("invited@example.test");
  await password.fill("synthetic-wrong-password");
  await page.getByRole("button", { name: "Show password", exact: true }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("The email or password is incorrect.", { exact: false }),
  ).toBeVisible();
  await expect(password).toHaveValue("");
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toBeFocused();
  await expect(email).toHaveValue("invited@example.test");
  await expect(page.getByText(privateMarker)).toHaveCount(0);
  await password.fill("synthetic-correct-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Accept invitation" })).toBeFocused();
  await expect(page.locator("main")).toContainText(student.displayName);
  assert.equal(logins.length, 2);
  assert.equal(calls.length, 0);
  await expect(password).toHaveCount(0);
  await page.getByRole("button", { name: "Join class", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Invitation accepted" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Go to classes" })).toHaveAttribute(
    "href",
    "/live/classes",
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { token });
  assert.equal(calls[0].headers["x-csrf-token"], csrf);
  assert.ok(calls[0].headers["idempotency-key"]);
  assert.ok(!calls[0].url.includes(token));
  assert.ok(!(await page.locator("main").innerHTML()).includes(token));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Invitation link" })).toBeVisible();
  assert.equal(calls.length, 1);
});

test("generic invitation refusal and wrong-role accounts offer recovery and never reveal invitation details", async (t) => {
  const { context, calls } = await fixture(t, otherStudent, (route) =>
    problem(route, 409, "invitation-unavailable"),
  );
  const page = await context.newPage();
  await page.goto(link);
  await page.getByRole("button", { name: "Join class", exact: true }).click();
  await expect(page.getByText("This invitation cannot be used.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Switch account" })).toBeFocused();
  await expect(page.getByText(privateMarker)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Join class", exact: true })).toHaveCount(0);
  assert.equal(calls.length, 1);
  for (const role of ["ta", "admin"]) {
    const staff = await fixture(t, { ...student, role, displayName: "Synthetic Staff" });
    const staffPage = await staff.context.newPage();
    await staffPage.goto(link);
    await expect(
      staffPage.getByText("Only students can accept class invitations.", { exact: false }),
    ).toBeVisible();
    await expect(staffPage.getByRole("button", { name: "Join class", exact: true })).toHaveCount(0);
    assert.equal(staff.calls.length, 0);
  }
  const malformed = await context.newPage();
  await malformed.goto("/invitations/accept#token=%ZZ");
  await expect(malformed.getByRole("heading", { name: "Invitation link" })).toBeVisible();
  await expect(malformed).toHaveURL(/\/invitations\/accept$/);
  assert.equal(calls.length, 1);
});

test("ambiguous delivery, service error and malformed receipt retry the same join key until confirmed", async (t) => {
  const { context, calls } = await fixture(t, student, (route, count) => {
    if (count === 1) return route.abort("failed");
    if (count === 2) return problem(route, 503, "unavailable");
    if (count === 3) return route.fulfill({ status: 200, json: { className: privateMarker } });
    return route.fulfill({ status: 200, json: { ...receipt, alreadyEnrolled: true } });
  });
  const page = await context.newPage();
  await page.goto(link);
  await page.getByRole("button", { name: "Join class", exact: true }).click();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const retry = page.getByRole("button", { name: "Retry join", exact: true });
    await expect(retry).toBeFocused();
    await expect(page.locator("main").getByRole("alert")).toContainText(
      "Joining could not be confirmed.",
    );
    await expect(page.getByRole("heading", { name: "Invitation accepted" })).toHaveCount(0);
    await expect(page.getByText(privateMarker)).toHaveCount(0);
    await expect.poll(() => calls.length).toBe(attempt);
    await retry.click();
  }
  await expect(page.getByRole("heading", { name: "Invitation accepted" })).toBeVisible();
  await expect(
    page.getByText("You are already enrolled in " + receipt.className + "."),
  ).toBeVisible();
  assert.equal(calls.length, 4);
  assert.ok(calls[0].headers["idempotency-key"]);
  assert.equal(new Set(calls.map((call) => call.headers["idempotency-key"])).size, 1);
});

test("changing session in another tab while accepting hides the old receipt and requires explicit sign-in", async (t) => {
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const { context, calls, setUser } = await fixture(t, student, async (route) => {
    await blocked;
    return route.fulfill({ status: 200, json: receipt });
  });
  const page = await context.newPage();
  const second = await context.newPage();
  // The second tab is same-origin and does not read or change the invitation.
  await second.goto("/invitations/accept");
  await second.getByRole("heading", { name: "Invitation link" }).waitFor();
  await page.goto(link);
  await page.getByRole("button", { name: "Join class", exact: true }).click();
  await expect(page.getByRole("button", { name: "Joining." })).toBeDisabled();
  await expect.poll(() => calls.length).toBe(1);
  const completed = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/v2/invitations/accept",
  );
  try {
    setUser(otherStudent);
    await second.evaluate(() =>
      window.localStorage.setItem("leetkob.live.session-change", "synthetic-account-change"),
    );
    await expect(page.getByRole("heading", { name: "Sign in to accept" })).toBeVisible();
  } finally {
    release();
  }
  const response = await completed;
  assert.equal(response.status(), 200);
  await response.finished();
  await expect(page.getByRole("heading", { name: "Sign in to accept" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(receipt.className);
  await expect(page.getByRole("button", { name: "Join class", exact: true })).toHaveCount(0);
  assert.equal(calls.length, 1);
});
