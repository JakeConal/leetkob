import assert from "node:assert/strict";
import test from "node:test";

import { ApiConnectionError, ApiProblem, ContractError } from "../lib/live/api.js";
import {
  createAppeal,
  parseGradeDetail,
  readMyGradeDetail,
  readPublishedSource,
  resolveAppeal,
} from "../lib/live/appeals.js";
import { submissionPollInterval } from "../lib/live/submission-polling.js";

const labId = "lab-1";
const studentId = "student-1";
const createdAt = "2026-12-13T10:00:00Z";
const pending = {
  id: "appeal-1",
  deductionId: "deduction-1",
  labId,
  studentId,
  status: "pending",
  createdAt,
  explanation: "The identified line is part of a different expression.",
  revision: 1,
  resolution: null,
};
const accepted = {
  ...pending,
  status: "accepted",
  revision: 2,
  resolution: {
    outcome: "accepted",
    reason: "Confirmed against the counted submission.",
    resolvedAt: createdAt,
    resolvedBy: "ta-1",
    gradeVersion: 2,
  },
};
const deduction = {
  id: pending.deductionId,
  constraintId: "C1",
  amount: "3.00",
  reason: "The restriction applies here.",
  status: "removed",
  evidenceLines: [4],
  appeal: accepted,
};
const published = {
  labId,
  studentId,
  grade: "10.00",
  formulaGrade: "10.00",
  gradeVersion: 2,
  publishedAt: createdAt,
  appealDeadline: "2026-12-20T10:00:00Z",
  manualAdjustment: null,
  countedSubmissionId: "submission-1",
  deductions: [deduction],
};

test("published appeal details expose original line numbers and decision history", () => {
  assert.deepEqual(parseGradeDetail(published), published);
  assert.throws(
    () =>
      parseGradeDetail({
        ...published,
        deductions: [{ ...deduction, evidence: [{ line: 4, text: "Unprojected source" }] }],
      }),
    ContractError,
  );
  assert.throws(
    () =>
      parseGradeDetail({
        ...published,
        deductions: [{ ...deduction, appeal: { ...accepted, studentId: "another-student" } }],
      }),
    ContractError,
  );
});

test("the result client rejects a published grade returned for a different student", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(published));
  await assert.rejects(
    readMyGradeDetail(labId, "another-student", new AbortController().signal),
    ContractError,
  );
});

test("the evidence client reads original line numbers from plain text", async (t) => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    assert.equal(path, "/v2/submissions/submission-1/source");
    assert.equal(init.signal, signal);
    assert.equal(init.cache, "no-store");
    assert.match(new Headers(init.headers).get("accept") ?? "", /^text\/plain/);
    return new Response("int main() {\r\n  return 0;\r\n}\r\n");
  });
  assert.deepEqual(await readPublishedSource("submission-1", signal), [
    "int main() {",
    "  return 0;",
    "}",
    "",
  ]);
});

test("appeal writes carry the required CSRF token and replay key or revision", async (t) => {
  let writes = 0;
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    writes++;
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("X-CSRF-Token"), "synthetic-csrf");
    if (writes === 1) {
      assert.equal(path, "/v2/deductions/deduction-1/appeals");
      assert.equal(headers.get("Idempotency-Key"), "synthetic-replay-key");
      assert.equal(init.body, JSON.stringify({ explanation: pending.explanation }));
      return Response.json(pending, { status: 201 });
    }
    assert.equal(path, "/v2/deductions/deduction-1/appeals/appeal-1/resolution");
    assert.equal(
      init.body,
      JSON.stringify({
        expectedRevision: 1,
        outcome: "accepted",
        reason: accepted.resolution.reason,
      }),
    );
    return Response.json(accepted);
  });

  const created = await createAppeal(
    pending.deductionId,
    pending.explanation,
    "synthetic-csrf",
    "synthetic-replay-key",
  );
  assert.deepEqual(created, pending);
  assert.deepEqual(
    await resolveAppeal(created, "accepted", accepted.resolution.reason, "synthetic-csrf"),
    accepted,
  );
});

test("resolveAppeal rejects a response whose status disagrees with the requested outcome", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(accepted));
  await assert.rejects(
    resolveAppeal(pending, "rejected", "Expected rejection.", "synthetic-csrf"),
    ContractError,
  );
});

test("judge polls recover from temporary errors and stop on final or permanent outcomes", () => {
  const queued = { id: "submission-1", labId, receivedAt: createdAt, state: "queued" } as const;
  const problem = (status: number, retryAfter?: number) =>
    new ApiProblem({
      type: "about:blank",
      title: "Fixture",
      status,
      detail: "Synthetic problem.",
      instance: "",
      ...(retryAfter === undefined ? {} : { retryAfter }),
    });
  assert.equal(submissionPollInterval(queued, null), 2000);
  assert.equal(submissionPollInterval(queued, new ApiConnectionError()), 2000);
  assert.equal(submissionPollInterval(undefined, problem(503)), 2000);
  assert.equal(submissionPollInterval(queued, problem(429, 5)), 5000);
  assert.equal(submissionPollInterval(queued, problem(404)), false);
  assert.equal(submissionPollInterval(queued, problem(401)), false);
  assert.equal(submissionPollInterval(queued, new ContractError()), false);
  assert.equal(submissionPollInterval({ ...queued, state: "judged" }, null), false);
  assert.equal(
    submissionPollInterval({ ...queued, state: "infrastructure-failed" }, problem(503)),
    false,
  );
});
