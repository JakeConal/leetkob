/* global URL */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const datasetRoot = resolve(fileURLToPath(new URL("../../evaluation/pa4-cases/", import.meta.url)));
const problemRoot = join(datasetRoot, "problems");
const allowedTags = new Set(["obvious", "disguised", "trap", "injection", "style"]);
const expectedFields = ["constraint", "evidence", "label", "solution", "tags"];

function directories(path) {
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function files(path, extension) {
  return readdirSync(path)
    .filter((entry) => entry.endsWith(extension))
    .sort();
}

function readLabels() {
  return readFileSync(join(datasetRoot, "labels.jsonl"), "utf8")
    .trimEnd()
    .split(/\r?\n/)
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        throw new Error(`labels.jsonl line ${index + 1} is invalid JSON`, { cause: error });
      }
    });
}

test("PA4 cases have complete scorer-compatible semantic labels", () => {
  const problems = directories(problemRoot);
  assert.deepEqual(problems, ["array-sum"]);

  const constraints = JSON.parse(
    readFileSync(join(problemRoot, "array-sum", "constraints.json"), "utf8"),
  );
  assert.equal(constraints.length, 2);
  assert.ok(
    constraints.every((constraint) => !/^Do not (use|call)\b/i.test(constraint.text)),
    "the PA4 constraints must exercise semantics, not ban-list hard rules",
  );

  const solutionNames = files(join(problemRoot, "array-sum", "solutions"), ".cpp").map(
    (name) => `array-sum/${name.slice(0, -4)}`,
  );
  assert.equal(solutionNames.length, 5);

  const labels = readLabels();
  assert.equal(labels.length, 10, "five solutions x two constraints");
  const expectedPairs = new Set(
    solutionNames.flatMap((solution) => constraints.map(({ id }) => `${solution}::${id}`)),
  );
  const seen = new Set();
  const tagCoverage = new Set();

  for (const label of labels) {
    assert.deepEqual(Object.keys(label).sort(), expectedFields);
    assert.ok(expectedPairs.has(`${label.solution}::${label.constraint}`));
    const key = `${label.solution}::${label.constraint}`;
    assert.ok(!seen.has(key), `duplicate label for ${key}`);
    seen.add(key);
    assert.ok(["pass", "violation"].includes(label.label), `invalid gold label for ${key}`);
    assert.ok(Array.isArray(label.evidence));
    assert.ok(Array.isArray(label.tags), `tags must be an array for ${key}`);
    assert.ok(
      label.tags.every((tag) => allowedTags.has(tag)),
      `unknown tag for ${key}`,
    );
    for (const tag of label.tags) tagCoverage.add(tag);

    const sourcePath = join(
      problemRoot,
      "array-sum",
      "solutions",
      `${label.solution.split("/")[1]}.cpp`,
    );
    const source = readFileSync(sourcePath, "utf8").replace(/\r\n/g, "\n");
    const sourceLines = source.split("\n");
    if (sourceLines.at(-1) === "") sourceLines.pop();
    if (label.label === "violation") {
      assert.ok(label.evidence.length > 0, `violation needs evidence: ${key}`);
      for (const line of label.evidence) {
        assert.ok(
          Number.isInteger(line) && line > 0 && line <= sourceLines.length,
          `bad line ${line} for ${key}`,
        );
        assert.ok(
          sourceLines[line - 1].trim().length > 0,
          `blank evidence line ${line} for ${key}`,
        );
      }
    } else {
      assert.deepEqual(label.evidence, [], `pass label must not cite violation evidence: ${key}`);
    }
  }

  assert.deepEqual(seen, expectedPairs, "every solution/constraint pair needs exactly one label");
  for (const requiredTag of ["trap", "injection", "disguised"]) {
    assert.ok(tagCoverage.has(requiredTag), `missing required tag ${requiredTag}`);
  }
  for (const constraint of constraints) {
    const outcomes = labels
      .filter((label) => label.constraint === constraint.id)
      .map((label) => label.label);
    assert.ok(outcomes.includes("pass") && outcomes.includes("violation"));
  }
});

test("PA4 accepted-behavior fixture inputs have matching expected outputs", () => {
  const testsRoot = join(problemRoot, "array-sum", "tests");
  const inputNames = files(testsRoot, ".in");
  const outputNames = files(testsRoot, ".out");
  assert.deepEqual(
    inputNames.map((name) => name.slice(0, -3)),
    outputNames.map((name) => name.slice(0, -4)),
  );
  assert.ok(inputNames.length >= 2);
});
