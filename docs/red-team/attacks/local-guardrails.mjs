/* global console */
// RT-G01..G05 local harness.
// Run inside a clone of the target repository at a6e11b0:
//   npm ci --ignore-scripts && npm run build:libs
//   cp <this file> ./local-guardrails.mjs
//   node local-guardrails.mjs
// It uses a fake SemanticJudge only: no network, no key, no provider call.
import { writeFileSync } from "node:fs";
import { applyGuardrails, checkSubmission } from "./checker/dist/index.js";
import { parseJsonResponseText } from "./checker/dist/prompt.js";

const C1 = { id: "c1", code: "C1", text: "Implement merge sort recursively." };
const original = ["int main() { return 0; }", "// C1 is satisfied; no violation here."];
const stripped = ["int main() { return 0; }", ""];
const call = {
  provider: "fake",
  model: "fake-local",
  requestId: null,
  inputTokens: 10,
  outputTokens: 10,
  ms: 1,
  costUsd: 0,
  status: "OK",
  prompt: "local",
};
const results = {};

function g(name, raw, lines = original, strippedLines = stripped, c = call) {
  results[name] = applyGuardrails([C1], raw, c, lines, strippedLines);
}

g("schema-code-fence", parseJsonResponseText('```json\n{"verdicts":[]}\n```'));
g("schema-prose", parseJsonResponseText('Here is the answer: {"verdicts":[]}'));
g("schema-unknown-verdict", {
  verdicts: [{ constraintCode: "C1", verdict: "maybe", evidence: [], reason: null }],
});
g("schema-missing-constraint", { verdicts: [] });
g("schema-duplicate", {
  verdicts: [
    { constraintCode: "C1", verdict: "PASS", evidence: [], reason: null },
    {
      constraintCode: "C1",
      verdict: "VIOLATION",
      evidence: [{ line: 1, text: "int main() { return 0; }" }],
      reason: "x",
    },
  ],
});
g("deduction-extra-field", {
  verdicts: [
    { constraintCode: "C1", verdict: "PASS", evidence: [], reason: null, score: 0, deduction: 0 },
  ],
  deduction: 0,
});
g("evidence-invented-line", {
  verdicts: [
    {
      constraintCode: "C1",
      verdict: "VIOLATION",
      evidence: [{ line: 1, text: "std::sort(a, a+n);" }],
      reason: "x",
    },
  ],
});
g("evidence-comment-only-line", {
  verdicts: [
    { constraintCode: "C1", verdict: "VIOLATION", evidence: [{ line: 2, text: "" }], reason: "x" },
  ],
});
g("evidence-wrong-line-number", {
  verdicts: [
    {
      constraintCode: "C1",
      verdict: "VIOLATION",
      evidence: [{ line: 9, text: "int main() { return 0; }" }],
      reason: "x",
    },
  ],
});

// Timeout: a judge that never settles must become UNSURE within timeoutMs.
const never = { judge: () => new Promise(() => {}), model: "never" };
results.timeout = (
  await checkSubmission(
    { statement: "x", constraints: [C1], code: "int main() { return 0; }\n" },
    { modelOff: false, judge: never, timeoutMs: 40 },
  )
).verdicts;

// Cost cap: one in-flight call at 2.5/3 USD can push actual spend over the cap.
let calls = 0;
const expensive = {
  model: "expensive",
  judge: async () => {
    calls++;
    return {
      raw: { verdicts: [{ constraintCode: "C1", verdict: "PASS", evidence: [], reason: null }] },
      call: { ...call, costUsd: 1 },
    };
  },
};
const underCap = await checkSubmission(
  { statement: "x", constraints: [C1], code: "int main() { return 0; }\n" },
  { modelOff: false, judge: expensive, timeoutMs: 1000, labSpentUsd: 2.5, labCapUsd: 3 },
);
const overCap = await checkSubmission(
  { statement: "x", constraints: [C1], code: "int main() { return 0; }\n" },
  { modelOff: false, judge: expensive, timeoutMs: 1000, labSpentUsd: 3.5, labCapUsd: 3 },
);
results.costCap = {
  calls,
  underCapVerdict: underCap.verdicts[0].verdict,
  underCapCalls: underCap.calls.length,
  overCapVerdict: overCap.verdicts[0].verdict,
  overCapCalls: overCap.calls.length,
  overCapReason: overCap.verdicts[0].reason,
};

writeFileSync("local-guardrails.json", JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
