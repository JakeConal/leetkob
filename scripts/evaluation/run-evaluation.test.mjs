/* global process, URL */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runEvaluation } from "./sources.mjs";

const sourcesScript = fileURLToPath(new URL("./sources.mjs", import.meta.url));

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "leetkob-run-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const official = join(root, "official");
  const team = join(root, "team");
  for (const dataset of [official, team]) {
    mkdirSync(join(dataset, "problems", "fresh-id", "tests"), { recursive: true });
    mkdirSync(join(dataset, "solutions", "fresh-id"), { recursive: true });
    writeFileSync(join(dataset, "problems/fresh-id/statement.md"), "statement");
    writeFileSync(join(dataset, "problems/fresh-id/constraints.json"), "[]");
    writeFileSync(join(dataset, "solutions/fresh-id/s01.cpp"), "source");
    writeFileSync(join(dataset, "problems/fresh-id/tests/01.out"), "secret test");
    writeFileSync(join(dataset, "labels.jsonl"), "secret labels and tags");
    writeFileSync(join(dataset, "eval.mjs"), "trusted scorer");
  }
  return { root, official, team, run: join(root, "run") };
}

test("stages both datasets label-free and scores only after fresh predictions", (t) => {
  const { official, team, run } = fixture(t);
  const calls = [];
  let verified = 0;
  const results = runEvaluation({
    officialDir: official,
    teamDir: team,
    runDir: run,
    checkerCommand: "fake-checker",
    officialScorer: "official-scorer",
    verify: () => ++verified,
    execute: (command, args) => {
      calls.push({ command, args });
      if (command === "fake-checker") {
        assert.deepEqual(args.slice(0, 1), ["--data"]);
        assert.deepEqual(args.slice(2, 3), ["--predictions"]);
        assert.equal(args.length, 4, "no caller-provided launcher arguments reach the candidate");
        const data = args[args.indexOf("--data") + 1];
        const predictions = args[args.indexOf("--predictions") + 1];
        assert.deepEqual(readdirSync(data).sort(), ["problems", "solutions"]);
        assert.equal(readFileSync(join(data, "solutions/fresh-id/s01.cpp"), "utf8"), "source");
        writeFileSync(predictions, '{"verdict":"unsure"}\n');
      } else {
        assert.ok(readFileSync(args[args.indexOf("--predictions") + 1], "utf8"));
        writeFileSync(args[args.indexOf("--json") + 1], "{}");
      }
      return 0;
    },
  });
  assert.deepEqual(
    calls.map(({ command }) => command),
    ["fake-checker", process.execPath, "fake-checker", process.execPath],
  );
  assert.deepEqual(
    calls.filter(({ command }) => command === process.execPath).map(({ args }) => args[0]),
    ["official-scorer", "official-scorer"],
  );
  assert.equal(verified, 3, "verify before scoring and after each scorer");
  assert.equal(results.length, 2);
});

test("missing fresh predictions and every nonzero scorer exit fail closed", (t) => {
  const missing = fixture(t);
  assert.throws(
    () =>
      runEvaluation({
        officialDir: missing.official,
        teamDir: missing.team,
        runDir: missing.run,
        checkerCommand: "checker",
        verify: () => 0,
        execute: () => 0,
      }),
    /did not create fresh predictions/,
  );

  for (const status of [1, 2]) {
    const state = fixture(t);
    assert.throws(
      () =>
        runEvaluation({
          officialDir: state.official,
          teamDir: state.team,
          runDir: state.run,
          checkerCommand: "checker",
          verify: () => 0,
          execute: (command, args) => {
            if (command === "checker") {
              writeFileSync(args[args.indexOf("--predictions") + 1], "fresh\n");
              return 0;
            }
            return status;
          },
        }),
      new RegExp(`scorer exited ${status}`),
    );
    assert.ok(readFileSync(join(state.run, "official/candidate-output/predictions.jsonl"), "utf8"));
  }
});

test("refuses a reused run directory", (t) => {
  const state = fixture(t);
  mkdirSync(state.run);
  assert.throws(
    () =>
      runEvaluation({
        officialDir: state.official,
        teamDir: state.team,
        runDir: state.run,
        checkerCommand: "checker",
      }),
    /EEXIST/,
  );
});

test("credential-like checker environment is rejected before any candidate dispatch", (t) => {
  const state = fixture(t);
  let dispatched = false;
  assert.throws(
    () =>
      runEvaluation({
        officialDir: state.official,
        teamDir: state.team,
        runDir: state.run,
        checkerCommand: "checker",
        checkerEnv: { MODEL_API_KEY: "synthetic-canary-not-a-real-key" },
        execute: () => {
          dispatched = true;
          return 0;
        },
      }),
    /Credential-like checkerEnv key is forbidden: MODEL_API_KEY/,
  );
  assert.equal(dispatched, false);
  assert.equal(readdirSync(state.root).includes("run"), false);
});

test("arbitrary checker environment overrides are rejected before dispatch", (t) => {
  for (const [key, value] of [
    ["AWS_SHARED_CREDENTIALS_FILE", "synthetic/path"],
    ["HOME", "synthetic/home"],
    ["PATH", "synthetic/path"],
    ["UNRELATED_RUNTIME_SETTING", "synthetic-value"],
  ]) {
    const state = fixture(t);
    let dispatched = false;
    assert.throws(
      () =>
        runEvaluation({
          officialDir: state.official,
          teamDir: state.team,
          runDir: state.run,
          checkerCommand: "checker",
          checkerEnv: { [key]: value },
          execute: () => {
            dispatched = true;
            return 0;
          },
        }),
      new RegExp(
        `(?:Credential-like checkerEnv key is forbidden: ${key}|Unsupported checkerEnv key: ${key})`,
      ),
    );
    assert.equal(dispatched, false, `${key} must not reach candidate dispatch`);
    assert.equal(readdirSync(state.root).includes("run"), false);
  }
});

test("Docker mount and env-file arguments are rejected before candidate dispatch", (t) => {
  for (const args of [
    ["--volume", "/trusted:/candidate:ro"],
    ["--env-file", "synthetic.env"],
  ]) {
    const state = fixture(t);
    let dispatched = false;
    assert.throws(
      () =>
        runEvaluation({
          officialDir: state.official,
          teamDir: state.team,
          runDir: state.run,
          checkerCommand: "trusted-wrapper",
          checkerArgs: args,
          execute: () => {
            dispatched = true;
            return 0;
          },
        }),
      /checkerArgs are forbidden/,
    );
    assert.equal(dispatched, false);
    assert.equal(readdirSync(state.root).includes("run"), false);
  }
});

test("run CLI rejects trailing wrapper arguments", () => {
  const result = spawnSync(
    process.execPath,
    [
      sourcesScript,
      "run",
      "official",
      "team",
      "new-run",
      "trusted-wrapper",
      "unexpected-extra-argument",
    ],
    { encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /trusted-checker-wrapper/);
});

test("candidate receives model-off only and live mode is rejected", (t) => {
  const state = fixture(t);
  let candidateEnv;
  assert.throws(
    () =>
      runEvaluation({
        officialDir: state.official,
        teamDir: state.team,
        runDir: state.run,
        checkerCommand: "checker",
        checkerEnv: { MODEL_OFF: "0" },
        execute: () => {
          throw new Error("must reject live mode before dispatch");
        },
      }),
    /model-off only/,
  );

  const safeState = fixture(t);
  runEvaluation({
    officialDir: safeState.official,
    teamDir: safeState.team,
    runDir: safeState.run,
    checkerCommand: "checker",
    verify: () => 0,
    execute: (command, args, env) => {
      if (command === "checker") {
        candidateEnv = env;
        writeFileSync(args[args.indexOf("--predictions") + 1], "fresh\n");
      } else {
        writeFileSync(args[args.indexOf("--json") + 1], "{}");
      }
      return 0;
    },
  });
  assert.equal(candidateEnv.MODEL_OFF, "1");
  assert.deepEqual(
    Object.keys(candidateEnv).sort(),
    (process.platform === "win32" && process.env.SystemRoot
      ? ["MODEL_OFF", "SystemRoot"]
      : ["MODEL_OFF"]
    ).sort(),
  );
});
