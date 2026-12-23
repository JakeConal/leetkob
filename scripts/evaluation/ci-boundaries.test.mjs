import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";

/* global process */
const workflow = readFileSync(
  new URL("../../.github/workflows/quality.yml", import.meta.url),
  "utf8",
);
const job = workflow.split("\n  test:\n")[1].split("\n  sandbox-attacks:\n")[0];

test("Test generates a fresh database password, binds loopback and removes the container", () => {
  assert.ok(!/POSTGRES_PASSWORD:\s*\S/.test(job));
  assert.match(job, /openssl rand -hex 32/);
  assert.match(job, /::add-mask::/);
  assert.match(job, /127\.0\.0\.1::5432/);
  assert.match(job, /trap .*docker rm .* EXIT/);
  assert.match(job, /POSTGRES_URL=.*\$\{?password.*npm test/);
});

function invoke(t, name, args) {
  const root = mkdtempSync(join(tmpdir(), "report-boundary-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = fileURLToPath(new URL(name, import.meta.url));
  const result = spawnSync(process.execPath, [script, ...args(root)], {
    cwd: root,
    env: { RUNNER_TEMP: root, PATH: root },
    input: "",
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  return { root, error: result.stderr };
}

test("sandbox rejects a caller-selected report before consuming any events", (t) => {
  const { error } = invoke(t, "sandbox-report.mjs", (root) => [join(root, "other.json")]);
  assert.match(error, /invalid sandbox report destination/);
});

test("team eval rejects an arbitrary output before creating it or invoking Docker", (t) => {
  const { root, error } = invoke(t, "team-eval.mjs", (dir) => ["example:test", join(dir, "other")]);
  assert.equal(existsSync(join(root, "other")), false);
  assert.match(error, /invalid team report destination/);
});

test("team eval refuses a symlinked report parent", (t) => {
  const { root, error } = invoke(t, "team-eval.mjs", (dir) => {
    symlinkSync(dir, join(dir, "real-eval"));
    return ["example:test", join(dir, "real-eval", "team")];
  });
  assert.equal(existsSync(join(root, "team")), false);
  assert.match(error, /invalid team report destination/);
});
