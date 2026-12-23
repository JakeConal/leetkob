/* global console, process */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sandbox = "github.com/JakeConal/leetkob/backend/internal/sandbox";
const required = [
  ["Compile/run", "TestImageProvenanceAndIsolatedHello", null],
  ["M1", "TestNetworkIsolation", "network.cpp"],
  ["M2", "TestCPULimit", "cpu.cpp"],
  ["M3", "TestWallDeadlineRemovesTheContainer", "wall.cpp"],
  ["M4", "TestMemoryLimitIncludesSwapAndReadback", "memory.cpp"],
  ["M5", "TestProcessCeilingDoesNotAffectAnotherRun", "processes.cpp"],
  ["M6", "TestOutputCollectionStaysBounded", "output.cpp"],
  ["M7", "TestNonRootIdentity", "nonroot.cpp"],
  ["M8", "TestNoHostMountOrDockerSocket", "mounts.cpp"],
  ["M9", "TestSecretsStayOutOfEnvFilesAndIncludes", "secrets.cpp"],
];

// Consume Go test events only. A line printed by a test cannot certify a pass.
export function summarizeSandbox(input) {
  const active = new Set();
  const passed = new Map();
  let started = false;
  let complete = false;
  for (const line of input.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const { Package, Action, Test, Elapsed } = JSON.parse(line);
    if (Package !== sandbox || complete) throw new Error("Unexpected sandbox event stream");
    if (Action === "fail" || Action === "skip") {
      throw new Error(`Sandbox ${Action}: ${Test ?? sandbox}`);
    }
    if (!started) {
      if (Action !== "start" || Test) throw new Error("Missing sandbox start");
      started = true;
    } else if (Action === "run" && Test) {
      if (active.has(Test) || passed.has(Test)) throw new Error(`Duplicate run: ${Test}`);
      active.add(Test);
    } else if (Action === "pass") {
      if (!Test) {
        complete = true;
      } else {
        if (!active.delete(Test) || !Number.isFinite(Elapsed) || Elapsed < 0)
          throw new Error(`Invalid pass: ${Test}`);
        passed.set(Test, Elapsed);
      }
    } else if (!["output", "pause", "cont"].includes(Action)) {
      throw new Error("Unexpected sandbox action");
    }
  }
  if (!complete || active.size) throw new Error("Incomplete sandbox package");
  return required.map(([control, test, fixture]) => {
    if (!passed.has(test)) throw new Error(`Missing ${control}: ${test}`);
    return { control, test, fixture, result: "pass", seconds: passed.get(test) };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const reportPath = process.env.RUNNER_TEMP && join(process.env.RUNNER_TEMP, "sandbox-f4.json");
  if (
    process.argv.length > 2 &&
    (process.argv.length !== 3 || !reportPath || process.argv[2] !== reportPath)
  ) {
    throw new Error("invalid sandbox report destination");
  }
  const rows = summarizeSandbox(readFileSync(0, "utf8"));
  const table = [
    "### F4 · Sandbox checks",
    "",
    "| Control | Go test | Fixture | Result | Seconds |",
    "| --- | --- | --- | --- | ---: |",
    ...rows.map(
      ({ control, test, fixture, result, seconds }) =>
        `| ${control} | ${test} | ${fixture ?? "hello"} | ${result} | ${seconds} |`,
    ),
    "",
  ].join("\n");
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
  if (process.argv.length === 3) {
    const report = {
      sha: process.env.GITHUB_SHA,
      runId: process.env.GITHUB_RUN_ID,
      attempt: process.env.GITHUB_RUN_ATTEMPT,
      rows,
    };
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  }
}
