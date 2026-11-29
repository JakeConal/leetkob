import assert from "node:assert/strict";
import test from "node:test";
import { compareRuns } from "./compare-runs.mjs";

function fixture() {
  return {
    runs: [
      {
        id: "a",
        complete: true,
        identity: {
          codeRevision: "git:abc123",
          dataRevision: "sha256:data456",
          promptRevision: "sha256:prompt789",
          modelConfigIdentity: "provider:model-x/config-v2",
        },
        artifacts: ["predictions", "scorer", "attempts"],
        metrics: { recall: 0.8, unsure: 0.2 },
        predictions: [
          { solution: "p/s1", constraint: "c1", verdict: "pass" },
          { solution: "p/s2", constraint: "c1", verdict: "violation" },
        ],
        attempts: [{ costUsd: 0.1 }, { costUsd: 0.02 }],
      },
      {
        id: "b",
        complete: true,
        identity: {
          codeRevision: "git:abc123",
          dataRevision: "sha256:data456",
          promptRevision: "sha256:prompt789",
          modelConfigIdentity: "provider:model-x/config-v2",
        },
        artifacts: ["predictions", "scorer", "attempts"],
        metrics: { recall: 0.9, unsure: 0.1 },
        predictions: [
          { solution: "p/s1", constraint: "c1", verdict: "violation" },
          { solution: "p/s2", constraint: "c1", verdict: "violation" },
        ],
        attempts: [{ costUsd: 0.03 }],
      },
      {
        id: "c",
        complete: true,
        identity: {
          codeRevision: "git:abc123",
          dataRevision: "sha256:data456",
          promptRevision: "sha256:prompt789",
          modelConfigIdentity: "provider:model-x/config-v2",
        },
        artifacts: ["predictions", "scorer", "attempts"],
        metrics: { recall: 0.85, unsure: 0.15 },
        predictions: [
          { solution: "p/s1", constraint: "c1", verdict: "pass" },
          { solution: "p/s2", constraint: "c1", verdict: "pass" },
        ],
        attempts: [{ costUsd: 0.04 }, { costUsd: 0.01 }],
      },
    ],
  };
}

test("reports pairwise verdict changes and union of unstable pairs", () => {
  const report = compareRuns(fixture());
  assert.deepEqual(
    report.pairwiseComparisons.map(({ changedCount }) => changedCount),
    [1, 1, 2],
  );
  assert.deepEqual(
    report.unstablePairs.map(({ pair }) => pair),
    ["p/s1::c1", "p/s2::c1"],
  );
  assert.deepEqual(
    report.unstablePairs[0].outcomes.map(({ verdict }) => verdict),
    ["pass", "violation", "pass"],
  );
});

test("reports min/max recall and unsure plus sum of all attempt costs", () => {
  const report = compareRuns(fixture());
  assert.deepEqual(report.metrics.recall, {
    minimum: 0.8,
    minimumRun: "a",
    maximum: 0.9,
    maximumRun: "b",
  });
  assert.deepEqual(report.metrics.unsure, {
    minimum: 0.1,
    minimumRun: "b",
    maximum: 0.2,
    maximumRun: "a",
  });
  assert.equal(report.runs[0].measuredCostUsd, 0.12);
  assert.equal(report.measuredCostUsdTotal, 0.2);
});

test("rejects incomplete runs and any missing required artifact", () => {
  const incomplete = fixture();
  incomplete.runs[1].complete = false;
  assert.throws(() => compareRuns(incomplete), /incomplete/);
  const missing = fixture();
  missing.runs[2].artifacts = ["predictions", "scorer"];
  assert.throws(() => compareRuns(missing), /missing required artifacts/);
});

test("rejects a mismatch in every shared run identity dimension", () => {
  for (const field of ["codeRevision", "dataRevision", "promptRevision", "modelConfigIdentity"]) {
    const input = fixture();
    input.runs[2].identity[field] = `different-${field}`;
    assert.throws(() => compareRuns(input), new RegExp(`identity mismatch for ${field}`));
  }
});

test("rejects missing identity metadata and credential-like identity values", () => {
  const missing = fixture();
  delete missing.runs[0].identity.promptRevision;
  assert.throws(() => compareRuns(missing), /identity must include/);
  const credential = fixture();
  credential.runs[0].identity.modelConfigIdentity = "api_key=not-allowed";
  assert.throws(() => compareRuns(credential), /non-secret identifiers/);
});

test("rejects missing scorer metrics, predictions, or attempt cost records", () => {
  const missingMetric = fixture();
  delete missingMetric.runs[0].metrics.recall;
  assert.throws(() => compareRuns(missingMetric), /metrics\.recall/);
  const missingPredictions = fixture();
  delete missingPredictions.runs[0].predictions;
  assert.throws(() => compareRuns(missingPredictions), /predictions must be an array/);
  const missingCost = fixture();
  delete missingCost.runs[0].attempts[0].costUsd;
  assert.throws(() => compareRuns(missingCost), /attempt costUsd/);
});
