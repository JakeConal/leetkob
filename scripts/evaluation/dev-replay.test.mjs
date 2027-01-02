import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { test } from "node:test";
import { URL } from "node:url";
import { prepareReplay, verifyReplay, pinned } from "./dev-replay.mjs";
import { takeBatch, promptHash } from "./replay-broker.mjs";

test("required Test runs both scorers on the same image even during a paid pause", () => {
  const workflow = readFileSync(
    new URL("../../.github/workflows/quality.yml", import.meta.url),
    "utf8",
  );
  const job = workflow.split("\n  test:\n")[1].split("\n  sandbox-attacks:")[0];
  const commands = ["team-eval", "dev-replay"].map((name) =>
    job.indexOf("node scripts/evaluation/" + name + '.mjs "leetkob-checker:${{ github.sha }}"'),
  );
  assert.ok(commands[0] > 0 && commands[1] > commands[0]);
  assert.doesNotMatch(job, /if:|continue-on-error|secrets\.|REAL_EVAL_ENABLED/);
  assert.match(job, /offline-eval-/);
});

test("only the pinned 71 semantic decisions are available for the 47 replay requests", () => {
  const { batches } = prepareReplay();
  assert.equal(Object.keys(batches).length, 47);
  const rows = Object.values(batches).flat();
  assert.equal(rows.length, 71);
  assert.equal(rows.filter((r) => r.verdict === "violation").length, 28);
  assert.ok(
    rows.every(
      (r) =>
        Object.keys(r)
          .sort((a, b) => a.localeCompare(b))
          .join(",") === "constraintId,evidence,verdict",
    ),
  );
  assert.throws(() => pinned("predictions.jsonl", "0".repeat(64)), /digest/);
});

test("the replay fixture matches exact request bytes once, never by solution order", () => {
  const key = promptHash("system", "payload");
  const batches = new Map([[key, [{ constraintId: "C2" }]]]);
  for (const [system, body] of [
    ["system", "changed"],
    ["changed", "payload"],
  ]) {
    assert.throws(() => takeBatch(batches, system, body), /unmatched/);
  }
  const reply = takeBatch(batches, "system", "payload");
  assert.equal(reply.digest, key);
  assert.deepEqual(reply.results, [{ constraintId: "C2" }]);
  assert.throws(() => takeBatch(batches, "system", "payload"), /unmatched/);
});

test("both broker receipts and checker calls must exactly cover every recorded prompt", () => {
  const { batches } = prepareReplay();
  const keys = Object.keys(batches);
  const calls = keys.map((promptSha256) => ({
    promptSha256,
    model: "offline-replay",
    attempts: 1,
  }));
  verifyReplay(batches, keys, calls);
  for (const changed of [
    keys.slice(1),
    [...keys, keys[0]],
    [keys[1], ...keys.slice(1)],
    ["unknown", ...keys.slice(1)],
  ]) {
    assert.throws(() => verifyReplay(batches, changed, calls));
    assert.throws(() =>
      verifyReplay(
        batches,
        keys,
        changed.map((promptSha256) => ({ ...calls[0], promptSha256 })),
      ),
    );
  }
  for (const change of [{ error: "bad response" }, { model: "other" }, { attempts: 2 }]) {
    assert.throws(() =>
      verifyReplay(batches, keys, [{ ...calls[0], ...change }, ...calls.slice(1)]),
    );
  }
});

test("a symlinked entry point must still enforce CLI validation", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "f10-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["team-eval.mjs", "dev-replay.mjs"]) {
    const cli = join(dir, name);
    symlinkSync(new URL("./" + name, import.meta.url), cli);
    const child = spawnSync(process.execPath, [cli], { encoding: "utf8" });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /Usage: node/);
  }
});
