import assert from "node:assert/strict";
import test from "node:test";
import { ContractError, submitSource } from "../lib/live/api.js";
import { projectStudentStatus } from "../lib/live/view-rules.js";

const queued = {
  id: "submission-1",
  labId: "lab-1",
  state: "queued",
  receivedAt: "2026-12-22T15:00:00Z",
};
const judge = { verdict: "AC", tests: [{ id: "sample", timeMs: 3, verdict: "AC" }] };

test("only a judged submission can carry a judge result and it must have one", () => {
  for (const state of ["queued", "judging", "infrastructure-failed"]) {
    assert.throws(() => projectStudentStatus({ ...queued, state, judge }));
  }
  for (const value of [undefined, null]) {
    assert.throws(() => projectStudentStatus({ ...queued, state: "judged", judge: value }));
  }
  assert.deepEqual(projectStudentStatus({ ...queued, state: "judged", judge }), {
    ...queued,
    state: "judged",
    judge,
  });
});

test("a queued receipt must identify the requested lab before entering the result cache", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(queued, { status: 202 }));
  await assert.rejects(
    submitSource("another-lab", "int main(){}", "synthetic-csrf", "synthetic-key"),
    ContractError,
  );
});
