/* global document, sessionStorage */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import process from "node:process";
import { after, before, test } from "node:test";
import { URL } from "node:url";

const origin = new URL(process.env.TA_PUBLISH_TEST_ORIGIN ?? "http://127.0.0.1:31061");
assert.equal(origin.protocol, "http:");
assert.equal(origin.hostname, "127.0.0.1");
assert.ok(process.env.TA_PUBLISH_PLAYWRIGHT_DIR, "Set TA_PUBLISH_PLAYWRIGHT_DIR.");
const requirePlaywright = createRequire(
  resolve(process.env.TA_PUBLISH_PLAYWRIGHT_DIR, "package.json"),
);
const { chromium } = requirePlaywright("playwright");
const { expect } = requirePlaywright("playwright/test");

const labId = "1b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";
const classId = "2b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";
const submissionId = "3b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";
const studentId = "student-1";
const taId = "ta-1";
const csrfToken = "synthetic-csrf";
const now = Date.now();
const publishedAt = new Date(now - 60_000).toISOString();
const appealDeadline = new Date(now + 518_400_000).toISOString();
const labPath = `/live/labs/${labId}`;
const labAPI = `/v2/labs/${labId}`;
const submissionAPI = `/v2/submissions/${submissionId}`;
const source = "int main() {\r\n  int n = 0;\r\n  return n;\r\n}\r\n";
const lab = {
  id: labId,
  classId,
  title: "Synthetic arithmetic",
  statement: "Return zero.",
  opensAt: new Date(now - 120_000).toISOString(),
  deadline: publishedAt,
  revision: 1,
  modelNotice: "This lab uses constraint review.",
  limits: { cpuSeconds: 2, memoryMiB: 128 },
  constraints: [{ id: "C1", text: "First constraint", deduction: 3 }],
  sampleTests: [],
};
const submission = { id: submissionId, labId, receivedAt: publishedAt, state: "queued" };

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function fixture(t) {
  const state = {
    published: false,
    statusReads: 0,
    createKeys: [],
    decisions: [],
    appealLostResponse: false,
    grade: "5.00",
    formulaGrade: "5.00",
    gradeVersion: 1,
    manualAdjustment: null,
    versions: [
      {
        gradeVersion: 1,
        grade: "5.00",
        formulaGrade: "5.00",
        cause: "publication",
        actorId: taId,
        createdAt: publishedAt,
        reason: null,
      },
    ],
    deductions: [
      {
        id: "deduction-1",
        constraintId: "C1",
        amount: "3.00",
        reason: "First deduction",
        evidenceLines: [2],
        status: "confirmed",
        appeal: null,
      },
      {
        id: "deduction-2",
        constraintId: "C2",
        amount: "2.00",
        reason: "Second deduction",
        evidenceLines: [3],
        status: "confirmed",
        appeal: null,
      },
    ],
  };
  const grade = () => ({
    labId,
    studentId,
    publishedAt,
    appealDeadline,
    countedSubmissionId: submissionId,
    grade: state.grade,
    formulaGrade: state.formulaGrade,
    gradeVersion: state.gradeVersion,
    manualAdjustment: state.manualAdjustment,
    deductions: state.deductions,
  });
  function updateGrade(cause, reason) {
    state.gradeVersion++;
    state.versions.push({
      gradeVersion: state.gradeVersion,
      grade: state.grade,
      formulaGrade: state.formulaGrade,
      cause,
      actorId: taId,
      createdAt: publishedAt,
      reason,
    });
  }

  async function open(role) {
    const context = await browser.newContext({
      baseURL: origin.origin,
      viewport: { width: 320, height: 800 },
    });
    t.after(() => context.close());
    await context.addInitScript(
      (token) => sessionStorage.setItem("leetkob.live.csrf", token),
      csrfToken,
    );
    await context.route("**/v2/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const method = request.method();
      const json = (body, status = 200) => route.fulfill({ json: body, status });
      const problem = (status, code) =>
        route.fulfill({
          status,
          contentType: "application/problem+json",
          json: { status, type: `https://leetkob.example/problems/${code}`, detail: code },
        });

      if (path === "/v2/auth/me") {
        return json({
          user: { id: role === "ta" ? taId : studentId, role, displayName: "Synthetic account" },
          classes: [{ id: classId, name: "Synthetic class" }],
        });
      }
      if (path === labAPI) return json(lab);
      if (path === `${labAPI}/submissions` && method === "POST") {
        return json(submission, 202);
      }
      if (path === submissionAPI) {
        state.statusReads++;
        if (state.statusReads === 1) return route.abort("failed");
        if (state.statusReads === 2) return problem(503, "temporary-unavailability");
        return json({ ...submission, state: "judged", judge: { verdict: "AC", tests: [] } });
      }
      if (path === `${labAPI}/reviews`) {
        return json({ items: [], nextCursor: null, reviewPending: 0, processingPending: false });
      }
      if (path === `${labAPI}/publish` && method === "POST") {
        state.published = true;
        return json({ labId, status: "published", publishedAt, publishedBy: taId });
      }
      if (path === `${labAPI}/grades/me/detail`) {
        return state.published ? json(grade()) : problem(404, "grade-not-found");
      }
      if (path === `${submissionAPI}/source`) {
        assert.equal(role, "student");
        assert.equal(state.published, true);
        return route.fulfill({ contentType: "text/plain; charset=utf-8", body: source });
      }
      if (path === `${labAPI}/appeals`) {
        assert.equal(role, "ta");
        if (!state.published) return problem(409, "grades-not-published");
        return json({
          items: state.deductions
            .filter((deduction) => deduction.appeal)
            .map((deduction) => ({ ...deduction.appeal, deduction })),
          nextCursor: null,
        });
      }
      if (path === `${labAPI}/grades`) {
        assert.equal(role, "ta");
        return json({
          items: [
            {
              studentId,
              displayName: "Synthetic student",
              grade: state.grade,
              formulaGrade: state.formulaGrade,
              gradeVersion: state.gradeVersion,
            },
          ],
          nextCursor: null,
        });
      }
      if (path === `${labAPI}/grades/${studentId}`) {
        assert.equal(role, "ta");
        return json({ ...grade(), versions: state.versions });
      }
      if (path === `${labAPI}/grades/${studentId}/adjustment`) {
        assert.equal(method, "PUT");
        assert.equal(role, "ta");
        const body = request.postDataJSON();
        assert.equal(body.expectedGradeVersion, state.gradeVersion);
        state.manualAdjustment = {
          amount: "1.00",
          reason: body.reason,
          adjustedAt: publishedAt,
          adjustedBy: taId,
        };
        state.grade = body.targetGrade;
        updateGrade("manual-adjustment", body.reason);
        return json({ ...grade(), versions: state.versions });
      }
      const match = /^\/v2\/deductions\/([^/]+)\/appeals(?:\/([^/]+)\/resolution)?$/.exec(path);
      if (!match || method !== "POST") return route.abort();
      assert.equal(request.headers()["x-csrf-token"], csrfToken);
      const deduction = state.deductions.find((item) => item.id === match[1]);
      const body = request.postDataJSON();
      if (!match[2]) {
        assert.equal(role, "student");
        const key = request.headers()["idempotency-key"];
        assert.ok(key);
        state.createKeys.push(key);
        deduction.appeal ??= {
          id: `appeal-${deduction.id}`,
          labId,
          studentId,
          deductionId: deduction.id,
          createdAt: publishedAt,
          explanation: body.explanation,
          revision: 1,
          status: "pending",
          resolution: null,
        };
        if (!state.appealLostResponse) {
          state.appealLostResponse = true;
          return route.abort("failed");
        }
        return json(deduction.appeal, 201);
      }
      assert.equal(role, "ta");
      assert.equal(body.expectedRevision, deduction.appeal.revision);
      state.decisions.push(body.outcome);
      if (body.outcome === "accepted") {
        deduction.status = "removed";
        state.formulaGrade = "7.00";
        state.grade = "7.00";
        updateGrade("appeal-accepted", body.reason);
      }
      Object.assign(deduction.appeal, {
        status: body.outcome,
        revision: 2,
        resolution: {
          outcome: body.outcome,
          reason: body.reason,
          resolvedAt: publishedAt,
          resolvedBy: taId,
          gradeVersion: state.gradeVersion,
        },
      });
      return json(deduction.appeal);
    });
    return context.newPage();
  }

  return { state, open };
}

test("accepted submission stays queued through transient failures and becomes judged", async (t) => {
  const { state, open } = await fixture(t);
  const page = await open("student");
  await page.goto(labPath);
  await page.getByLabel("C++17 source").fill(source);
  await page.getByRole("button", { name: "Submit for judging" }).click();
  const progress = page.getByRole("list", { name: "Judge progress" });
  await expect(progress.locator('[aria-current="step"]')).toHaveText("Queued");
  await expect(page.getByText("Retrying automatically.", { exact: false })).toBeVisible();
  await expect(progress.locator('[aria-current="step"]')).toHaveText("Judged", { timeout: 12_000 });
  await expect(page.getByText("Overall verdict")).toBeVisible();
  assert.equal(state.statusReads, 3);
  await expect(page).toHaveURL(new URL(labPath, origin).href);
});

test("publication, rejected and accepted appeals, and a versioned grade adjustment", async (t) => {
  const { state, open } = await fixture(t);
  const student = await open("student");
  await student.goto(`${labPath}/result`);
  await expect(student.getByRole("heading", { name: "No published grade yet" })).toBeVisible();
  await expect(student.getByText("Appeal this deduction")).toHaveCount(0);
  await expect(student.getByText("First deduction")).toHaveCount(0);

  const ta = await open("ta");
  await ta.goto(`${labPath}/reviews`);
  await ta.getByRole("button", { name: "Publish lab", exact: true }).click();
  await ta.getByRole("button", { name: "Publish final grades" }).click();
  await expect(ta.getByText("Publication complete")).toBeVisible();
  await ta.reload();
  await expect(ta.getByRole("heading", { name: "Already published" })).toBeVisible();
  await expect(ta.getByRole("button", { name: "Publish lab", exact: true })).toHaveCount(0);

  await student.getByRole("button", { name: /Refresh result|Refreshing/ }).waitFor();
  const refreshResult = student.getByRole("button", { name: "Refresh result" });
  await refreshResult.click();
  await expect(student.getByRole("heading", { name: "Final grade" })).toBeVisible();
  await expect(student.getByText("int n = 0;")).toBeVisible();
  const studentAppeals = student.getByRole("region", { name: "Deduction appeals" });
  const taAppeals = ta.getByRole("region", { name: "Deduction appeals" });

  async function send(constraint) {
    const row = studentAppeals.getByRole("article").filter({ hasText: `Constraint ${constraint}` });
    await row.getByText("Appeal this deduction").focus();
    await student.keyboard.press("Enter");
    await row.getByRole("textbox").fill(`Please review ${constraint} against the original line.`);
    await row.getByRole("button", { name: "Send appeal" }).click();
    if (constraint === "C1") await row.getByRole("button", { name: "Retry appeal" }).click();
    await expect(row.getByText("Appeal pending")).toBeVisible();
    return row;
  }

  async function decide(constraint, outcome, reason) {
    await taAppeals.getByRole("button", { name: "Refresh appeals" }).click();
    const row = taAppeals.getByRole("article").filter({ hasText: `Constraint ${constraint}` });
    await row.getByLabel("Appeal decision").selectOption(outcome);
    await row.getByLabel("Reason for this decision").fill(reason);
    await row.getByRole("button", { name: "Record final decision" }).click();
    await expect(row.getByText(`Appeal ${outcome}`)).toBeVisible();
    await expect(row.getByRole("button", { name: "Record final decision" })).toHaveCount(0);
  }

  const rejected = await send("C1");
  assert.equal(state.createKeys[0], state.createKeys[1]);
  await decide("C1", "rejected", "The original line supports the first deduction.");
  await refreshResult.click();
  await expect(rejected.getByText("The original line supports the first deduction.")).toBeVisible();
  await expect(student.locator(".live-result-grade")).toContainText("5.00");

  const accepted = await send("C2");
  await decide("C2", "accepted", "The original line does not trigger the second rule.");
  await refreshResult.click();
  await expect(accepted.getByText("Appeal accepted")).toBeVisible();
  await expect(accepted.getByText(taId, { exact: true })).toBeVisible();
  await expect(
    accepted.getByText("The original line does not trigger the second rule."),
  ).toBeVisible();
  await expect(student.locator(".live-result-grade")).toContainText("7.00");
  await expect(student.getByRole("row", { name: /C2/ })).toHaveCount(0);
  assert.deepEqual(state.decisions, ["rejected", "accepted"]);

  const adjustments = ta.getByRole("region", { name: "Published grade adjustments" });
  const selector = adjustments.getByLabel("Student", { exact: true });
  await selector.selectOption(studentId);
  await adjustments.getByLabel("New final grade (0–10)").fill("8");
  await adjustments
    .getByLabel("Reason for adjusting the grade")
    .fill("Corrected the recorded mark.");
  const save = Promise.withResolvers();
  const refresh = Promise.withResolvers();
  await ta.route(`**${labAPI}/grades/${studentId}/adjustment`, async (route) => {
    await save.promise;
    await route.fallback();
  });
  await ta.route(`**${labAPI}/grades`, async (route) => {
    await refresh.promise;
    await route.fallback();
  });
  try {
    await adjustments.getByRole("button", { name: "Save grade adjustment" }).click();
    await expect(adjustments.getByRole("button", { name: "Saving…" })).toBeVisible();
    await expect(selector).toBeDisabled();
    const refreshing = ta.waitForRequest(`**${labAPI}/grades`);
    save.resolve();
    await refreshing;
    await expect(adjustments.getByText("Grade adjustment saved.")).toBeVisible();
    await expect(selector).toBeEnabled();
    await expect(adjustments.getByLabel("New final grade (0–10)")).toBeEnabled();
    await expect(adjustments.getByRole("button", { name: "Save grade adjustment" })).toBeVisible();
  } finally {
    save.resolve();
    refresh.resolve();
  }
  await refreshResult.click();
  await expect(student.locator(".live-result-grade")).toContainText("8.00");
  await expect(student.getByText("Corrected the recorded mark.")).toBeVisible();
  for (const page of [student, ta]) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  }
});
