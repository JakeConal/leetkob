/* global console, process */
// Run from the trusted checkout. The candidate receives only staged inputs.
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { readCompleteScore, stagePredictionInputs, verifyOfficial } from "./sources.mjs";
import {
  listProblems,
  listSolutions,
  readConstraints,
  readLabels,
  teamCasesRoot,
} from "./team-cases.mjs";

const official = fileURLToPath(new URL("../../evaluation/official/", import.meta.url));

// Independently reviewed against the team solutions and their original rationales.
// The macro is attributed to the expansion, and using-sort to the call site.
const evidenceLines = new Map([
  ["sum-array/sorted:C1", 10],
  ["sort-chars/using-sort:C1", 9],
  ["median/macro:C1", 12],
  ["upper-line/alloc:C1", 9],
]);

// Convert only a temporary copy to the official directory and sNN conventions.
// Names are deterministic per problem. No prediction is available at this point.
export function prepareTeamData(destination, root = teamCasesRoot) {
  stagePredictionInputs(root, destination);
  const labels = readLabels(root);
  const remaining = new Map(labels.map((row) => [row.solution + ":" + row.constraint, row]));
  if (remaining.size !== labels.length) throw new Error("duplicate team label");
  const normalized = [];
  const unusedEvidence = new Set(evidenceLines.keys());
  for (const problem of listProblems(destination)) {
    const constraints = readConstraints(problem, destination);
    const files = listSolutions(problem, destination);
    if (!constraints.length || !files.length) throw new Error("empty team problem");
    const target = join(destination, "solutions", problem);
    mkdirSync(target, { recursive: true });
    for (const [index, file] of files.entries()) {
      const id = "s" + String(index + 1).padStart(2, "0");
      const original = problem + "/" + file.replace(/\.(cpp|cc|cxx)$/, "");
      renameSync(
        join(destination, "problems", problem, "solutions", file),
        join(target, id + ".cpp"),
      );
      for (const { id: constraint } of constraints) {
        const key = original + ":" + constraint;
        const row = remaining.get(key);
        if (!row) throw new Error("missing team label for " + key);
        remaining.delete(key);
        const line = evidenceLines.get(key);
        if (
          (row.verdict !== "pass" && row.verdict !== "violation") ||
          (row.verdict === "violation") !== evidenceLines.has(key)
        )
          throw new Error("inconsistent evidence for " + key);
        unusedEvidence.delete(key);
        normalized.push({
          solution: problem + "/" + id,
          constraint,
          label: row.verdict,
          evidence: line ? [line] : [],
          tags: [],
        });
      }
    }
  }
  if (remaining.size || unusedEvidence.size || !normalized.length)
    throw new Error("unmatched team labels or evidence");
  writeFileSync(
    join(destination, "labels.jsonl"),
    normalized.map((row) => JSON.stringify(row)).join("\n") + "\n",
    { flag: "wx" },
  );
  return normalized.length;
}

export { scoreDataset as scoreTeam };
export function scoreDataset(data, predictions, summary) {
  verifyOfficial(official);
  // Keep individual source lines out of the public log. Propagate all scorer failures.
  execFileSync(
    process.execPath,
    [join(official, "eval.mjs"), "--data", data, "--predictions", predictions, "--json", summary],
    { stdio: "ignore" },
  );
  return readCompleteScore(summary);
}

// The runner owns the output root. A local caller can use a fresh temporary root.
function reportDirectory(requested) {
  const root = process.env.RUNNER_TEMP || process.cwd();
  const direct = join(root, "team-eval");
  const local = join(root, "team");
  const parent = join(root, "real-eval");
  const trusted = join(parent, "team");
  if (requested === direct) return direct;
  if (requested === local) return local;
  if (requested === trusted && lstatSync(parent).isDirectory()) return trusted;
  throw new Error("invalid team report destination");
}

export function dockerExecutable() {
  const candidates =
    process.platform === "darwin"
      ? [
          "/Applications/Docker.app/Contents/Resources/bin/docker",
          "/Applications/OrbStack.app/Contents/MacOS/xbin/docker",
          "/opt/homebrew/bin/docker",
          "/usr/local/bin/docker",
        ]
      : ["/usr/bin/docker", "/usr/local/bin/docker"];
  const executable = candidates.find((path) => existsSync(path));
  if (!executable) throw new Error("Docker CLI not found in a supported installation directory");
  return executable;
}

export const isolation = Object.freeze([
  "--read-only",
  "--tmpfs",
  "/tmp:rw,noexec,nosuid,size=64m",
  "--cap-drop",
  "ALL",
  "--security-opt",
  "no-new-privileges",
  "--pids-limit",
  "64",
  "--memory",
  "512m",
  "--memory-swap",
  "512m",
  "--user",
  "65534:65534",
]);

function runTeam(image, out) {
  if (!/^[a-z0-9][a-z0-9./:_-]*$/i.test(image)) throw new Error("invalid checker image");
  verifyOfficial(official);
  mkdirSync(out, { mode: 0o700 });
  const work = mkdtempSync(join(tmpdir(), "leetkob-team-"));
  try {
    const data = join(work, "scoring");
    const inputs = join(work, "inputs");
    const outputs = join(work, "outputs");
    const count = prepareTeamData(data);
    stagePredictionInputs(data, inputs);
    mkdirSync(outputs);
    chmodSync(outputs, 0o777);
    execFileSync(
      dockerExecutable(),
      [
        "run",
        "--rm",
        "--network",
        "none",
        ...isolation,
        "--mount",
        "type=bind,src=" + inputs + ",dst=/data,readonly",
        "--mount",
        "type=bind,src=" + outputs + ",dst=/out",
        "-e",
        "MODEL_OFF=1",
        image,
        "--data",
        "/data",
        "--predictions",
        "/out/predictions.jsonl",
      ],
      { stdio: "ignore", timeout: 660000 },
    );
    const candidate = join(outputs, "predictions.jsonl");
    const stat = lstatSync(candidate);
    if (!stat.isFile() || stat.size === 0 || stat.size > 1024 * 1024)
      throw new Error("invalid team prediction file");
    const predictions = join(out, "predictions.jsonl");
    writeFileSync(predictions, readFileSync(candidate), { flag: "wx" });
    const result = scoreDataset(data, predictions, join(out, "summary.json"));
    if (result.pairs !== count) throw new Error("unexpected team pair count");
    console.log("team-eval MODEL_OFF=1", JSON.stringify(result));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4)
    throw new Error("Usage: node team-eval.mjs <checker-image> <new-output-directory>");
  runTeam(process.argv[2], reportDirectory(process.argv[3]));
}
