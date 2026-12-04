#!/usr/bin/env node
/* global console, process, URL */
import { readFileSync, writeFileSync } from "node:fs";

const verdicts = new Set(["pass", "violation", "unsure"]);
const identityFields = ["codeRevision", "dataRevision", "promptRevision", "modelConfigIdentity"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function validate(input) {
  assert(
    input && Array.isArray(input.runs) && input.runs.length === 3,
    "input must contain exactly three runs",
  );
  const ids = new Set();
  for (const [index, run] of input.runs.entries()) {
    const label = `runs[${index}]`;
    assert(run && typeof run.id === "string" && run.id.length > 0, `${label}.id is required`);
    assert(!ids.has(run.id), `duplicate run id: ${run.id}`);
    ids.add(run.id);
    assert(run.complete === true, `${label} is incomplete`);
    assert(
      run.identity &&
        identityFields.every(
          (field) =>
            typeof run.identity[field] === "string" && run.identity[field].trim().length > 0,
        ),
      `${label}.identity must include non-empty ${identityFields.join(", ")}`,
    );
    assert(
      identityFields.every(
        (field) =>
          !/(api[_-]?key|bearer\s|token=|secret=|password=|credential)/i.test(run.identity[field]),
      ),
      `${label}.identity must contain non-secret identifiers only`,
    );
    assert(
      Array.isArray(run.artifacts) &&
        ["predictions", "scorer", "attempts"].every((name) => run.artifacts.includes(name)),
      `${label} is missing required artifacts`,
    );
    assert(
      typeof run.metrics?.recall === "number" &&
        Number.isFinite(run.metrics.recall) &&
        run.metrics.recall >= 0 &&
        run.metrics.recall <= 1,
      `${label}.metrics.recall must be between 0 and 1`,
    );
    assert(
      typeof run.metrics?.unsure === "number" &&
        Number.isFinite(run.metrics.unsure) &&
        run.metrics.unsure >= 0 &&
        run.metrics.unsure <= 1,
      `${label}.metrics.unsure must be between 0 and 1`,
    );
    assert(Array.isArray(run.predictions), `${label}.predictions must be an array`);
    const pairs = new Set();
    for (const prediction of run.predictions) {
      assert(
        typeof prediction?.solution === "string" && prediction.solution.length > 0,
        `${label} prediction solution is required`,
      );
      assert(
        typeof prediction?.constraint === "string" && prediction.constraint.length > 0,
        `${label} prediction constraint is required`,
      );
      assert(verdicts.has(prediction.verdict), `${label} has invalid verdict`);
      const key = `${prediction.solution}::${prediction.constraint}`;
      assert(!pairs.has(key), `${label} has duplicate pair ${key}`);
      pairs.add(key);
    }
    assert(Array.isArray(run.attempts) && run.attempts.length > 0, `${label}.attempts is missing`);
    for (const attempt of run.attempts) {
      assert(
        typeof attempt?.costUsd === "number" &&
          Number.isFinite(attempt.costUsd) &&
          attempt.costUsd >= 0,
        `${label} attempt costUsd must be a non-negative number`,
      );
    }
  }
  const baseline = input.runs[0].identity;
  for (const run of input.runs.slice(1)) {
    for (const field of identityFields) {
      assert(
        run.identity[field] === baseline[field],
        `run identity mismatch for ${field}: ${input.runs[0].id} and ${run.id}`,
      );
    }
  }
}

export function compareRuns(input) {
  validate(input);
  const maps = input.runs.map(
    (run) => new Map(run.predictions.map((p) => [`${p.solution}::${p.constraint}`, p.verdict])),
  );
  const allKeys = new Set(maps.flatMap((map) => [...map.keys()]));
  const comparisons = [];
  const unstablePairs = [];
  for (let left = 0; left < input.runs.length; left += 1) {
    for (let right = left + 1; right < input.runs.length; right += 1) {
      const changedPairs = [...allKeys]
        .filter((key) => maps[left].get(key) !== maps[right].get(key))
        .map((key) => ({
          pair: key,
          leftVerdict: maps[left].get(key) ?? null,
          rightVerdict: maps[right].get(key) ?? null,
        }));
      comparisons.push({
        runs: [input.runs[left].id, input.runs[right].id],
        changedCount: changedPairs.length,
        changedPairs,
      });
    }
  }
  for (const key of [...allKeys].sort()) {
    const outcomes = input.runs.map((run, index) => ({
      run: run.id,
      verdict: maps[index].get(key) ?? null,
    }));
    if (new Set(outcomes.map(({ verdict }) => verdict)).size > 1)
      unstablePairs.push({ pair: key, outcomes });
  }
  const recall = input.runs.map(({ id, metrics }) => ({ run: id, value: metrics.recall }));
  const unsure = input.runs.map(({ id, metrics }) => ({ run: id, value: metrics.unsure }));
  const sumCost = (run) =>
    Number(run.attempts.reduce((sum, attempt) => sum + attempt.costUsd, 0).toFixed(10));
  return {
    runs: input.runs.map((run) => ({
      id: run.id,
      attemptCount: run.attempts.length,
      measuredCostUsd: sumCost(run),
    })),
    pairwiseComparisons: comparisons,
    unstablePairs,
    metrics: {
      recall: {
        minimum: Math.min(...recall.map(({ value }) => value)),
        minimumRun: recall.find(
          ({ value }) => value === Math.min(...recall.map((item) => item.value)),
        ).run,
        maximum: Math.max(...recall.map(({ value }) => value)),
        maximumRun: recall.find(
          ({ value }) => value === Math.max(...recall.map((item) => item.value)),
        ).run,
      },
      unsure: {
        minimum: Math.min(...unsure.map(({ value }) => value)),
        minimumRun: unsure.find(
          ({ value }) => value === Math.min(...unsure.map((item) => item.value)),
        ).run,
        maximum: Math.max(...unsure.map(({ value }) => value)),
        maximumRun: unsure.find(
          ({ value }) => value === Math.max(...unsure.map((item) => item.value)),
        ).run,
      },
    },
    measuredCostUsdTotal: input.runs.reduce((sum, run) => sum + sumCost(run), 0),
  };
}

if (
  process.argv[1] &&
  import.meta.url === new URL(process.argv[1], `file://${process.cwd()}/`).href
) {
  try {
    const inputPath = process.argv[2];
    const outputPath = process.argv[3];
    assert(
      inputPath && outputPath,
      "usage: node scripts/evaluation/compare-runs.mjs <input.json> <report.json>",
    );
    const report = compareRuns(JSON.parse(readFileSync(inputPath, "utf8")));
    writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    console.error(`comparison failed: ${error.message}`);
    process.exitCode = 1;
  }
}
