import assert from "node:assert/strict";
import { test } from "node:test";
import { URL } from "node:url";

import { cpSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareTeamData, scoreTeam } from "./team-eval.mjs";
import { stagePredictionInputs } from "./sources.mjs";
import { teamCasesRoot } from "./team-cases.mjs";

const workflow = readFileSync(
  new URL("../../.github/workflows/quality.yml", import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");

test("F10 scores team cases before paid dev scoring in the same required job", () => {
  const trusted = workflow.split("\n  real-model-assessment:\n")[1];
  assert.match(trusted, /Verify pinned official evaluation source/);
  const team = trusted.indexOf("node trusted/scripts/evaluation/team-eval.mjs");
  assert.ok(
    team > trusted.indexOf("Verify pinned official evaluation source"),
    "missing trusted team scoring",
  );
  assert.ok(team < trusted.indexOf("node trusted/scripts/evaluation/real-eval.mjs"));
  const step =
    trusted.slice(0, team).split("\n      - ").at(-1) + trusted.slice(team).split("\n      - ")[0];
  assert.match(step, /leetkob-candidate:\$\{\{ github.sha \}\}/);
  assert.doesNotMatch(step, /secrets\.|MODEL_API_KEY|if:/);
  assert.match(trusted, /real-eval\/team\/summary.json/);
  assert.match(trusted, /real-eval\/team\/predictions.jsonl/);
  const driver = readFileSync(new URL("./real-eval.mjs", import.meta.url), "utf8");
  assert.match(driver, /readCompleteScore\(join\(out, "summary.json"\)\)/);
});

test("required Test keeps team scoring active during the paid pause", () => {
  const ordinary = workflow.split("\n  test:\n")[1].split("\n  sandbox-attacks:")[0];
  assert.match(ordinary, /node scripts\/evaluation\/team-eval\.mjs/);
  assert.doesNotMatch(ordinary, /REAL_EVAL_ENABLED|secrets\./);
});

function workspace(t) {
  const work = mkdtempSync(join(tmpdir(), "f10-test-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  return work;
}

function jsonl(rows) {
  return rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
}

test("the temporary scoring layout preserves sources, hides labels and maps the macro expansion", (t) => {
  const work = workspace(t);
  const data = join(work, "data");
  assert.equal(prepareTeamData(data), 10);
  const paths = stagePredictionInputs(data, join(work, "inputs"));
  assert.equal(paths.length, 20);
  assert.ok(
    paths.every((p) =>
      /^(problems\/[a-z-]+\/(statement.md|constraints.json)|solutions\/[a-z-]+\/s0[12]\.cpp)$/.test(
        p,
      ),
    ),
  );
  const labels = readFileSync(join(data, "labels.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(labels.length, 10);
  assert.deepEqual(
    labels.find((row) => row.solution === "median/s01"),
    { solution: "median/s01", constraint: "C1", label: "violation", evidence: [12], tags: [] },
  );
  assert.deepEqual(
    readFileSync(join(work, "inputs/solutions/median/s01.cpp")),
    readFileSync(join(teamCasesRoot, "problems/median/solutions/macro.cpp")),
  );
});

test("the adapter rejects duplicate, missing, or contradictory labels before prediction", (t) => {
  const work = workspace(t);
  const copy = join(work, "copy");
  cpSync(teamCasesRoot, copy, { recursive: true });
  const path = join(copy, "labels/labels.jsonl");
  const rows = readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  writeFileSync(path, jsonl([...rows, rows[0]]));
  assert.throws(() => prepareTeamData(join(work, "duplicate"), copy), /duplicate team label/);
  writeFileSync(path, jsonl(rows.slice(1)));
  assert.throws(() => prepareTeamData(join(work, "missing"), copy), /missing team label/);
  writeFileSync(
    path,
    jsonl(rows.map((row) => (row.solution === "median/macro" ? { ...row, verdict: "pass" } : row))),
  );
  assert.throws(() => prepareTeamData(join(work, "wrong"), copy), /inconsistent evidence/);
});

test("the pinned scorer requires correct source evidence and the gate also rejects missing pairs", (t) => {
  const work = workspace(t);
  const data = join(work, "data");
  prepareTeamData(data);
  const predictions = join(work, "predictions.jsonl");
  const summary = join(work, "summary.json");
  const calls = new Map([
    ["median/s01", [12, "ORDER(values.begin(), values.end());"]],
    ["sort-chars/s02", [9, "sort(line.begin(), line.end());"]],
    ["sum-array/s02", [10, "std::sort(values.begin(), values.end());"]],
    ["upper-line/s01", [9, "char* copy = static_cast<char*>(malloc(std::strlen(line) + 1));"]],
  ]);
  const rows = [];
  for (const problem of ["count-evens", "median", "sort-chars", "sum-array", "upper-line"]) {
    for (const id of ["s01", "s02"]) {
      const solution = problem + "/" + id;
      const call = calls.get(solution);
      rows.push({
        solution,
        constraint: "C1",
        verdict: call ? "violation" : "pass",
        evidence: call ? [{ line: call[0], text: call[1] }] : [],
      });
    }
  }
  const score = () => scoreTeam(data, predictions, summary);
  writeFileSync(predictions, jsonl(rows));
  assert.equal(score().caught, 4);
  // Missing one pass still meets the scorer's 20% unsure limit.
  writeFileSync(predictions, jsonl(rows.slice(1)));
  assert.throws(score, /incomplete predictions/);
  rows.find((row) => row.solution === "median/s01").evidence[0].line = 5;
  writeFileSync(predictions, jsonl(rows));
  assert.throws(score, { status: 1 });
  writeFileSync(predictions, "{bad-json");
  assert.throws(score, { status: 2 });
});

test("F10 enforces conservative Gemini limits even with legacy zero rates", async () => {
  const { geminiLimits } = await import("./real-eval-policy.mjs");
  const settings = {
    inputPrice: 0,
    outputPrice: 0,
    maxInputTokens: 120000,
    maxOutputTokens: 2048,
    maxCallsPerLab: 200,
    maxCallsPerRun: 200,
    runCapMicroUsd: 250000,
  };
  assert.deepEqual(geminiLimits(settings), {
    inputPrice: 1,
    outputPrice: 2,
    maxInputTokens: 8192,
    maxOutputTokens: 2048,
    maxCallsPerLab: 100,
    maxCallsPerRun: 100,
    runCapMicroUsd: 250000,
  });
  const tighter = {
    inputPrice: 3,
    outputPrice: 4,
    maxInputTokens: 4096,
    maxOutputTokens: 1024,
    maxCallsPerLab: 25,
    maxCallsPerRun: 33,
    runCapMicroUsd: 100000,
  };
  assert.deepEqual(geminiLimits(tighter), tighter);
  assert.equal(geminiLimits({ ...settings, runCapMicroUsd: 250001 }).runCapMicroUsd, 250000);
});

test("F10 requires a completed broker dispatch matching this run, lab and model", async () => {
  const { requireCompletion } = await import("./real-eval-policy.mjs");
  const identity = { runId: "run", labId: "lab", model: "fixture" };
  const record = { ...identity, msg: "trusted broker provider attempt", outcome: "completed" };
  const log = (change) => JSON.stringify({ ...record, ...change });
  for (const input of [
    "",
    "malformed",
    log({ msg: "candidate" }),
    log({ outcome: "timeout" }),
    log({ runId: "other" }),
    log({ model: "other" }),
    log({ labId: "other" }),
  ]) {
    assert.throws(() => requireCompletion(input, identity), /no completed broker attempt/);
  }
  assert.doesNotThrow(() =>
    requireCompletion([log({ outcome: "timeout" }), log({})].join("\n"), identity),
  );
});
