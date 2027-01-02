import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));
const pack = (root) =>
  execFileSync(process.execPath, [file("files.mjs")], {
    encoding: "utf8",
    env: { TMPDIR: root },
  }).trim();
const read = (path) => readFileSync(path, "utf8");
const contents = ({ input, expectedOutput, sample }) => ({ input, expectedOutput, sample });

test("fresh PA6 folders contain only public inputs matching the E2E cases", (t) => {
  const root = mkdtempSync(join(tmpdir(), "test-pa6-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = pack(root);
  const other = pack(root);
  assert.notEqual(path, other);
  assert.equal(statSync(path).mode & 0o077, 0);
  const data = JSON.parse(read(file("../e2e/data.json")));
  const fixtures = [...data.scenarios.map((s) => s.source), "own-sort.cpp", "d1-constraints.json"];
  assert.deepEqual(
    readdirSync(path).sort(),
    ["statement.txt", "constraints.json", "tests.json", ...fixtures].sort(),
  );
  for (const name of fixtures)
    assert.equal(read(join(path, name)), read(file("../e2e/fixtures/" + name)));
  assert.deepEqual(JSON.parse(read(join(path, "constraints.json"))), {
    constraints: data.constraints,
  });
  assert.deepEqual(
    JSON.parse(read(join(path, "tests.json"))).tests.map(contents),
    data.tests.map(contents),
  );
  assert.match(read(join(path, "statement.txt")), /ascending/);
});
