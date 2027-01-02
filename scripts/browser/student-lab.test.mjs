/* global document, getComputedStyle, scrollTo, sessionStorage */
import assert from "node:assert/strict";
import { resolve } from "node:path";
import process from "node:process";
import { after, before, test } from "node:test";
import { URL } from "node:url";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin();

const lab = {
  id: "1b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01",
  classId: "2c1b7b37-1a0f-4e4e-b3f2-6d8f8f0f2f12",
  title: "Merge sort with duplicate values",
  statement: "Read an integer n and n numbers. Print the numbers in ascending order.",
  opensAt: "2026-12-01T04:00:00Z",
  deadline: "2026-12-25T15:00:00Z",
  revision: 1,
  modelNotice: "A teaching assistant confirms every deduction before publishing.",
  limits: { cpuSeconds: 2, memoryMiB: 128 },
  constraints: [{ id: "C1", text: "Do not call std::sort.", deduction: 3 }],
  sampleTests: [{ id: "sample", input: "3\n9 1 4\n", expectedOutput: "1 4 9\n", sample: true }],
};
const verdict = {
  labId: lab.id,
  id: "57000000-0000-4000-8000-000000000001",
  receivedAt: "2026-12-02T04:00:00Z",
};
const source =
  '#include <iostream>\n// Keep this comment\nint main() {\n\tstd::cout << "hello";\n\treturn 0;\n}\n';
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
});
after(async () => {
  await browser?.close();
});

async function openLab(t, viewport, role = "student", { withCatalog = false } = {}) {
  const context = await browser.newContext({ baseURL: origin.origin, viewport });
  t.after(() => context.close());
  // Keep the synthetic student session inside the submission window.
  await context.clock.setFixedTime(new Date("2026-12-02T04:05:00Z"));
  await context.addInitScript(() => sessionStorage.setItem("leetkob.live.csrf", "fixture-csrf"));
  const submissions = [];
  const historyRequests = [];
  const account = { id: role };
  // The typography journey visits the catalog of the class that owns this lab.
  // Keep the existing no-class fixture for unrelated editor/session tests.
  const classes = withCatalog ? [{ id: lab.classId, name: "Synthetic algorithms" }] : [];
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    switch (new URL(request.url()).pathname) {
      case "/v2/auth/me":
        return route.fulfill({
          json: {
            user: { id: account.id, displayName: `Synthetic ${account.id}`, role },
            classes,
          },
        });
      case "/v2/classes":
        return route.fulfill({ json: { items: classes, nextCursor: null } });
      case `/v2/classes/${lab.classId}/labs`:
        if (!withCatalog || request.method() !== "GET") return route.abort();
        return route.fulfill({
          json: {
            items: [
              {
                id: lab.id,
                classId: lab.classId,
                title: lab.title,
                opensAt: lab.opensAt,
                deadline: lab.deadline,
                revision: lab.revision,
              },
            ],
            nextCursor: null,
          },
        });
      case `/v2/labs/${lab.id}`:
        return route.fulfill({ json: lab });
      case `/v2/labs/${lab.id}/submissions`:
        if (request.method() === "GET") {
          const cursor = new URL(request.url()).searchParams.get("cursor");
          historyRequests.push(cursor);
          if (account.id !== "student") {
            return route.fulfill({ json: { items: [], nextCursor: null } });
          }
          return route.fulfill({
            json:
              cursor === null
                ? {
                    items: [{ ...verdict, state: "judged", judge: { verdict: "AC", tests: [] } }],
                    nextCursor: "older+/=opaque",
                  }
                : {
                    items: [
                      {
                        ...verdict,
                        id: "57000000-0000-4000-8000-000000000002",
                        receivedAt: "2026-12-02T03:20:30Z",
                        state: "judged",
                        judge: { verdict: "WA", tests: [] },
                      },
                    ],
                    nextCursor: null,
                  },
          });
        }
        submissions.push(request.postDataJSON());
        assert.equal(request.headers()["x-csrf-token"], "fixture-csrf");
        if (submissions.length === 1) {
          return route.fulfill({
            status: 409,
            contentType: "application/problem+json",
            json: {
              type: "https://leetkob.example/problems/conflict",
              status: 409,
              detail: "Try again.",
            },
          });
        }
        return route.fulfill({ status: 202, json: { ...verdict, state: "queued" } });
      case `/v2/submissions/${verdict.id}`:
        return route.fulfill({
          json: {
            ...verdict,
            state: "judged",
            judge: { verdict: "AC", tests: [{ id: "sample", verdict: "AC", timeMs: 8 }] },
          },
        });
      default:
        return route.abort();
    }
  });
  const page = await context.newPage();
  await page.goto(`/live/labs/${lab.id}`);
  if (role === "student") {
    await expect(page.getByLabel("C++17 source")).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { name: "Review this lab" })).toBeVisible();
  }
  return { page, submissions, historyRequests, account };
}

test("lab navigation and editor stay readable from desktop to narrow phones", async (t) => {
  const { page } = await openLab(t, { width: 1440, height: 900 });
  await page.getByLabel("C++17 source").fill(source);
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [375, 812],
    [320, 680],
  ]) {
    await page.setViewportSize({ width, height });
    const layout = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        tabHeights: [...document.querySelectorAll("[role=tab]")].map(
          (tab) => tab.getBoundingClientRect().height,
        ),
        labNavHeight: box(".workspace-nav-item").height,
        labNavWidth: box(".workspace-nav").width,
        problemRight: box(".problem-pane").right,
        problemBottom: box(".problem-pane").bottom,
        editorLeft: box(".solution-pane").left,
        editorTop: box(".solution-pane").top,
      };
    });
    assert.equal(layout.overflow, 0, `page overflow at ${width}px`);
    assert.ok(layout.tabHeights.every((height) => height >= 44));
    assert.equal(new Set(layout.tabHeights).size, 1);
    assert.ok(layout.labNavHeight >= 44);
    if (width === 1440) {
      assert.ok(layout.labNavWidth >= 200);
      assert.equal(layout.problemRight, layout.editorLeft);
    } else {
      assert.equal(layout.problemBottom, layout.editorTop);
      await expect(page.getByRole("link", { name: "Go to editor" })).toBeVisible();
    }
    if (process.env.STUDENT_LAB_SCREENSHOT_DIR) {
      await page.evaluate(() => {
        document.activeElement.blur();
        scrollTo(0, 0);
      });
      await page.screenshot({
        path: resolve(process.env.STUDENT_LAB_SCREENSHOT_DIR, `student-lab-${width}.png`),
      });
      if (width !== 1440) {
        await page.locator(".editor-heading").evaluate((heading) => heading.scrollIntoView());
        await page.screenshot({
          path: resolve(process.env.STUDENT_LAB_SCREENSHOT_DIR, `student-editor-${width}.png`),
        });
      }
    }
  }
  await page.getByRole("link", { name: "Go to editor" }).click();
  await expect(page.getByLabel("C++17 source")).toBeFocused();
});

test("tab labels keep their font size and weight when selection changes", async (t) => {
  const { page } = await openLab(t, { width: 375, height: 812 }, "student", { withCatalog: true });
  const typography = (labels) =>
    labels.evaluateAll((elements) =>
      elements.map((element) => {
        const { fontSize, fontWeight } = getComputedStyle(element);
        return { fontSize, fontWeight };
      }),
    );
  const tabs = page.getByRole("tab");
  const labTypography = await typography(tabs);
  await page.getByRole("tab", { name: "Sample tests" }).click();
  assert.deepEqual(await typography(tabs), labTypography);
  await page.getByRole("tab", { name: "Description" }).click();
  assert.deepEqual(await typography(tabs), labTypography);

  const navigation = page.getByRole("navigation", { name: "Workspace" });
  const links = navigation.getByRole("link");
  for (const [width, height] of [
    [375, 812],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const labNavigation = await typography(links);
    await navigation.getByRole("link", { name: "Classes", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Classes", exact: true })).toBeVisible();
    assert.deepEqual(await typography(links), labNavigation);
    await page.goBack();
    await expect(page.getByRole("heading", { name: lab.title })).toBeVisible();
    assert.deepEqual(await typography(links), labNavigation);
  }

  await navigation.getByRole("link", { name: "Labs", exact: true }).click();
  const catalogTabs = page.locator(".catalog-tabs button");
  await expect(catalogTabs.first()).toBeVisible();
  await expect(catalogTabs).toHaveCount(4);
  await expect(page.getByRole("link", { name: lab.title, exact: true })).toBeVisible();
  const allLabs = page.getByRole("button", { name: "All labs", exact: true });
  const openLabs = page.getByRole("button", { name: "Open", exact: true });
  for (const [width, height] of [
    [375, 812],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(allLabs).toHaveAttribute("aria-pressed", "true");
    const catalogTypography = await typography(catalogTabs);
    await openLabs.click();
    await expect(openLabs).toHaveAttribute("aria-pressed", "true");
    await expect(allLabs).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("link", { name: lab.title, exact: true })).toBeVisible();
    assert.deepEqual(await typography(catalogTabs), catalogTypography);
    await allLabs.click();
    await expect(allLabs).toHaveAttribute("aria-pressed", "true");
    assert.deepEqual(await typography(catalogTabs), catalogTypography);
  }
});

test("student can navigate tabs, edit highlighted C++, undo clear and submit", async (t) => {
  const { page, submissions } = await openLab(t, { width: 375, height: 812 });
  const description = page.getByRole("tab", { name: "Description" });
  await description.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Constraints" })).toBeFocused();
  await expect(page.getByRole("tabpanel")).toContainText("Do not call std::sort.");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Submissions" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tabpanel")).toContainText("Expected output");

  const editor = page.getByLabel("C++17 source");
  const submit = page.getByRole("button", { name: "Submit for judging" });
  await expect(submit).toBeDisabled();
  await editor.fill(source);
  for (const [kind, text] of [
    ["directive", "#include <iostream>"],
    ["comment", "// Keep this comment"],
    ["keyword", "int"],
    ["string", '"hello"'],
    ["number", "0"],
  ]) {
    await expect(page.locator(`.code-token--${kind}`).getByText(text, { exact: true })).toHaveCount(
      1,
    );
  }
  const alignment = await editor.evaluate((textarea) => {
    const mirror = textarea.parentElement.querySelector("pre");
    const code = mirror.querySelector("code");
    return {
      actualFont: getComputedStyle(textarea).font,
      highlightFont: getComputedStyle(code).font,
      actualInset: getComputedStyle(textarea).padding,
      highlightInset: getComputedStyle(mirror).padding,
      codeInset: getComputedStyle(code).padding,
    };
  });
  assert.equal(alignment.actualFont, alignment.highlightFont);
  assert.equal(alignment.actualInset, alignment.highlightInset);
  assert.equal(alignment.codeInset, "0px");

  const longSource = Array(40)
    .fill(`// ${"x".repeat(100)}`)
    .join("\n");
  await editor.fill(longSource);
  await editor.evaluate((textarea) => textarea.scrollTo(100, 160));
  await expect(page.locator(".code-editor-highlight code")).toHaveCSS(
    "transform",
    "matrix(1, 0, 0, 1, -100, -160)",
  );
  await editor.fill(source);
  await page.getByRole("button", { name: "Clear code" }).click();
  await expect(editor).toHaveValue("");
  await page.getByRole("button", { name: "Undo clear" }).click();
  await expect(editor).toHaveValue(source);
  await editor.fill("é".repeat(32_769));
  await expect(page.getByText("Source exceeds the submission limit")).toBeVisible();
  await expect(submit).toBeDisabled();

  await editor.fill(source);
  await submit.click();
  await expect(page.getByText("Try again.")).toBeVisible();
  await expect(editor).toHaveValue(source);
  await submit.click();
  await expect(page.getByRole("heading", { name: "Submission result" })).toBeFocused();
  await expect(page.getByRole("table")).toContainText("AC");
  await expect(page.getByText(verdict.id, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open submission details" })).toHaveAttribute(
    "href",
    `/live/submissions/${verdict.id}`,
  );
  assert.deepEqual(submissions, [{ source }, { source }]);
});

test("drafts survive a reload, stay scoped to the account, and respect edits in another tab", async (t) => {
  const { page, account, submissions } = await openLab(t, { width: 375, height: 812 });
  const editor = page.getByLabel("C++17 source");
  await editor.fill(source);
  await expect(page.getByText("Draft saved on this browser")).toBeVisible();
  await page.reload();
  await expect(editor).toHaveValue(source);
  await expect(page.getByText("Draft restored on this browser")).toBeVisible();

  const otherTab = await page.context().newPage();
  await otherTab.goto(`/live/labs/${lab.id}`);
  const otherEditor = otherTab.getByLabel("C++17 source");
  await expect(otherEditor).toHaveValue(source);
  const newer = source.replace("hello", "newer");
  await otherEditor.fill(newer);
  await page.getByRole("button", { name: "Clear code" }).click();
  await expect(
    page.getByText("The saved draft changed in another tab.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open saved draft" }).click();
  await expect(editor).toHaveValue(newer);

  account.id = "different-student";
  await page.reload();
  await expect(editor).toBeEditable();
  await expect(editor).toHaveValue("");
  account.id = "student";
  await page.reload();
  await expect(editor).toHaveValue(newer);
  await page.getByRole("button", { name: "Clear code" }).click();
  await page.reload();
  await expect(editor).toBeEditable();
  await expect(editor).toHaveValue("");
  assert.deepEqual(submissions, []);
});

test("submission history loads on demand, paginates, and links to the verdict detail", async (t) => {
  const { page, account, historyRequests } = await openLab(t, { width: 320, height: 680 });
  assert.deepEqual(historyRequests, []);
  const tab = page.getByRole("tab", { name: "Submissions" });
  await tab.click();
  const panel = page.getByRole("tabpanel", { name: "Submissions" });
  await expect(panel.getByText("Accepted", { exact: true })).toHaveCSS("color", "rgb(22, 101, 52)");
  await panel.getByRole("button", { name: "Load older submissions" }).click();
  await expect(panel.getByText("Wrong answer", { exact: true })).toHaveCSS(
    "color",
    "rgb(163, 41, 54)",
  );
  assert.deepEqual(historyRequests, [null, "older+/=opaque"]);
  await panel.getByRole("link").first().click();
  await expect(page.getByRole("heading", { name: "Submission status" })).toBeVisible();
  account.id = "different-student";
  await page.goto(`/live/labs/${lab.id}`);
  await tab.click();
  await expect(
    panel.getByText("You have not submitted a solution for this lab yet."),
  ).toBeVisible();
  await expect(panel.getByRole("link")).toHaveCount(0);
});

for (const role of ["ta", "admin"]) {
  test(`${role} keeps a read-only lab with responsive role navigation`, async (t) => {
    const { page, submissions } = await openLab(t, { width: 1440, height: 900 }, role);
    await expect(
      page.getByText(role === "admin" ? "Administrator view" : "Teaching assistant view", {
        exact: true,
      }),
    ).toBeVisible();
    const review = page.getByRole("region", { name: "Review this lab" });
    await expect(review.getByRole("link", { name: "Open review queue" })).toHaveAttribute(
      "href",
      `/live/labs/${lab.id}/reviews`,
    );
    await expect(review.getByRole("link", { name: "Back to class" })).toHaveAttribute(
      "href",
      `/live/classes/${lab.classId}`,
    );
    await expect(page.getByLabel("C++17 source")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Submit for judging" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Clear code|Undo clear/ })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Submissions" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Published grade" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Go to editor" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Submission result" })).toHaveCount(0);
    await page.getByRole("tab", { name: "Sample tests" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("1 4 9");
    const nav = page.getByRole("navigation", { name: "Workspace" });
    await expect(nav.getByRole("link")).toHaveText(
      role === "admin"
        ? ["Overview", "Labs", "Classes", "Release results", "TA administration"]
        : ["Overview", "Classes", "Release results"],
    );
    await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/live/dashboard",
    );
    for (const width of [1440, 768, 375, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(nav).toBeVisible();
      const layout = await nav.evaluate((element) => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        links: [...element.querySelectorAll("a")].map((link) => {
          const { left, right, height } = link.getBoundingClientRect();
          return { left, right, height };
        }),
      }));
      assert.equal(layout.overflow, 0, `${role} overflow at ${width}px`);
      assert.ok(
        layout.links.every(
          ({ left, right, height }) => left >= 0 && right <= width && height >= 44,
        ),
        `${role} navigation must stay inside the viewport at ${width}px`,
      );
    }
    assert.deepEqual(submissions, []);
  });
}

test("lab keeps the Swiss theme and source remains readable in forced colors", async (t) => {
  const { page } = await openLab(t, { width: 1440, height: 900 });
  const editor = page.getByLabel("C++17 source");
  await editor.fill(source);
  await expect(page.getByRole("button", { name: "Submit for judging" })).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
  await expect(page.locator(".code-editor")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator(".lab-workspace-summary")).toHaveCSS(
    "border-left-color",
    "rgb(201, 0, 0)",
  );
  await page.emulateMedia({ forcedColors: "active" });
  await expect(page.locator(".code-editor-highlight")).toBeHidden();
  await expect(editor).not.toHaveCSS("color", "rgba(0, 0, 0, 0)");
  await expect(editor).toHaveValue(source);
});

test("administrator can still inspect a dedicated submission status", async (t) => {
  const { page, submissions } = await openLab(t, { width: 375, height: 812 }, "admin");
  await page.goto(`/live/submissions/${verdict.id}`);
  await expect(page.getByRole("heading", { name: "Submission status", exact: true })).toBeVisible();
  await expect(page.getByText("Read-only administrator view.", { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toContainText("AC");
  await expect(page.getByRole("button", { name: "Refresh status" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit for judging" })).toHaveCount(0);
  assert.deepEqual(submissions, []);
});

test("a lost receipt reuses its key only for a retry of the same submission", async (t) => {
  const { page } = await openLab(t, { width: 375, height: 812 });
  const editor = page.getByLabel("C++17 source");
  const submit = page.getByRole("button", { name: "Submit for judging" });
  const keys = [];
  await page.route("**/v2/labs/*/submissions", async (route) => {
    const request = route.request();
    assert.equal(request.method(), "POST");
    keys.push(request.headers()["idempotency-key"]);
    if (keys.length === 1) return route.abort("failed");
    if (keys.length === 3) {
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "5" },
        json: { status: 429, detail: "Slow down." },
      });
    }
    return route.fulfill({ status: 202, json: { ...verdict, state: "queued" } });
  });
  await editor.fill(source);
  await submit.click();
  await expect(page.getByText(/We could not confirm your submission/)).toBeVisible();
  await page.getByRole("button", { name: "Retry submission" }).click();
  await expect(page.getByRole("table")).toContainText("AC");
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
  await submit.click();
  await expect(page.getByRole("button", { name: "Retry submission" })).toBeVisible();
  await expect(page.getByText(/Try again in 5 seconds/)).toBeVisible();
  assert.notEqual(keys[2], keys[1]);
  await editor.fill(source + "\n");
  await submit.click();
  await expect(submit).toBeEnabled();
  assert.equal(keys.length, 4);
  assert.notEqual(keys[3], keys[2]);
});

test("queued work reaches the result and open history after a transient read failure without reload", async (t) => {
  const { page } = await openLab(t, { width: 1280, height: 900 });
  let reads = 0;
  let writes = 0;
  let navigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  const queued = { ...verdict, state: "queued" };
  const final = {
    ...verdict,
    state: "judged",
    judge: { verdict: "WA", tests: [{ id: "sample", verdict: "WA", timeMs: 8 }] },
  };
  await page.route("**/v2/labs/*/submissions*", (route) => {
    if (route.request().method() === "POST") {
      writes++;
      return route.fulfill({ status: 202, json: queued });
    }
    return route.fulfill({ json: { items: [reads >= 3 ? final : queued], nextCursor: null } });
  });
  await page.route("**/v2/submissions/" + verdict.id, (route) => {
    reads++;
    if (reads === 1)
      return route.fulfill({ status: 503, json: { status: 503, detail: "Unavailable" } });
    return route.fulfill({ json: reads === 2 ? { ...queued, state: "judging" } : final });
  });
  await page.getByLabel("C++17 source").fill(source);
  await page.getByRole("button", { name: "Submit for judging" }).click();
  await expect(page.getByText("Waiting for a judge.")).toBeVisible();
  await expect(page.getByText(/Retrying automatically/)).toBeVisible();
  await page.getByRole("tab", { name: "Submissions" }).click();
  const history = page.getByRole("list", { name: "Your submissions" });
  await expect(history).toContainText("Queued");
  await expect(page.getByText("The judge is checking your submission.")).toBeVisible();
  await expect(page.getByRole("table")).toContainText("WA");
  await expect(history).toContainText("Wrong answer");
  assert.equal(writes, 1);
  assert.equal(navigations, 0);
});
