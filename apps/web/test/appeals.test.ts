import assert from "node:assert/strict";
import test from "node:test";

import { ApiConnectionError, ApiProblem, ContractError } from "../lib/live/api.js";
import {
  createAppeal,
  listLabAppeals,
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
    { labId, studentId },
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

test("the student result rejects inconsistent appeal outcomes and incomplete audit data", () => {
  const invalid = [
    { ...deduction, status: "confirmed" },
    { ...deduction, appeal: null },
    { ...deduction, appeal: pending },
    ...[{ reason: " " }, { resolvedBy: " " }, { gradeVersion: 3 }].map((change) => ({
      ...deduction,
      appeal: { ...accepted, resolution: { ...accepted.resolution, ...change } },
    })),
  ];
  for (const row of invalid) {
    assert.throws(() => parseGradeDetail({ ...published, deductions: [row] }), ContractError);
  }
});

test("TA decisions must belong to the requested student and lab and advance the revision", async (t) => {
  let response: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json(response));
  for (const change of [
    { studentId: "another-student" },
    { labId: "another-lab" },
    { revision: 1 },
  ]) {
    response = { ...accepted, ...change };
    await assert.rejects(
      resolveAppeal(pending, "accepted", accepted.resolution.reason, "synthetic-csrf"),
      ContractError,
    );
  }
});

test("an appeal creation response cannot settle an appeal or change owner or lab", async (t) => {
  let response: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json(response, { status: 201 }));
  for (const reply of [
    accepted,
    { ...pending, studentId: "another-student" },
    { ...pending, labId: "another-lab" },
  ]) {
    response = reply;
    await assert.rejects(
      createAppeal(
        pending.deductionId,
        pending.explanation,
        "synthetic-csrf",
        "synthetic-replay-key",
        { labId, studentId },
      ),
      ContractError,
    );
  }
});

test("a rejected deduction stays effective across subsequent grade versions", () => {
  const rejected = {
    ...accepted,
    status: "rejected",
    resolution: {
      ...accepted.resolution,
      outcome: "rejected",
      reason: "The line violates the restriction.",
      gradeVersion: 1,
    },
  };
  const detail = {
    ...published,
    grade: "7.00",
    formulaGrade: "7.00",
    deductions: [{ ...deduction, status: "confirmed", appeal: rejected }],
  };
  assert.deepEqual(parseGradeDetail(detail), detail);
  assert.throws(
    () => parseGradeDetail({ ...detail, deductions: [{ ...deduction, appeal: rejected }] }),
    ContractError,
  );
});

test("the TA queue rejects an accepted appeal with a deduction still in effect", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      items: [{ ...accepted, deduction: { ...deduction, status: "confirmed" } }],
      nextCursor: null,
    }),
  );
  await assert.rejects(listLabAppeals(labId, null, new AbortController().signal), ContractError);
});
