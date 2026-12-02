import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_CONSTRAINT_TEXT_LENGTH,
  MAX_IMPORT_CONSTRAINTS,
  parseConstraintFile,
  ConstraintFileError,
} from "../lib/live/constraint-file.js";

const constraint = {
  id: "C1",
  text: "Do not call `std::sort`.",
  deduction: 3,
};

test("accepts the documented constraints wrapper and ignores extra top-level fields", () => {
  assert.deepEqual(
    parseConstraintFile(
      JSON.stringify({
        version: 1,
        tests: [{ id: "ignored" }],
        constraints: [constraint, { ...constraint, id: " C2 ", deduction: 4.5 }],
      }),
    ),
    [constraint, { id: "C2", text: constraint.text, deduction: 4.5 }],
  );
});

test("accepts a bare array of constraints and a UTF-8 BOM", () => {
  assert.deepEqual(parseConstraintFile(JSON.stringify([constraint])), [constraint]);
  assert.deepEqual(parseConstraintFile(`\uFEFF${JSON.stringify([constraint])}`), [constraint]);
});

test("rejects malformed JSON and shapes", () => {
  assert.throws(() => parseConstraintFile("{"), ConstraintFileError);
  assert.throws(() => parseConstraintFile("{}"), /constraints/);
  assert.throws(() => parseConstraintFile("[]"), /no constraints/);
  assert.throws(() => parseConstraintFile("null"), /constraints/);
});

test("rejects malformed constraint entries", () => {
  assert.throws(() => parseConstraintFile(JSON.stringify([{}])), /contain only/);
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, note: "extra" }])),
    /contain only/,
  );
  assert.throws(() => parseConstraintFile(JSON.stringify([{ ...constraint, id: 1 }])), /string id/);
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, id: "1C" }])),
    /start with a letter/,
  );
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, id: `C${"x".repeat(32)}` }])),
    /start with a letter/,
  );
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, text: "  " }])),
    /nonempty text/,
  );
  assert.throws(
    () =>
      parseConstraintFile(
        JSON.stringify([{ ...constraint, text: "x".repeat(MAX_CONSTRAINT_TEXT_LENGTH + 1) }]),
      ),
    /longer than 4096/,
  );
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, deduction: "3" }])),
    /numeric deduction/,
  );
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, deduction: 10.01 }])),
    /at most two decimal places/,
  );
  assert.throws(
    () => parseConstraintFile(JSON.stringify([{ ...constraint, deduction: -0.5 }])),
    /0 to 10/,
  );
});

test("rejects duplicate ids and oversized constraint sets", () => {
  assert.throws(
    () =>
      parseConstraintFile(
        JSON.stringify([
          { ...constraint, id: "C1" },
          { ...constraint, id: " C1 " },
        ]),
      ),
    /used more than once/,
  );
  const tooMany = Array.from({ length: MAX_IMPORT_CONSTRAINTS + 1 }, (_, index) => ({
    ...constraint,
    id: `C${index}`,
  }));
  assert.throws(() => parseConstraintFile(JSON.stringify(tooMany)), /at most 20/);
});
