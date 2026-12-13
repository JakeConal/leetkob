/* global document, getComputedStyle, window */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import process from "node:process";
import { after, before, test } from "node:test";
import { URL } from "node:url";

const origin = new URL(process.env.TA_PUBLISH_TEST_ORIGIN ?? "http://127.0.0.1:31062");
assert.equal(origin.hostname, "127.0.0.1", "UI fixtures must stay on loopback.");
assert.equal(origin.protocol, "http:");
assert.ok(process.env.TA_PUBLISH_PLAYWRIGHT_DIR);
const requirePlaywright = createRequire(
  resolve(process.env.TA_PUBLISH_PLAYWRIGHT_DIR, "package.json"),
);
const { chromium } = requirePlaywright("playwright");
const { expect } = requirePlaywright("playwright/test");
const classId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const labId = "11111111-1111-4111-8111-111111111111";
const submissionId = "22222222-2222-4222-8222-222222222222";
const classes = [{ id: classId, name: "Algorithms and problem solving" }];
const lab = {
  id: labId,
  classId,
  title: "Sorting values with duplicates",
  statement: "Read the values and print them in ascending order.",
  opensAt: "2025-01-01T00:00:00Z",
  deadline: "2026-01-01T00:00:00Z",
  revision: 1,
  limits: { cpuSeconds: 2, memoryMiB: 128 },
  modelNotice: "A teaching assistant confirms each deduction before publication.",
  constraints: [{ id: "C1", text: "Do not call std::sort.", deduction: 3 }],
  sampleTests: [{ id: "sample", input: "3\n9 1 4", expectedOutput: "1 4 9", sample: true }],
};
const cases = [
  { name: "landing", path: "/", role: "guest", heading: "Write code. Learn by doing." },
  {
    name: "catalog",
    path: "/labs",
    role: "student",
    heading: "A little practice. A better programmer.",
  },
  { name: "sign-in", path: "/live", role: "guest", heading: "Sign in" },
  { name: "signed-in", path: "/live", role: "ta", heading: "Signed in" },
  {
    name: "student-dashboard",
    path: "/live/dashboard",
    role: "student",
    heading: "Workspace overview",
  },
  {
    name: "teaching-dashboard",
    path: "/live/dashboard",
    role: "ta",
    heading: "Workspace overview",
  },
  { name: "register", path: "/onboarding/register", role: "guest", heading: "Create account" },
  {
    name: "verify-recovery",
    path: "/onboarding/verify",
    role: "guest",
    heading: "Verification link",
  },
  {
    name: "verify",
    path: `/onboarding/verify#token=${"A".repeat(43)}`,
    role: "guest",
    heading: "Finish your account",
  },
  {
    name: "invitation-recovery",
    path: "/invitations/accept",
    role: "guest",
    heading: "Invitation link",
  },
  {
    name: "accept-invitation",
    path: `/invitations/accept#token=${"A".repeat(43)}`,
    role: "student",
    heading: "Accept invitation",
  },
  { name: "classes", path: "/live/classes", role: "ta", heading: "Classes" },
  { name: "class-labs", path: `/live/classes/${classId}`, role: "ta", heading: "Labs" },
  {
    name: "create-lab",
    path: `/live/classes/${classId}/labs/new`,
    role: "ta",
    heading: "Create lab",
  },
  {
    name: "invitations",
    path: `/live/classes/${classId}/invitations`,
    role: "ta",
    heading: "Student invitations",
  },
  { name: "student-lab", path: `/live/labs/${labId}`, role: "student", heading: lab.title },
  { name: "staff-lab", path: `/live/labs/${labId}`, role: "admin", heading: lab.title },
  { name: "reviews", path: `/live/labs/${labId}/reviews`, role: "ta", heading: "Review queue" },
  {
    name: "submission",
    path: `/live/submissions/${submissionId}`,
    role: "student",
    heading: "Submission status",
  },
  {
    name: "published-result",
    path: `/live/labs/${labId}/result`,
    role: "student",
    heading: "Published result",
  },
  { name: "release", path: "/publication", role: "ta", heading: "Release results" },
  { name: "admin", path: "/admin/classes", role: "admin", heading: "TA administration" },
  { name: "not-found", path: "/live/not-found", role: "student", heading: "Not found" },
  { name: "unknown-route", path: "/page-that-does-not-exist", role: "guest", heading: "Not found" },
];
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function fixture(
  t,
  role,
  {
    catalogLabs = [lab],
    verdict = "AC",
    laterLabs = [],
    laterClasses = [],
    failNextPage = false,
  } = {},
) {
  const context = await browser.newContext({ baseURL: origin.origin });
  t.after(() => context.close());
  if (role !== "guest") {
    await context.addInitScript(() =>
      window.sessionStorage.setItem("leetkob.live.csrf", "synthetic-ui-csrf"),
    );
  }
  const writes = [];
  const nextPageFailures = new Set();
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() !== "GET") {
      writes.push(path);
      return route.abort();
    }
    const json = (body) => route.fulfill({ json: body });
    if (path === "/v2/auth/me") {
      if (role === "guest")
        return route.fulfill({
          status: 401,
          contentType: "application/problem+json",
          json: {
            status: 401,
            type: "https://leetkob.example/problems/authentication-required",
            detail: "Sign in required.",
          },
        });
      return json({
        user: { id: `synthetic-${role}`, displayName: "Synthetic Alex Nguyen", role },
        classes,
      });
    }
    if (
      failNextPage &&
      (path === "/v2/classes" || path === `/v2/classes/${classId}/labs`) &&
      url.searchParams.has("cursor") &&
      !nextPageFailures.has(path)
    ) {
      nextPageFailures.add(path);
      return route.fulfill({
        status: 503,
        json: { status: 503, detail: "Next page temporarily unavailable." },
      });
    }
    if (path === "/v2/classes") {
      return json(
        url.searchParams.has("cursor")
          ? { items: laterClasses, nextCursor: null }
          : { items: classes, nextCursor: laterClasses.length ? "next-classes" : null },
      );
    }
    if (path === `/v2/classes/${classId}/labs`)
      return json(
        url.searchParams.has("cursor")
          ? { items: laterLabs, nextCursor: null }
          : { items: catalogLabs, nextCursor: laterLabs.length ? "next-labs" : null },
      );
    if (path === `/v2/labs/${submissionId}/reviews`)
      return json({ items: [], nextCursor: null, processingPending: false, reviewPending: 0 });
    if (path.endsWith("/appeals"))
      return route.fulfill({
        status: 409,
        contentType: "application/problem+json",
        json: {
          status: 409,
          type: "https://leetkob.example/problems/grades-not-published",
          detail: "Publish the lab before viewing appeals.",
        },
      });
    if (path === `/v2/labs/${labId}`) return json(lab);
    if (path === `/v2/labs/${labId}/reviews`)
      return json({
        items: [
          {
            id: "finding-1",
            submissionId,
            labId,
            constraintId: "C1",
            constraintRevision: 1,
            revision: 1,
            source: "int main() {\n    return 0;\n}\n",
            checkerVerdict: "unsure",
            unsureCause: "provider-timeout",
            evidence: [{ line: 2, text: "    return 0;" }],
            deduction: 3,
            requiredReview: true,
          },
        ],
        nextCursor: null,
        processingPending: false,
        reviewPending: 1,
      });
    if (path === `/v2/submissions/${submissionId}`)
      return json({
        id: submissionId,
        labId,
        receivedAt: "2026-01-01T00:00:00Z",
        state: "judged",
        judge: { verdict, tests: [{ id: "sample", verdict, timeMs: 12 }] },
      });
    if (path === `/v2/labs/${labId}/grades/me/detail`)
      return json({
        labId,
        studentId: `synthetic-${role}`,
        grade: "7.00",
        formulaGrade: "7.00",
        gradeVersion: 1,
        publishedAt: "2026-03-01T00:00:00Z",
        appealDeadline: "2026-03-08T00:00:00Z",
        countedSubmissionId: null,
        manualAdjustment: null,
        deductions: [
          {
            id: "deduction-1",
            constraintId: "C1",
            amount: "3.00",
            reason: "Confirmed by the assigned teaching assistant.",
            status: "confirmed",
            evidenceLines: [],
            appeal: null,
          },
        ],
      });
    if (path === `/v2/classes/${classId}/invitations`)
      return json({
        items: [
          {
            id: "invitation-1",
            classId,
            email: "student-with-a-long-address@example.test",
            status: "pending",
            createdAt: "2026-01-01T00:00:00Z",
            expiresAt: "2026-12-09T00:00:00Z",
            acceptedAt: null,
            revokedAt: null,
            delivery: { state: "queued", attempts: 0, lastAttemptAt: null },
          },
        ],
        nextCursor: null,
      });
    if (path === "/v2/admin/classes")
      return json({
        items: [{ ...classes[0], activeStudentCount: 24, taCount: 1 }],
        nextCursor: null,
      });
    if (path === `/v2/admin/classes/${classId}/tas`)
      return json({
        items: [
          {
            userId: "ta-1",
            displayName: "Synthetic TA",
            email: "teaching-assistant-with-a-long-address@example.test",
            assignedAt: "2026-01-01T00:00:00Z",
            verification: "verified",
          },
        ],
        nextCursor: null,
      });
    return route.abort();
  });
  return { page: await context.newPage(), writes };
}

test("a failed next page keeps the loaded classes and labs available for retry", async (t) => {
  const nextClass = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Advanced algorithms" };
  const nextLab = { ...lab, id: submissionId, title: "Searching a sorted collection" };
  const { page } = await fixture(t, "ta", {
    laterClasses: [nextClass],
    laterLabs: [nextLab],
    failNextPage: true,
  });
  for (const { path, button, first, next } of [
    {
      path: "/live/classes",
      button: "Load more classes",
      first: classes[0].name,
      next: nextClass.name,
    },
    {
      path: `/live/classes/${classId}`,
      button: "Load more labs",
      first: lab.title,
      next: nextLab.title,
    },
  ]) {
    await page.goto(path);
    const loadMore = page.getByRole("button", { name: button });
    const firstItem = page.getByRole("link", { name: new RegExp(first) });
    await expect(firstItem).toBeVisible();
    await loadMore.click();
    await expect(page.getByText("Next page temporarily unavailable.")).toBeVisible();
    await expect(firstItem).toBeVisible();
    await loadMore.click();
    await expect(page.getByRole("link", { name: new RegExp(next) })).toBeVisible();
    await expect(firstItem).toBeVisible();
  }
});

test("mastheads and the workspace side rail remain visible while scrolling", async (t) => {
  const { page } = await fixture(t, "ta");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 600 });

    await page.goto("/");
    const masthead = page.getByRole("banner");
    await page.getByRole("link", { name: "How it works" }).click();
    const heading = page.getByRole("heading", { name: "How it works" });
    await expect(heading).toBeInViewport();
    const landingBar = await masthead.boundingBox();
    assert.equal(landingBar.y, 0);
    assert.ok((await heading.boundingBox()).y >= landingBar.height);
    assert.ok(await page.evaluate(() => window.scrollY > 0));

    await page.goto(`/live/classes/${classId}/labs/new`);
    await page.getByRole("heading", { name: "Create lab", exact: true }).waitFor();
    await masthead.getByRole("button", { name: "Sign out" }).waitFor();
    await page.locator('.live-form-index a[href="#lab-tests"]').click();
    const tests = await page.locator("#lab-tests").boundingBox();
    const workspaceBar = await masthead.boundingBox();
    assert.equal(workspaceBar.y, 0);
    assert.ok(tests.y >= workspaceBar.height);
    assert.ok(await page.evaluate(() => window.scrollY > 0));
    if (width > 700) {
      const workspaceNavigation = page.getByRole("navigation", { name: "Workspace", exact: true });
      assert.equal((await workspaceNavigation.boundingBox()).y, workspaceBar.height);
      await expect(
        workspaceNavigation.getByRole("link", { name: "Release results" }),
      ).toBeInViewport();
    }
  }
});

test("the example, sign-in and registration cards use a shared transition", async (t) => {
  const { page } = await fixture(t, "guest");
  await page.addInitScript(() => {
    window.accountTransitions = [];
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (options) => {
      const transition = start(options);
      void transition.ready.then(
        () => {
          const type = [...transition.types].find(
            (name) => name === "sign-in" || name === "create-account",
          );
          if (type) {
            const group = getComputedStyle(
              document.documentElement,
              "::view-transition-group(account-card)",
            );
            window.accountTransitions.push({ type, animated: group.animationName !== "none" });
          }
        },
        () => {},
      );
      return transition;
    };
  });

  for (const { width, landmark, reducedMotion, animated } of [
    { width: 1440, landmark: "main", reducedMotion: "no-preference", animated: true },
    { width: 375, landmark: "banner", reducedMotion: "no-preference", animated: true },
    { width: 375, landmark: "main", reducedMotion: "reduce", animated: false },
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    await expect(page.getByText("Example lab", { exact: true })).toBeVisible();
    assert.deepEqual(await page.evaluate(() => window.accountTransitions), []);
    await page.getByRole(landmark).getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(new URL("/live", origin).href);
    await expect(page.getByRole("textbox", { name: "Email", exact: true })).toBeVisible();
    const signIn = { type: "sign-in", animated };
    const createAccount = { type: "create-account", animated };
    await expect.poll(() => page.evaluate(() => window.accountTransitions)).toEqual([signIn]);

    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(new URL("/onboarding/register", origin).href);
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.accountTransitions))
      .toEqual([signIn, createAccount]);

    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(new URL("/live", origin).href);
    await expect
      .poll(() => page.evaluate(() => window.accountTransitions))
      .toEqual([signIn, createAccount, signIn]);
  }
});

test("syntax colors distinguish C++ and JSON tokens without changing the source text", async (t) => {
  const { page } = await fixture(t, "ta");
  await page.goto("/");
  const example = page.getByLabel("Example C++17 solution");
  await expect(example.locator(".code-token--directive")).toContainText("#include <iostream>");
  await expect(example.locator(".code-token--string")).toHaveCSS("color", "rgb(22, 101, 52)");

  await page.goto(`/live/labs/${labId}/reviews`);
  const source = page.getByLabel("Submitted source");
  await expect(source.locator(".live-source-hit .code-token--keyword")).toHaveText("return");
  await expect(source.locator(".code-token--number")).toHaveCSS("color", "rgb(34, 90, 148)");
  await expect(
    page.getByRole("region", { name: "Evidence lines" }).locator(".code-token--keyword"),
  ).toHaveText("return");

  await page.goto(`/live/classes/${classId}/labs/new`);
  for (const label of ["Constraint file format", "Test file format"]) {
    await page.getByText(label, { exact: true }).click();
    const code = page.getByLabel(`${label} example`);
    await expect(code.locator(".code-token--property").first()).toHaveCSS(
      "color",
      "rgb(91, 62, 146)",
    );
    const json = await code.textContent();
    const example = JSON.parse(json);
    if (label === "Test file format") {
      assert.equal(example.tests[0].input, "4\n9 1 4 2\n");
      assert.equal(example.tests[0].expectedOutput, "1 2 4 9\n");
    }
  }
});

test("status colors follow the outcome across the catalog, reviews, invitations and judge", async (t) => {
  const green = "rgb(22, 101, 52)";
  const amber = "rgb(138, 74, 5)";
  const blue = "rgb(30, 79, 138)";
  const red = "rgb(163, 41, 54)";
  const slate = "rgb(75, 85, 99)";
  const { page } = await fixture(t, "ta", {
    catalogLabs: [
      lab,
      { ...lab, id: classId, title: "Open lab", deadline: "2100-01-01T00:00:00Z" },
      {
        ...lab,
        id: submissionId,
        title: "Upcoming lab",
        opensAt: "2100-01-01T00:00:00Z",
        deadline: "2100-01-02T00:00:00Z",
      },
    ],
  });

  await page.goto("/");
  await expect(page.getByText("Sample passed", { exact: true })).toHaveCSS("color", green);

  await page.goto("/labs");
  for (const [label, color] of [
    ["Open", green],
    ["Upcoming", amber],
    ["Closed", slate],
  ]) {
    await expect(page.getByRole("cell").getByText(label, { exact: true })).toHaveCSS(
      "color",
      color,
    );
  }

  await page.goto(`/live/classes/${classId}/invitations`);
  await expect(page.getByText("pending", { exact: true })).toHaveCSS("color", amber);
  await expect(page.getByText("queued", { exact: true })).toHaveCSS("color", blue);

  await page.goto(`/live/labs/${labId}/reviews`);
  await expect(page.getByText("Checker unsure", { exact: true })).toHaveCSS("color", amber);
  await expect(page.getByText("Pending reviews: 1", { exact: true })).toHaveCSS("color", amber);
  await expect(page.getByText("Processing complete.", { exact: true })).toHaveCSS("color", green);

  for (const [verdict, label, color, surface] of [
    ["AC", "Accepted", green, "rgb(232, 245, 236)"],
    ["WA", "Wrong answer", red, "rgb(252, 236, 239)"],
  ]) {
    const { page: submission } = await fixture(t, "student", { verdict });
    await submission.goto(`/live/submissions/${submissionId}`);
    const summary = submission.locator(".judge-summary");
    await expect(summary.getByText(label, { exact: true })).toHaveCSS("color", color);
    await expect(summary).toHaveCSS("background-color", surface);
    await expect(submission.getByRole("cell").getByText(verdict, { exact: true })).toHaveCSS(
      "color",
      color,
    );
  }
});

test("student dashboard resumes a draft and orders deadlines across catalog pages", async (t) => {
  const later = { ...lab, deadline: "2100-06-01T00:00:00Z" };
  const sooner = {
    ...lab,
    id: submissionId,
    title: "Deadline on the second page",
    deadline: "2100-01-01T00:00:00Z",
  };
  const { page } = await fixture(t, "student", { catalogLabs: [later], laterLabs: [sooner] });
  await page.goto(`/live/labs/${labId}`);
  const source = "int main() { return 42; }";
  await page.getByLabel("C++17 source").fill(source);
  await page.getByRole("link", { name: "Overview" }).click();

  await expect(page.getByRole("link", { name: "Resume draft" })).toHaveAttribute(
    "href",
    `/live/labs/${labId}`,
  );
  const deadlines = page.getByRole("region", { name: "Upcoming deadlines" });
  await expect(deadlines.getByRole("link")).toHaveText([sooner.title, later.title]);
  await expect(page.getByRole("heading", { name: "Review and release" })).toHaveCount(0);
  await page.getByRole("link", { name: "Resume draft" }).click();
  await expect(page.getByLabel("C++17 source")).toHaveValue(source);
});

test("teaching dashboard displays readiness without exposing evidence or publishing", async (t) => {
  const readyLab = { ...lab, id: submissionId, title: "Lab with complete checks" };
  const { page, writes } = await fixture(t, "ta", { catalogLabs: [lab, readyLab] });
  await page.goto("/live/dashboard");
  const roster = page.getByRole("region", { name: "Review and release" });
  await expect(roster.getByText("1 review pending")).toBeVisible();
  await expect(roster.getByText("Checks complete")).toBeVisible();
  await expect(roster.getByRole("link", { name: readyLab.title })).toHaveAttribute(
    "href",
    `/live/labs/${readyLab.id}/reviews`,
  );
  await expect(page.getByRole("button", { name: /publish/i })).toHaveCount(0);
  await expect(page.getByText("Do not call std::sort.")).toHaveCount(0);
  assert.deepEqual(writes, []);
});

test("the example responds to hovering and keyboard focus while respecting reduced motion", async (t) => {
  const { page } = await fixture(t, "guest");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");

  const preview = page.getByRole("figure");
  const source = page.getByLabel("Example C++17 solution");
  const code = source.locator("code");
  const row = code.locator(":scope > span").filter({ hasText: "std::cin" });
  const text = await code.textContent();
  assert.equal(text.split("\n").length, 8);
  assert.match(text, /\n {4}std::cin >> a >> b;\n/);

  await row.hover();
  await expect(preview).toHaveCSS("border-top-color", "rgb(201, 0, 0)");
  await expect(preview).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -3)");
  await expect(row).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(source).toHaveCSS("cursor", "text");

  await page.mouse.move(1, 1);
  await expect(preview).toHaveCSS("border-top-color", "rgb(0, 0, 0)");
  await source.focus();
  await expect(preview).toHaveCSS("border-top-color", "rgb(201, 0, 0)");
  await expect(preview).toHaveCSS("transform", "none");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await row.hover();
  await expect(preview).toHaveCSS("transform", "none");
  await expect(preview).toHaveCSS("border-top-color", "rgb(201, 0, 0)");
});

for (const entry of cases) {
  test(`${entry.name}: readable, touch-friendly layout at phone, tablet and desktop widths`, async (t) => {
    const { page, writes } = await fixture(t, entry.role);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(entry.path);
      await expect(
        page.getByRole("heading", { name: entry.heading, exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveCount(1);
      if (entry.path === "/live" || entry.name === "register") {
        await expect(page.getByRole("navigation")).toHaveCount(0);
        await expect(page.getByRole("banner")).toHaveCount(0);
        await expect(page.getByRole("complementary")).toHaveCount(0);
        await expect(page.getByRole("contentinfo")).toHaveCount(0);
      }
      const settledContent = {
        catalog: ".catalog-table tbody tr",
        admin: ".live-admin-tas tbody tr",
        invitations: ".live-invitations-table tbody tr",
        reviews: ".live-source",
        release: ".live-gate-facts",
      }[entry.name];
      if (settledContent) await expect(page.locator(settledContent).first()).toBeVisible();
      await expect(page.locator(".live-loading")).toHaveCount(0);
      if (entry.name === "sign-in" && width === 320) {
        const password = page.getByLabel("Password", { exact: true });
        await expect(password).toHaveAttribute("type", "password");
        await page.getByRole("button", { name: "Show password" }).click();
        await expect(password).toHaveAttribute("type", "text");
        await page.getByRole("button", { name: "Hide password" }).click();
        await expect(password).toHaveAttribute("type", "password");
      }
      await page.evaluate(() => document.fonts.ready);
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        controls: [
          ...document.querySelectorAll(
            "main button, main a.live-button, main input:not([type=file]):not([type=radio]), main select",
          ),
        ]
          .filter((element) => element.getClientRects().length > 0)
          .map((element) => ({
            text: element.textContent.trim() || element.getAttribute("aria-label") || element.id,
            height: element.getBoundingClientRect().height,
            font: Number.parseFloat(getComputedStyle(element).fontSize),
          })),
      }));
      assert.equal(layout.overflow, 0, `${entry.name}: page overflow at ${width}px`);
      assert.deepEqual(
        layout.controls.filter(({ height }) => height < 44),
        [],
        `${entry.name}: small touch targets at ${width}px`,
      );
      assert.deepEqual(
        layout.controls.filter(({ font }) => font < 14),
        [],
        `${entry.name}: undersized control text at ${width}px`,
      );
      if (entry.name === "create-lab") {
        const placement = await page.evaluate(() => ({
          submitTop: document.querySelector(".live-submit-bar").getBoundingClientRect().top,
          lastSectionBottom: document.querySelector("#lab-tests").getBoundingClientRect().bottom,
        }));
        assert.ok(
          placement.submitTop >= placement.lastSectionBottom,
          "Submit actions cannot cover authoring fields.",
        );
      }
      if (entry.name === "admin" && width === 320) {
        const email = page.getByRole("cell", {
          name: /teaching-assistant-with-a-long-address@example\.test/,
        });
        await expect(email).toHaveCSS("white-space", "normal");
        assert.equal(
          await email.evaluate((element) => element.scrollWidth > element.clientWidth),
          false,
          "The full email must wrap, not clip.",
        );
      }
      if (process.env.UI_SCREENSHOT_DIR) {
        await page.screenshot({
          path: resolve(process.env.UI_SCREENSHOT_DIR, `${entry.name}-${width}.png`),
          fullPage: true,
        });
      }
    }
    assert.deepEqual(errors, [], "No browser runtime errors.");
    assert.deepEqual(writes, [], "UI inspection must never send mutations.");
  });
}
