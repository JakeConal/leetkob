/* global window, document, process */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, URL } from "node:url";

const origin = new URL(process.env.ONBOARDING_TEST_ORIGIN ?? "http://127.0.0.1:31063");
assert.equal(origin.hostname, "127.0.0.1", "Run onboarding fixtures only against a local server.");
const requirePlaywright = createRequire(
  resolve(process.env.TA_PUBLISH_PLAYWRIGHT_DIR, "package.json"),
);
const { chromium } = requirePlaywright("playwright");
const { expect } = requirePlaywright("playwright/test");

const classId = "6f0c1a10-7b21-4a11-8c11-aaaaaaaaaaaa";
const exampleTestFile = fileURLToPath(
  new URL("../../apps/web/public/test-file-example.json", import.meta.url),
);
const exampleConstraintFile = fileURLToPath(
  new URL("../../apps/web/public/constraint-file-example.json", import.meta.url),
);
const student = {
  id: "6f0c1a10-7b21-4a11-8c11-444444444444",
  displayName: "Student A1",
  role: "student",
};
const admin = { id: "6f0c1a10-7b21-4a11-8c11-111111111111", displayName: "Admin", role: "admin" };
const csrf = "synthetic-onboarding-csrf";
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function fixture(t, role) {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 1100, height: 900 },
  });
  t.after(() => context.close());
  const calls = [];
  await context.addInitScript((token) => {
    window.sessionStorage.setItem("leetkob.live.csrf", token);
  }, csrf);
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push({
      method: request.method(),
      path,
      body: request.postData(),
      headers: request.headers(),
    });
    const json = (status, body) => route.fulfill({ status, json: body });
    if (path === "/v2/auth/me") {
      return json(200, {
        user:
          role === "admin"
            ? admin
            : role === "student"
              ? student
              : { ...student, role: "ta", displayName: "TA A" },
        classes: [{ id: classId, name: "Synthetic Class" }],
      });
    }
    if (path === "/v2/auth/register" || path === "/v2/auth/verifications/resend") {
      return json(202, { status: "accepted" });
    }
    if (path === "/v2/auth/login") {
      return json(200, {
        user: role === "admin" ? admin : student,
        csrfToken: csrf,
        expiresAt: "2026-12-02T18:00:00.000Z",
      });
    }
    if (path === "/v2/auth/verifications/complete") {
      return json(201, {
        user: student,
        csrfToken: csrf,
        expiresAt: "2026-12-02T18:00:00.000Z",
      });
    }
    if (path === "/v2/classes")
      return json(200, { items: [{ id: classId, name: "Synthetic Class" }], nextCursor: null });
    if (path === "/v2/classes/" + classId + "/invitations" && request.method() === "GET") {
      return json(200, {
        items: [
          {
            id: "7c1e0a10-7b21-4a11-8c11-111111111111",
            classId,
            email: "invited@example.test",
            status: "pending",
            createdAt: "2026-12-02T10:00:00.000Z",
            expiresAt: "2026-12-09T10:00:00.000Z",
            acceptedAt: null,
            revokedAt: null,
            delivery: { state: "queued", attempts: 0, lastAttemptAt: null },
          },
        ],
        nextCursor: null,
      });
    }
    if (path === "/v2/classes/" + classId + "/invitations" && request.method() === "POST") {
      return json(201, {
        id: "7c1e0a10-7b21-4a11-8c11-222222222222",
        classId,
        email: "new@example.test",
        status: "pending",
        createdAt: "2026-12-02T10:00:00.000Z",
        expiresAt: "2026-12-09T10:00:00.000Z",
        acceptedAt: null,
        revokedAt: null,
        delivery: { state: "queued", attempts: 0, lastAttemptAt: null },
      });
    }
    if (path === "/v2/classes/" + classId + "/labs" && request.method() === "GET") {
      return json(200, {
        items: [
          {
            id: "257dcc57-e773-4465-a01b-dcd1102a4675",
            classId,
            title: "Synthetic Lab",
            opensAt: "2026-12-01T00:00:00.000Z",
            deadline: "2026-12-20T00:00:00.000Z",
            revision: 1,
          },
        ],
        nextCursor: null,
      });
    }
    if (path === "/v2/classes/" + classId + "/labs" && request.method() === "POST") {
      const body = JSON.parse(request.postData() ?? "{}");
      return json(201, {
        id: "8c1e0a10-7b21-4a11-8c11-999999999999",
        classId,
        title: body.title,
        modelNotice: "Synthetic model notice.",
      });
    }
    if (path.endsWith("/revoke")) {
      return json(200, {
        id: "7c1e0a10-7b21-4a11-8c11-111111111111",
        classId,
        email: "invited@example.test",
        status: "revoked",
        createdAt: "2026-12-02T10:00:00.000Z",
        expiresAt: "2026-12-09T10:00:00.000Z",
        acceptedAt: null,
        revokedAt: "2026-12-02T11:00:00.000Z",
        delivery: { state: "queued", attempts: 0, lastAttemptAt: null },
      });
    }
    if (path === "/v2/invitations/accept") {
      return json(200, {
        classId,
        className: "Synthetic Class",
        enrolledAt: "2026-12-02T11:00:00.000Z",
        alreadyEnrolled: false,
      });
    }
    if (path === "/v2/admin/classes") {
      return json(200, {
        items: [{ id: classId, name: "Synthetic Class", activeStudentCount: 2, taCount: 1 }],
        nextCursor: null,
      });
    }
    if (path === "/v2/admin/classes/" + classId + "/tas" && request.method() === "GET") {
      return json(200, {
        items: [
          {
            userId: "6f0c1a10-7b21-4a11-8c11-222222222222",
            email: "ta@example.test",
            displayName: "TA A",
            assignedAt: "2026-12-02T10:00:00.000Z",
            verification: "operator",
          },
        ],
        nextCursor: null,
      });
    }
    if (path === "/v2/admin/classes/" + classId + "/tas" && request.method() === "POST") {
      return json(201, {
        userId: "6f0c1a10-7b21-4a11-8c11-333333333333",
        classId,
        role: "ta",
        assignedAt: "2026-12-02T11:00:00.000Z",
      });
    }
    if (path.endsWith("/remove")) {
      return json(200, {
        userId: "6f0c1a10-7b21-4a11-8c11-222222222222",
        classId,
        role: "ta",
        removedAt: "2026-12-02T11:00:00.000Z",
      });
    }
    return route.abort();
  });
  return { context, calls };
}

test("registration stays generic and verification consumes a fragment token", async (t) => {
  const { context, calls } = await fixture(t, "student");
  const page = await context.newPage();
  await page.goto("/onboarding/register");
  await page.getByLabel("Email").fill("Student@Example.Test");
  await page.getByRole("button", { name: "Send verification link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  assert.equal(calls.filter((call) => call.path === "/v2/auth/register").length, 1);

  const token = "A".repeat(43);
  await page.goto(`/onboarding/verify#token=${token}`);
  await expect(page.getByRole("heading", { name: "Finish your account" })).toBeVisible();
  assert.equal(await page.evaluate(() => document.location.hash), "");
  await page.getByLabel("Display name").fill("Synthetic Student");
  await page.getByLabel("Password").fill("synthetic-password-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/live\/classes/);
  const complete = calls.find((call) => call.path === "/v2/auth/verifications/complete");
  assert.ok(complete);
  assert.equal(JSON.parse(complete.body).token, token);
  assert.equal(
    calls.some((call) => call.path.includes(token)),
    false,
  );
});

test("a signed-in student accepts the invitation explicitly", async (t) => {
  const { context, calls } = await fixture(t, "student");
  const page = await context.newPage();
  const token = "B".repeat(43);
  await page.goto(`/invitations/accept#token=${token}`);
  await page.getByRole("button", { name: "Join class" }).click();
  await expect(page.getByRole("heading", { name: "Invitation accepted" })).toBeVisible();
  const accept = calls.find((call) => call.path === "/v2/invitations/accept");
  assert.ok(accept);
  assert.equal(JSON.parse(accept.body).token, token);
  assert.equal(accept.headers["x-csrf-token"], csrf);
});

test("a TA issues and revokes invitations; an admin assigns and removes a TA", async (t) => {
  const ta = await fixture(t, "ta");
  let page = await ta.context.newPage();
  await page.goto(`/live/classes/${classId}/invitations`);
  await page.getByLabel("Student email").fill("new@example.test");
  await page.getByRole("button", { name: "Issue invitation" }).click();
  await expect(page.getByRole("status")).toContainText("Invitation for new@example.test");
  await page.getByRole("button", { name: "Revoke" }).click();
  assert.equal(ta.calls.filter((call) => call.path.endsWith("/revoke")).length, 1);
  await page.close();

  const adminFixture = await fixture(t, "admin");
  page = await adminFixture.context.newPage();
  await page.goto("/admin/classes");
  await page.getByLabel("Verified account email").fill("pristine@example.test");
  await page.getByRole("button", { name: "Assign TA" }).click();
  await expect(page.getByRole("status")).toContainText("Assigned");
  assert.equal(
    adminFixture.calls.filter((call) => call.path.endsWith("/tas") && call.method === "POST")
      .length,
    1,
  );
  await page.getByRole("button", { name: "Remove" }).click();
  assert.equal(adminFixture.calls.filter((call) => call.path.endsWith("/remove")).length, 1);
});

test("a TA imports JSON constraint and test files instead of adding rows", async (t) => {
  const ta = await fixture(t, "ta");
  const page = await ta.context.newPage();
  await page.goto(`/live/classes/${classId}/labs/new`);
  await page.getByLabel("Title").fill("Imported test lab");
  await page.getByLabel("Statement").fill("Synthetic imported tests.");
  await page.locator("#lab-opens").fill("2026-12-10T09:00");
  await page.locator("#lab-deadline").fill("2026-12-17T09:00");
  await page.locator("#lab-constraints-file").setInputFiles(exampleConstraintFile);
  await expect(page.getByRole("status", { name: "Imported constraints" })).toContainText(
    "2 constraints",
  );
  await page.locator("#lab-tests-file").setInputFiles(exampleTestFile);
  const testSummary = page.getByRole("status", { name: "Imported tests" });
  await expect(testSummary).toContainText("3 tests");
  await expect(testSummary).toContainText("test-file-example.json");
  await page.getByRole("button", { name: "Create lab" }).click();
  await expect(page.getByText("Created Imported test lab.")).toBeVisible();
  const create = ta.calls.find(
    (call) => call.path === `/v2/classes/${classId}/labs` && call.method === "POST",
  );
  assert.ok(create);
  const body = JSON.parse(create.body);
  assert.deepEqual(
    body.constraints.map((constraint) => constraint.id),
    ["C1", "C2"],
  );
  assert.equal(body.constraints[0].deduction, 3);
  assert.equal(body.constraints[1].text, "Implement merge sort.");
  assert.equal(body.tests.length, 3);
  assert.deepEqual(
    body.tests.map((test) => test.sample),
    [true, false, false],
  );
  assert.equal(body.tests[0].id, "sample-1");
  assert.equal(create.headers["x-csrf-token"], csrf);
});

test("navigation and page actions follow the signed-in role", async (t) => {
  const studentFixture = await fixture(t, "student");
  let page = await studentFixture.context.newPage();
  await page.goto("/labs");
  let nav = page.getByRole("navigation", { name: "Workspace" });
  await expect(nav.getByRole("link", { name: "Labs" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Classes" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Release results" })).toHaveCount(0);
  await page.goto("/publication");
  await expect(page.getByRole("link", { name: "View my result" })).toHaveAttribute(
    "href",
    "/live/labs/257dcc57-e773-4465-a01b-dcd1102a4675/result",
  );
  await expect(page.getByRole("button", { name: /Publish/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open review queue" })).toHaveCount(0);
  assert.equal(
    studentFixture.calls.some((call) => call.path.endsWith("/reviews")),
    false,
  );
  await page.close();

  const taFixture = await fixture(t, "ta");
  page = await taFixture.context.newPage();
  await page.goto("/labs");
  nav = page.getByRole("navigation", { name: "Workspace" });
  await expect(nav.getByRole("link", { name: "Classes" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Release results" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Labs" })).toHaveCount(0);
  await page.goto(`/live/classes/${classId}/labs/new`);
  await expect(page.getByRole("heading", { name: "Create lab" })).toBeVisible();
  await page.close();

  const adminFixture = await fixture(t, "admin");
  page = await adminFixture.context.newPage();
  await page.goto("/labs");
  nav = page.getByRole("navigation", { name: "Workspace" });
  await expect(nav.getByRole("link", { name: "TA administration" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Labs" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Classes" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Release results" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "All labs" })).toBeVisible();
  await page.goto("/live/classes");
  await expect(page.getByText("all classes · read-only")).toBeVisible();
  await page.goto(`/live/classes/${classId}`);
  await expect(page.getByText("Administrator view · inspect labs")).toBeVisible();
  await page.goto("/admin/classes");
  await expect(page.getByLabel("Verified account email")).toBeVisible();
});

test("a TA outside the class has no authoring or invitation controls", async (t) => {
  const { context, calls } = await fixture(t, "ta");
  const page = await context.newPage();
  const other = "/classes/6f0c1a10-7b21-4a11-8c11-bbbbbbbbbbbb";
  for (const route of ["labs/new", "invitations"]) {
    await page.goto(`/live${other}/${route}`);
    await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
    await expect(page.locator("#lab-title, #invite-student-email")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Invite a student" })).toHaveCount(0);
  }
  assert.equal(
    calls.some(({ path }) => path.startsWith(`/v2${other}/`)),
    false,
  );
});

test("a session change in another tab discards the previous TA's lab draft", async (t) => {
  const { context } = await fixture(t, "ta");
  const page = await context.newPage();
  await page.goto(`/live/classes/${classId}/labs/new`);
  const title = page.locator("#lab-title");
  await title.fill("Private draft for TA one");
  const second = await context.newPage();
  await second.goto("/live");
  await page.route("**/v2/auth/me", (route) =>
    route.fulfill({
      json: {
        user: { id: "6f0c1a10-7b21-4a11-8c11-333333333333", displayName: "TA Two", role: "ta" },
        classes: [{ id: classId, name: "Shared class" }],
      },
    }),
  );
  await second.evaluate(() =>
    window.localStorage.setItem("leetkob.live.session-change", "changed"),
  );
  await expect(page.getByText(/Shared class/).first()).toBeVisible();
  await expect(title).toHaveValue("");
});

async function openLabDraft(t) {
  const { context, calls } = await fixture(t, "ta");
  const page = await context.newPage();
  await page.goto(`/live/classes/${classId}/labs/new`);
  await page.locator("#lab-title").fill("F2 sorting");
  await page.locator("#lab-statement").fill("Sort the input.");
  await page.locator("#lab-opens").fill("2026-12-10T09:00");
  await page.locator("#lab-deadline").fill("2026-12-17T09:00");
  await page.locator("#lab-constraints-file").setInputFiles(exampleConstraintFile);
  await page.locator("#lab-tests-file").setInputFiles(exampleTestFile);
  await expect(page.getByRole("status", { name: "Imported tests" })).toContainText("2 hidden");
  await expect(page.getByRole("status", { name: "Imported constraints" })).toContainText(
    "2 constraints",
  );
  return {
    page,
    submit: page.locator('button[type="submit"]'),
    posts: () => calls.filter((c) => c.method === "POST" && c.path.endsWith("/labs")),
  };
}

test("TA edits both deductions and corrects an invalid schedule before creating a lab", async (t) => {
  const { page, submit, posts } = await openLabDraft(t);
  const first = page.getByLabel("Deduction for C1");
  await first.fill("1.255");
  await expect(first).toHaveAttribute("aria-invalid", "true");
  await expect(submit).toBeDisabled();
  await first.fill("1.25");
  await page.getByLabel("Deduction for C2").fill("2,75");
  await page.locator("#lab-deadline").fill("2026-12-10T09:00");
  await submit.click();
  await expect(page.locator("form").getByRole("alert")).toContainText("deadline must be after");
  assert.equal(posts().length, 0);
  await page.locator("#lab-deadline").fill("2026-12-17T09:00");
  await submit.click();
  await expect(page.getByRole("link", { name: "Open lab" })).toBeVisible();
  assert.deepEqual(
    JSON.parse(posts()[0].body).constraints.map((c) => c.deduction),
    [1.25, 2.75],
  );
  await expect(submit).toBeDisabled();
});

test("a failed replacement cannot silently submit older tests or constraints", async (t) => {
  const { page, submit, posts } = await openLabDraft(t);
  for (const [kind, file] of [
    ["tests", exampleTestFile],
    ["constraints", exampleConstraintFile],
  ]) {
    const input = page.locator(`#lab-${kind}-file`);
    await input.setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{"),
    });
    await expect(page.locator("form").getByRole("alert")).toContainText("not valid JSON");
    await expect(submit).toBeDisabled();
    await input.setInputFiles(file);
    await expect(submit).toBeEnabled();
  }
  assert.equal(posts().length, 0);
});

test("the newest file wins even if an earlier import finishes last", async (t) => {
  const { page, submit, posts } = await openLabDraft(t);
  await page.evaluate(() => {
    const read = window.File.prototype.text;
    window.File.prototype.text = async function () {
      if (this.name === "slow.json") {
        await new Promise((resolveRead) =>
          window.addEventListener("release-file", resolveRead, { once: true }),
        );
      }
      return read.call(this);
    };
  });
  const input = page.locator("#lab-tests-file");
  await input.setInputFiles({
    name: "slow.json",
    mimeType: "application/json",
    buffer: Buffer.from('[{"id":"old","input":"","expectedOutput":"","sample":true}]'),
  });
  await expect(submit).toBeDisabled();
  await input.setInputFiles(exampleTestFile);
  await expect(submit).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new window.Event("release-file")));
  await submit.click();
  await expect(page.getByRole("link", { name: "Open lab" })).toBeVisible();
  assert.deepEqual(
    JSON.parse(posts()[0].body).tests.map((test) => test.id),
    ["sample-1", "hidden-1", "hidden-2"],
  );
});

test("a lost create response reuses the key and a wrong-class receipt cannot confirm the lab", async (t) => {
  const { page, submit } = await openLabDraft(t);
  const keys = [];
  await page.route(`**/v2/classes/${classId}/labs`, async (route) => {
    const req = route.request();
    keys.push(req.headers()["idempotency-key"]);
    if (keys.length === 1) return route.abort();
    if (keys.length === 2)
      return route.fulfill({
        status: 201,
        json: {
          id: "8c1e0a10-7b21-4a11-8c11-999999999999",
          classId: "other",
          title: req.postDataJSON().title,
          modelNotice: "Notice",
        },
      });
    return route.fallback();
  });
  await submit.click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await submit.click();
  await expect.poll(() => keys.length).toBe(2);
  assert.ok(keys[0]);
  assert.equal(keys[1], keys[0]);
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open lab" })).toHaveCount(0);
  await page.locator("#lab-title").fill("Different lab");
  await submit.click();
  await expect(page.getByText("Created Different lab.")).toBeVisible();
  assert.notEqual(keys[2], keys[0]);
});
