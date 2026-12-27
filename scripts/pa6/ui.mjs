// Drive the production pages. Observe their real responses without intercepting requests.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { URL } from "node:url";
import { expect } from "playwright/test";

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const heading = (scope, name) => scope.getByRole("heading", { name, exact: true });

async function write(page, path, control, status = 200) {
  const url = new URL("/v2" + path, page.url()).href;
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url() === url),
    control.click(),
  ]);
  assert.equal(response.status(), status, "Unexpected POST response for " + path);
  const key = await response.request().headerValue("idempotency-key");
  return { data: await response.json(), key };
}

function upload(name, rows) {
  return {
    name: name + ".json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ [name]: rows })),
  };
}

export async function createLab(page, classId, { statement, constraints, tests }) {
  const path = "/classes/" + classId + "/labs";
  await page.goto("/live" + path + "/new");
  await page.getByLabel("Title").fill("PA6 sorting");
  await page.getByLabel("Statement").fill(statement);
  await page.locator("#lab-cpu").fill("2");
  await page.locator("#lab-memory").fill("128");
  await page.locator("#lab-budget").fill("0.012345");
  await page.locator("#lab-constraints-file").setInputFiles(upload("constraints", constraints));
  await expect(page.getByRole("status", { name: "Imported constraints" })).toContainText(
    constraints.length + " constraints",
  );
  await page.locator("#lab-tests-file").setInputFiles(upload("tests", tests));
  await expect(page.getByRole("status", { name: "Imported tests" })).toContainText("3 tests");

  // datetime-local has minute precision. All six contexts use UTC, with real clocks.
  const now = Date.now();
  const deadline = Math.ceil((now + 30000) / 60000) * 60000;
  const minute = (ms) => new Date(ms).toISOString().slice(0, 16);
  await page.locator("#lab-opens").fill(minute(now - 60000));
  await page.locator("#lab-deadline").fill(minute(deadline));
  const { data } = await write(page, path, button(page, "Create lab"), 201);
  assert.equal(Date.parse(data.deadline), deadline);
  await expect(page.getByText("Created PA6 sorting.")).toBeVisible();
  await page.getByRole("link", { name: "Open lab", exact: true }).click();
  await expect(page).toHaveURL(new URL("/live/labs/" + data.id, page.url()).href);
  await page.reload();
  await expect(page.getByText("USD 0.012345", { exact: true })).toBeVisible();
  return data;
}

export async function checkOtherClass(page, lab) {
  for (const path of [lab, lab + "/reviews"]) {
    await page.goto("/live" + path);
    await expect(heading(page, "Not found")).toBeVisible();
    await expect(page.getByText("PA6 sorting")).toHaveCount(0);
    await expect(button(page, "Publish lab")).toHaveCount(0);
  }
}

export async function checkAdmin(page, lab, submissionId) {
  await page.goto("/live" + lab);
  await expect(heading(page, "Review this lab")).toBeVisible();
  await expect(page.getByText("Lab model budget")).toHaveCount(0);
  await page.getByRole("link", { name: "Open review queue" }).click();
  await expect(page.getByText("Administrator view · read-only")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(4);
  await expect(button(page, "Save decision")).toHaveCount(0);
  await expect(button(page, "Publish lab")).toHaveCount(0);
  await page.goto("/live/submissions/" + submissionId);
  await expect(page.getByText("Read-only administrator view.")).toBeVisible();
  await expect(page.getByRole("table")).toContainText("AC");
  await expect(button(page, "Submit for judging")).toHaveCount(0);
}

export async function checkUnpublished(page, lab) {
  await page.goto("/live" + lab + "/result");
  await expect(heading(page, "No published grade yet")).toBeVisible();
  await expect(page.getByText("Appeal this deduction")).toHaveCount(0);
}

export async function openQueue(page) {
  await page.getByRole("link", { name: "Open review queue" }).click();
  await expect(heading(page, "Review queue")).toBeVisible();
  await expect(page.getByText("Pending reviews: 4", { exact: true })).toBeVisible();
  await expect(button(page, "Publish lab")).toBeDisabled();
  await expect(page.getByText("schema-invalid", { exact: true })).toHaveCount(2);
}

export async function review(page, reviews, finding, violation) {
  const row = page
    .getByRole("region", { name: "Submission " + finding.submissionId })
    .getByRole("article")
    .filter({ has: heading(page, "Constraint " + finding.constraintId) });
  await expect(row.getByText("Checker " + finding.checkerVerdict, { exact: true })).toBeVisible();
  const choice = violation ? "Violation" : "Pass";
  await row.getByText(choice, { exact: true }).click();
  await expect(row.getByRole("radio", { name: choice, exact: true })).toBeChecked();
  if (violation) {
    const lines = finding.source.split("\n");
    const index = lines.findIndex((line) => line.includes("std::sort"));
    assert(index >= 0);
    await row.getByRole("combobox").selectOption(index + 1 + ":" + lines[index]);
  }
  await row
    .getByLabel("Reason", { exact: true })
    .fill(violation ? "Library sort found." : "Merge sort confirmed.");
  const { data } = await write(
    page,
    reviews + "/" + finding.id + "/decision",
    button(row, "Save decision"),
  );
  assert.equal(data.id, finding.id);
  await expect(
    row.getByText(violation ? "TA violation" : "TA pass", { exact: true }),
  ).toBeVisible();
}

export async function publish(page, path) {
  await page.reload();
  await expect(page.getByText("TA pass", { exact: true })).toHaveCount(2);
  await expect(page.getByText("TA violation", { exact: true })).toHaveCount(2);
  await button(page, "Publish lab").click();
  const result = await write(page, path, button(page, "Publish final grades"));
  assert(result.key);
  await expect(page.getByText("Publication complete")).toBeVisible();
  await page.reload();
  await expect(heading(page, "Already published")).toBeVisible();
  return result;
}

const appealRow = (page, constraint) =>
  page
    .getByRole("region", { name: "Deduction appeals" })
    .getByRole("article")
    .filter({ has: page.getByText("Constraint " + constraint, { exact: true }) });

export async function checkGrade(page, grade, deductions) {
  await expect(page.locator(".live-result-grade strong")).toHaveText(grade);
  const confirmed = page.getByRole("region", { name: "Confirmed deductions" });
  await expect(confirmed.getByRole("rowheader")).toHaveCount(deductions.length);
  for (const [constraint, amount] of deductions) {
    const row = confirmed
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: constraint, exact: true }) });
    await expect(row.getByRole("cell", { name: "−" + amount, exact: true })).toBeVisible();
  }
  if (!deductions.length) await expect(confirmed).toContainText("No confirmed deductions.");
}

export async function sendAppeal(page, path, constraint, explanation) {
  const row = appealRow(page, constraint);
  await row.getByText("Appeal this deduction").click();
  await row.getByRole("textbox").fill(explanation);
  const result = await write(page, path, button(row, "Send appeal"), 201);
  assert(result.key);
  await expect(row.getByText("Appeal pending")).toBeVisible();
  return result;
}

export async function resolveAppeal(page, path, constraint, outcome, reason) {
  await button(page, "Refresh appeals").click();
  const row = appealRow(page, constraint);
  await row.getByLabel("Appeal decision").selectOption(outcome);
  await row.getByLabel("Reason for this decision").fill(reason);
  const { data } = await write(page, path, button(row, "Record final decision"));
  await expect(row.getByText("Appeal " + outcome)).toBeVisible();
  return data;
}

export async function checkResolution(page, constraint, { reason, resolvedBy, resolvedAt }) {
  await page.reload();
  const row = appealRow(page, constraint);
  await expect(row.getByText(reason, { exact: true })).toBeVisible();
  await expect(row.getByText(resolvedBy, { exact: true })).toBeVisible();
  await expect(row.locator("time").last()).toHaveAttribute("datetime", resolvedAt);
  await expect(row.getByText("Appeal this deduction")).toHaveCount(0);
}

export async function inspectOperations(page, labId, submissionId) {
  await page.goto("/live/operations");
  const main = page.getByRole("main");
  await main.getByLabel("Lab ID (optional)").fill(labId);
  await button(main, "Apply filters").click();
  await expect(main.getByText(/settled against a \$0\.012345 lab cap/)).toBeVisible();
  await expect(heading(main, "Alert history")).toBeVisible();
  await expect(main).toContainText("95% of accepted submissions");
  await main.getByLabel("Submission ID", { exact: true }).fill(submissionId);
  await button(main, "Find submission").click();
  await expect(main.getByLabel("Primary trace summary")).toContainText("AC");
  for (const name of [
    "Sandbox judge",
    "Hard rules",
    "Offline model decision",
    "Store checker verdict",
  ]) {
    await expect(main.getByText(name, { exact: true }).first()).toBeVisible();
  }
  await expect(
    main.getByRole("region", { name: "Structured logs" }).getByRole("listitem").first(),
  ).toBeVisible();
}
