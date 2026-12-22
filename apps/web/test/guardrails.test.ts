import assert from "node:assert/strict";
import test from "node:test";

import { labBudgetLabel, parseLabBudget, unsureReason } from "../lib/live/guardrails.js";

test("lab budget converts USD to integer micros without rounding", () => {
  for (const [usd, micros] of [
    ["0.000001", 1],
    ["0.010001", 10001],
    ["0.20", 200000],
    ["0.25", 250000],
  ] as const) {
    assert.equal(parseLabBudget(usd), micros);
    const payload = { limits: { budgetCapMicros: micros } };
    assert.equal(labBudgetLabel(payload, "ta"), "USD " + usd);
    for (const role of ["student", "admin", undefined])
      assert.equal(labBudgetLabel(payload, role), null);
  }
  assert.equal(parseLabBudget("0,000001"), 1);
  assert.equal(parseLabBudget("0.250000"), 250000);
  for (const text of ["", "0", "0.0", "-0.01", "0.0000009", "1e-6", "0.250001", "1", "$0.25"]) {
    assert.equal(parseLabBudget(text), null, text);
  }
  for (const micros of [undefined, null, "1", 0, 0.5, 250001]) {
    assert.equal(labBudgetLabel({ limits: { budgetCapMicros: micros } }, "ta"), null);
  }
});

test("TA review explains G1 through G4 and handles unspecified causes", () => {
  assert.match(unsureReason("schema-invalid"), /format/);
  assert.match(unsureReason("evidence-mismatch"), /source/);
  assert.match(unsureReason("provider-timeout"), /time limit/);
  assert.match(unsureReason("budget-exhausted"), /budget/);
  assert.match(unsureReason("pricing-unknown"), /cost/);
  assert.match(unsureReason("preparation-failed"), /prepare/);
  assert.match(unsureReason("provider-failure"), /provider/);
  assert.match(unsureReason(), /Review/);
  assert.equal(unsureReason("unknown"), unsureReason());
});
