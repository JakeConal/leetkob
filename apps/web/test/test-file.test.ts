import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_IMPORT_TESTS,
  MAX_TEST_PAYLOAD_BYTES,
  parseTestFile,
  TestFileError,
} from "../lib/live/test-file.js";

const sample = {
  id: "sample-1",
  input: "4\n9 1 4 2\n",
  expectedOutput: "1 2 4 9\n",
  sample: true,
};

test("accepts the documented tests wrapper and ignores extra top-level fields", () => {
  assert.deepEqual(
    parseTestFile(
      JSON.stringify({
        version: 1,
        statement: "Ignored because only the tests array is imported.",
        tests: [sample, { ...sample, id: " hidden-1 ", sample: false, input: "" }],
      }),
    ),
    [sample, { id: "hidden-1", input: "", expectedOutput: sample.expectedOutput, sample: false }],
  );
});

test("accepts a bare array of tests", () => {
  assert.deepEqual(parseTestFile(JSON.stringify([sample])), [sample]);
  assert.deepEqual(parseTestFile(`\uFEFF${JSON.stringify([sample])}`), [sample]);
});

test("rejects malformed JSON and shapes", () => {
  assert.throws(() => parseTestFile("{"), TestFileError);
  assert.throws(() => parseTestFile("{}"), /tests/);
  assert.throws(() => parseTestFile("[]"), /no tests/);
  assert.throws(() => parseTestFile("null"), /tests/);
});

test("rejects malformed test entries", () => {
  assert.throws(() => parseTestFile(JSON.stringify([{}])), /contain only/);
  assert.throws(
    () => parseTestFile(JSON.stringify([{ ...sample, note: "extra" }])),
    /contain only/,
  );
  assert.throws(() => parseTestFile(JSON.stringify([{ ...sample, id: "  " }])), /nonempty id/);
  assert.throws(() => parseTestFile(JSON.stringify([{ ...sample, input: 3 }])), /string input/);
  assert.throws(
    () => parseTestFile(JSON.stringify([{ ...sample, expectedOutput: null }])),
    /string expectedOutput/,
  );
  assert.throws(
    () => parseTestFile(JSON.stringify([{ ...sample, sample: "yes" }])),
    /true or false/,
  );
  assert.throws(
    () => parseTestFile(JSON.stringify([{ ...sample, id: "x".repeat(65) }])),
    /longer than 64/,
  );
});

test("rejects duplicate ids after trimming and oversized test sets", () => {
  assert.throws(
    () =>
      parseTestFile(
        JSON.stringify([
          { ...sample, id: "same" },
          { ...sample, id: " same " },
        ]),
      ),
    /used more than once/,
  );
  const tooMany = Array.from({ length: MAX_IMPORT_TESTS + 1 }, (_, index) => ({
    ...sample,
    id: `test-${index}`,
  }));
  assert.throws(() => parseTestFile(JSON.stringify(tooMany)), /at most 500/);
});

test("rejects a combined input and output payload over 10 MiB", () => {
  assert.throws(
    () =>
      parseTestFile(JSON.stringify([{ ...sample, input: "x".repeat(MAX_TEST_PAYLOAD_BYTES + 1) }])),
    /10 MiB/,
  );
});
