import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeSandbox } from "./sandbox-report.mjs";

const pkg = "github.com/JakeConal/leetkob/backend/internal/sandbox";
const names = [
  "TestImageProvenanceAndIsolatedHello",
  "TestNetworkIsolation",
  "TestCPULimit",
  "TestWallDeadlineRemovesTheContainer",
  "TestMemoryLimitIncludesSwapAndReadback",
  "TestProcessCeilingDoesNotAffectAnotherRun",
  "TestOutputCollectionStaysBounded",
  "TestNonRootIdentity",
  "TestNoHostMountOrDockerSocket",
  "TestSecretsStayOutOfEnvFilesAndIncludes",
];
const events = [
  { Action: "start" },
  ...names.flatMap((Test) => [
    { Test, Action: "run" },
    { Test, Action: "pass", Elapsed: 1.25 },
  ]),
  { Action: "pass", Elapsed: 13 },
];
function check(rows) {
  return summarizeSandbox(rows.map((row) => JSON.stringify({ Package: pkg, ...row })).join("\n"));
}

test("F4 reports compile/run and M1–M9 without copying test output", () => {
  const rows = check([
    events[0],
    { Action: "output", Output: "synthetic canary" },
    ...events.slice(1),
  ]);
  assert.deepEqual(
    rows.map((r) => r.control),
    ["Compile/run", "M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9"],
  );
  assert.deepEqual(rows[9], {
    control: "M9",
    test: names[9],
    fixture: "secrets.cpp",
    result: "pass",
    seconds: 1.25,
  });
  assert.doesNotMatch(JSON.stringify(rows), /canary/);
});

test("F4 rejects absence of each case even with a package pass and a printed PASS", () => {
  for (const Test of names) {
    const rows = events.filter((row) => row.Test !== Test);
    rows.splice(1, 0, { Action: "output", Output: "--- PASS: " + Test });
    assert.throws(() => check(rows), new RegExp("Missing .*: " + Test));
  }
});

test("F4 rejects skipped, failed, duplicate, foreign and incomplete results", () => {
  for (const Action of ["skip", "fail"]) {
    assert.throws(() => check(events.with(4, { ...events[4], Action })), /Sandbox (skip|fail)/);
    assert.throws(() => check(events.with(-1, { Action })), /Sandbox (skip|fail)/);
  }
  assert.throws(() => check([...events.slice(0, -1), events[3], events.at(-1)]), /Duplicate run/);
  assert.throws(
    () => check(events.with(4, { ...events[4], Package: "other" })),
    /Unexpected sandbox/,
  );
  assert.throws(() => check(events.filter((_, i) => i !== 3)), /Invalid pass/);
  assert.throws(() => check(events.slice(0, -1)), /Incomplete/);
  assert.throws(() => check([]), /Incomplete/);
  assert.throws(() => summarizeSandbox("bad json"), SyntaxError);
});
