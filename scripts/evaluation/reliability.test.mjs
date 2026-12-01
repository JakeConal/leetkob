import assert from "node:assert/strict";
import { test } from "node:test";

import { assertModelOutputBudget, brokerClientTimeout } from "./real-eval-policy.mjs";

test("candidate timeout outlives one total broker deadline by five seconds", () => {
  assert.equal(brokerClientTimeout(30), 35);
  assert.equal(brokerClientTimeout(90), 95);
  assert.throws(() => brokerClientTimeout(0), /must be an integer/);
});

test("MiniMax reasoning budget fails before dispatch without relaxing another model's bounds", () => {
  assert.throws(
    () => assertModelOutputBudget("minimaxai/minimax-m3.1-flash", 2047),
    /REAL_EVAL_MAX_OUTPUT_TOKENS >= 2048/,
  );
  assert.doesNotThrow(() => assertModelOutputBudget("minimaxai/minimax-m3.1-flash", 2048));
  assert.doesNotThrow(() => assertModelOutputBudget("minimaxai/minimax-m3.1-flash", 4096));
  assert.doesNotThrow(() => assertModelOutputBudget("fixture-model", 64));
  assert.throws(() => assertModelOutputBudget("fixture-model", -1), /must be an integer/);
});
