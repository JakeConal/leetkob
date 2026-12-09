import assert from "node:assert/strict";
import { createRequire } from "node:module";
import process from "node:process";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { URL } from "node:url";

const origin = new URL(process.env.TA_PUBLISH_TEST_ORIGIN ?? "http://127.0.0.1:31061");
assert.equal(origin.protocol, "http:");
assert.equal(origin.hostname, "127.0.0.1", "Use the local Next.js server for this fixture.");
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
const resultPath = `/live/labs/${labId}/result`;
const gradePath = `/v2/labs/${labId}/grades/me`;
const ownerReason = "Owner-only reason for this synthetic review.";
const accounts = {
  owner: { id: "owner", displayName: "Owner Student", role: "student" },
  classmate: { id: "classmate", displayName: "Classmate Student", role: "student" },
  outsider: { id: "outsider", displayName: "Other Class Student", role: "student" },
};

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function openFixture(t) {
  const context = await browser.newContext({ baseURL: origin.origin });
  t.after(() => context.close());
  const state = { published: false, classmateGrade: null };

  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const cookie = (await request.headerValue("cookie")) ?? "";
    const account = /(?:^|; )leetkob_session=(owner|classmate|outsider)(?:;|$)/.exec(cookie)?.[1];
    const user = accounts[account];
    const problem = (status, code) =>
      route.fulfill({
        status,
        contentType: "application/problem+json",
        json: { status, type: `https://leetkob.example/problems/${code}`, detail: code },
      });

    if (path === "/v2/auth/login" && request.method() === "POST") {
      const name = request.postDataJSON().email.split("@")[0];
      return route.fulfill({
        headers: { "set-cookie": `leetkob_session=${name}; Path=/; HttpOnly; SameSite=Lax` },
        json: {
          user: accounts[name],
          csrfToken: `synthetic-csrf-${name}`,
          expiresAt: "2099-01-01T00:00:00Z",
        },
      });
    }
    if (!user) return problem(401, "authentication-required");
    if (path === "/v2/auth/logout" && request.method() === "POST") {
      assert.equal(request.headers()["x-csrf-token"], `synthetic-csrf-${account}`);
      return route.fulfill({
        status: 204,
        headers: { "set-cookie": "leetkob_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" },
      });
    }
    if (path === "/v2/auth/me") return route.fulfill({ json: { user, classes: [] } });
    if (path === "/v2/classes") return route.fulfill({ json: { items: [], nextCursor: null } });
    if (path !== gradePath || request.method() !== "GET") return route.abort();
    if (account === "outsider") return problem(404, "resource-not-found");
    if (!state.published) return problem(404, "grade-not-found");
    if (account === "classmate" && state.classmateGrade) await state.classmateGrade;
    const grade = account === "owner" ? "7.00" : "10.00";
    return route.fulfill({
      json: {
        labId,
        grade,
        formulaGrade: grade,
        deductions:
          account === "owner" ? [{ constraintId: "C1", amount: "3.00", reason: ownerReason }] : [],
      },
    });
  });

  return { context, state };
}

async function signIn(page, account) {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("textbox", { name: "Email" }).fill(`${account}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("synthetic-browser-fixture");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // The role-based workspace lands students at their lab catalog.
  await expect(page).toHaveURL(new URL("/labs", origin).href);
}

test("publication releases the owner's grade and confirmed deductions only", async (t) => {
  const { context, state } = await openFixture(t);
  const page = await context.newPage();
  await signIn(page, "owner");
  await page.goto(resultPath);

  await expect(page.getByRole("heading", { name: "No published grade yet" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByText(ownerReason)).toHaveCount(0);
  await expect(page.getByText("7.00", { exact: true })).toHaveCount(0);

  state.published = true;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Final grade" })).toBeVisible();
  const row = page.getByRole("row", { name: /C1/ });
  await expect(row).toContainText(ownerReason);
  await expect(row).toContainText("−3.00");
  await expect(page.getByRole("main")).toContainText("7.00");
});

test("the lab is concealed from a student in another class", async (t) => {
  const { context, state } = await openFixture(t);
  state.published = true;
  const page = await context.newPage();
  await signIn(page, "outsider");
  await page.goto(resultPath);
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  await expect(page.getByText(ownerReason)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Final grade" })).toHaveCount(0);
});

test("logout removes grades from the current tab, browser history, and another open tab", async (t) => {
  const { context, state } = await openFixture(t);
  state.published = true;
  const page = await context.newPage();
  await signIn(page, "owner");
  await page.goto(resultPath);
  const otherTab = await context.newPage();
  await otherTab.goto(resultPath);
  await expect(otherTab.getByText(ownerReason)).toBeVisible();
  await expect(page.getByText(ownerReason)).toBeVisible();
  const historyTab = await context.newPage();
  await historyTab.goto(resultPath);
  await expect(historyTab.getByText(ownerReason)).toBeVisible();
  await historyTab.goto("/live");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(otherTab.getByText(ownerReason)).toHaveCount(0);
  await expect(otherTab.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();

  await historyTab.goBack();
  await expect(historyTab.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(historyTab.getByText(ownerReason)).toHaveCount(0);
});

test("an account change clears the previous grade while the next owner's response is pending", async (t) => {
  const { context, state } = await openFixture(t);
  state.published = true;
  const resultTab = await context.newPage();
  await signIn(resultTab, "owner");
  await resultTab.goto(resultPath);
  await expect(resultTab.getByText(ownerReason)).toBeVisible();

  const nextGrade = Promise.withResolvers();
  state.classmateGrade = nextGrade.promise;
  try {
    // Model a session that disappeared while this result tab was still open.
    await context.clearCookies({ name: "leetkob_session" });
    const signInTab = await context.newPage();
    await signIn(signInTab, "classmate");
    await expect(resultTab.getByText(ownerReason)).toHaveCount(0);
    await expect(resultTab.getByText("Loading published result…")).toBeVisible();
  } finally {
    nextGrade.resolve();
  }
  await expect(resultTab.getByRole("main")).toContainText("10.00");
  await expect(resultTab.getByText("No confirmed deductions.", { exact: true })).toBeVisible();
  await expect(resultTab.getByText(ownerReason)).toHaveCount(0);
});
