// Regression only. The candidate produces every prediction through its normal
// checker CLI. Only the broker responses use recorded semantic decisions.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import console from "node:console";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { stagePredictionInputs, verifyOfficial } from "./sources.mjs";
import { dockerExecutable, isolation, scoreDataset } from "./team-eval.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const official = join(root, "evaluation/official");
const archive = join(root, "docs/evidence/pa6-semantic/2026-12-23-main");
const nodeImage = "node@sha256:fa54405993eaa6bab6b6e460f5f3e945a2e2f07942ba31c0e297a7d9c2041f62";
const model = "offline-replay";
function lines(text) {
  try {
    return text
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  } catch {
    throw new Error("malformed replay JSONL");
  }
}

export function pinned(file, digest) {
  const data = readFileSync(join(archive, file));
  if (createHash("sha256").update(data).digest("hex") !== digest)
    throw new Error("replay evidence digest mismatch");
  return data.toString("utf8");
}

export function prepareReplay() {
  const hashes = JSON.parse(
    pinned(
      "prompt-hashes.json",
      "155f53cb2bd5013263649c914289e3ca1f2ff7835b9199b147e3a7927521b211",
    ),
  );
  const records = lines(
    pinned(
      "semantic-batches.jsonl",
      "1e62986798cdd281e852a30ca3e1493d80bea27f32188f115eb9f0735f136a05",
    ),
  );
  const predictions = lines(
    pinned("predictions.jsonl", "e95ea2212526379d01c8225b2f3a0ad5f10b3b3e26a24fc744e438c3eab6a9f0"),
  );
  const batches = {};
  let count = 0;
  for (const { solution, semantic } of records) {
    const key = hashes[solution];
    if (!/^[a-f0-9]{64}$/.test(key) || batches[key]) throw new Error("missing or repeated digest");
    batches[key] = Object.entries(semantic).map(([constraintId, verdict]) => {
      const row = predictions.find((r) => r.solution === solution && r.constraint === constraintId);
      if (!row || row.verdict !== verdict) throw new Error("inconsistent archived semantic result");
      count++;
      return { constraintId, verdict, evidence: row.evidence };
    });
  }
  if (records.length !== 47 || count !== 71) throw new Error("invalid replay coverage");
  // Hash the exact Go raw literal and the request bytes, as the checker does.
  const go = readFileSync(join(root, "apps/backend/internal/semantic/types.go"), "utf8");
  const system = go.split("const SystemPrompt = `")[1]?.split("`")[0];
  if (!system) throw new Error("cannot identify checker system prompt");
  return { system, batches };
}

function sameCoverage(batches, keys) {
  const remaining = new Set(Object.keys(batches));
  for (const key of keys)
    if (!remaining.delete(key)) throw new Error("unknown or duplicate replay request");
  if (remaining.size) throw new Error("missing replay request");
}

export function verifyReplay(batches, receipts, calls) {
  sameCoverage(batches, receipts);
  if (calls.some((c) => c.model !== model || c.error || c.attempts !== 1))
    throw new Error("candidate replay failed");
  sameCoverage(
    batches,
    calls.map((c) => c.promptSha256),
  );
}

function docker(args, timeout = 120000) {
  try {
    return execFileSync(dockerExecutable(), args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout,
    }).trim();
  } catch {
    throw new Error("Docker " + args[0] + " failed during offline replay");
  }
}

async function waitForFixture(name) {
  for (let i = 0; i < 40; i++) {
    if (docker(["logs", name]) === "ready") return;
    await delay(250);
  }
  throw new Error("replay fixture not ready");
}

function readOutput(file) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size === 0 || stat.size > 1024 * 1024)
    throw new Error("invalid checker output");
  return readFileSync(file, "utf8");
}

function evaluate(image, name, inputs, outputs) {
  const env = [
    "MODEL_OFF=0",
    "MODEL_BROKER_URL=http://127.0.0.1:8090/replay",
    "MODEL_BROKER_ALLOW_PLAINTEXT=1",
    "MODEL_BROKER_CAPABILITY=offline-fixture",
    "MODEL_NAME=" + model,
    "MODEL_TIMEOUT_SECONDS=10",
    "MODEL_CALL_LOG=/out/calls.jsonl",
    "MODEL_INPUT_MICRO_USD_PER_TOKEN=0",
    "MODEL_OUTPUT_MICRO_USD_PER_TOKEN=0",
  ];
  docker(
    [
      "run",
      "--rm",
      "--pull=never",
      "--network",
      "container:" + name,
      ...isolation,
      "--mount",
      "type=bind,src=" + inputs + ",dst=/data,readonly",
      "--mount",
      "type=bind,src=" + outputs + ",dst=/out",
      ...env.flatMap((value) => ["-e", value]),
      image,
      "--data",
      "/data",
      "--predictions",
      "/out/predictions.jsonl",
    ],
    660000,
  );
}

async function run(image, work, out) {
  const inputs = join(work, "inputs");
  const outputs = join(work, "outputs");
  const fixture = join(work, "fixture");
  stagePredictionInputs(official, inputs);
  mkdirSync(outputs);
  chmodSync(outputs, 0o777);
  mkdirSync(fixture);
  const replay = prepareReplay();
  writeFileSync(join(fixture, "batches.json"), JSON.stringify(replay));
  copyFileSync(new URL("./replay-broker.mjs", import.meta.url), join(fixture, "replay-broker.mjs"));
  const name = "f10-" + randomUUID();
  // Share only the fixture's loopback network namespace. The checker cannot
  // access the fixture mount or reach the host or an external provider.
  docker([
    "run",
    "-d",
    "--name",
    name,
    "--network",
    "none",
    ...isolation,
    "--mount",
    "type=bind,src=" + fixture + ",dst=/fixture,readonly",
    nodeImage,
    "node",
    "/fixture/replay-broker.mjs",
  ]);
  try {
    await waitForFixture(name);
    evaluate(image, name, inputs, outputs);
    const receipts = docker(["logs", name]).split("\n").slice(1);
    verifyReplay(replay.batches, receipts, lines(readOutput(join(outputs, "calls.jsonl"))));
  } finally {
    docker(["rm", "-f", name]);
  }
  const predictions = join(out, "predictions.jsonl");
  writeFileSync(predictions, readOutput(join(outputs, "predictions.jsonl")), { flag: "wx" });
  const result = scoreDataset(official, predictions, join(out, "summary.json"));
  if (result.pairs !== 102) throw new Error("unexpected dev pair count");
  console.log("dev-replay (47 recorded batches, no live model)", JSON.stringify(result));
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const image = process.argv[2];
  if (process.argv.length !== 3 || !/^leetkob-checker:[a-z0-9][a-z0-9._-]{0,127}$/.test(image))
    throw new Error("Usage: node dev-replay.mjs leetkob-checker:<tag>");
  verifyOfficial(official);
  const out = join(process.env.RUNNER_TEMP || process.cwd(), "dev-replay");
  mkdirSync(out, { mode: 0o700 });
  const work = mkdtempSync(join(tmpdir(), "leetkob-replay-"));
  try {
    await run(image, work, out);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
