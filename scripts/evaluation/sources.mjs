/* global process, console */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, URL } from "node:url";

export const officialSource = JSON.parse(
  readFileSync(new URL("../../evaluation/official-source.json", import.meta.url), "utf8"),
);

function filesAt(root, prefix = "") {
  return readdirSync(join(root, prefix))
    .sort((a, b) => a.localeCompare(b))
    .flatMap((name) => {
      if (!prefix && name === ".git") return [];
      const path = prefix ? `${prefix}/${name}` : name;
      const stat = lstatSync(join(root, path));
      if (stat.isSymbolicLink()) throw new Error(`Symlink rejected: ${path}`);
      if (stat.isDirectory()) return filesAt(root, path);
      if (!stat.isFile()) throw new Error(`Non-file rejected: ${path}`);
      return [path];
    });
}

export function verifyOfficial(root) {
  const actual = filesAt(root);
  const expected = Object.keys(officialSource.sha256).sort((a, b) => a.localeCompare(b));
  if (JSON.stringify(actual.sort((a, b) => a.localeCompare(b))) !== JSON.stringify(expected)) {
    throw new Error("Official source file inventory differs from the pinned manifest");
  }
  for (const path of expected) {
    const hash = createHash("sha256")
      .update(readFileSync(join(root, path)))
      .digest("hex");
    if (hash !== officialSource.sha256[path]) throw new Error(`SHA-256 mismatch: ${path}`);
  }
  return expected.length;
}

// Trusted preparation only. Run the predictor later with ONLY this output mounted.
// Never copy the dataset recursively: labels, scorer, tests and metadata stay trusted.
export function stagePredictionInputs(root, destination) {
  const source = resolve(root);
  const output = resolve(destination);
  const outputFromSource = relative(source, output);
  if (
    !outputFromSource ||
    (!isAbsolute(outputFromSource) &&
      outputFromSource !== ".." &&
      !outputFromSource.startsWith(`..${sep}`))
  ) {
    throw new Error("Prediction destination must be outside the source dataset");
  }
  const paths = filesAt(source).filter((path) =>
    /^(problems\/[a-z0-9-]+\/(statement\.md|constraints\.json)|solutions\/[a-z0-9-]+\/s\d+\.cpp)$/.test(
      path,
    ),
  );
  if (!paths.length) throw new Error("Dataset contains no prediction inputs");
  // Exclusive creation prevents stale labels or other files in a reused directory.
  mkdirSync(output);
  for (const path of paths) {
    const target = join(output, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(join(source, path)), { flag: "wx" });
  }
  return paths;
}

function runProcess(command, args, env) {
  const result = spawnSync(command, args, { env, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function containsPath(parent, child) {
  const path = relative(resolve(parent), resolve(child));
  return !path || (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`));
}

const credentialLikeKey =
  /(?:API[_-]?KEY|ACCESS[_-]?KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL|AUTHORIZATION|^AUTH$)/i;

/**
 * Run a fresh, label-free candidate phase followed by trusted scoring for the
 * pinned official source and a separate PA4 dataset. The caller is responsible
 * for making checkerCommand execute in the qualified candidate boundary; this
 * coordinator never mounts or passes trusted data to that process.
 */
export function runEvaluation({
  officialDir,
  teamDir,
  runDir,
  checkerCommand,
  checkerArgs = [],
  checkerEnv = { MODEL_OFF: "1" },
  officialScorer = join(officialDir, "eval.mjs"),
  verify = verifyOfficial,
  execute = runProcess,
}) {
  if (!officialDir || !teamDir || !runDir || !checkerCommand) {
    throw new Error("officialDir, teamDir, runDir and checkerCommand are required");
  }
  if (!Array.isArray(checkerArgs) || checkerArgs.length > 0) {
    throw new Error("checkerArgs are forbidden; configure reviewed launcher flags in the wrapper");
  }
  for (const [key, value] of Object.entries(checkerEnv)) {
    if (credentialLikeKey.test(key)) {
      throw new Error(`Credential-like checkerEnv key is forbidden: ${key}`);
    }
    if (key !== "MODEL_OFF") {
      throw new Error(`Unsupported checkerEnv key: ${key}; only MODEL_OFF=1 is allowed`);
    }
    if (value !== "1") {
      throw new Error("Evaluation orchestration is model-off only; MODEL_OFF must be 1");
    }
  }
  const runRoot = resolve(runDir);
  if (
    containsPath(officialDir, runRoot) ||
    containsPath(teamDir, runRoot) ||
    containsPath(officialDir, teamDir) ||
    containsPath(teamDir, officialDir)
  ) {
    throw new Error(
      "Official, team, and run directories must be separate; run output must be outside datasets",
    );
  }
  mkdirSync(runRoot);
  verify(officialDir);

  const results = [];
  // The checker gets no inherited or caller-provided configuration. On
  // Windows, SystemRoot is required by the OS process launcher itself.
  const launcherEnv =
    process.platform === "win32" && process.env.SystemRoot
      ? { SystemRoot: process.env.SystemRoot }
      : {};
  const candidateEnv = { ...launcherEnv, MODEL_OFF: "1" };
  for (const [name, dataset] of [
    ["official", officialDir],
    ["pa4-team", teamDir],
  ]) {
    const root = join(runRoot, name);
    mkdirSync(root);
    const inputs = join(root, "inputs");
    const candidateOutput = join(root, "candidate-output");
    mkdirSync(candidateOutput);
    const predictions = join(candidateOutput, "predictions.jsonl");
    const summary = join(root, "summary.json");
    stagePredictionInputs(dataset, inputs);

    const checkerStatus = execute(
      checkerCommand,
      ["--data", inputs, "--predictions", predictions],
      candidateEnv,
    );
    if (checkerStatus !== 0) {
      throw new Error(`${name} checker exited ${checkerStatus}; artifacts retained in ${root}`);
    }
    if (!lstatSync(predictions, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(
        `${name} checker did not create fresh predictions; artifacts retained in ${root}`,
      );
    }

    // Trusted scoring starts only after the candidate process has exited.
    let scorerStatus;
    let verifiedCount;
    let scorerError;
    try {
      scorerStatus = execute(
        process.execPath,
        [officialScorer, "--data", dataset, "--predictions", predictions, "--json", summary],
        launcherEnv,
      );
    } catch (error) {
      scorerError = error;
    } finally {
      verifiedCount = verify(officialDir);
    }
    if (scorerError) throw scorerError;
    if (scorerStatus !== 0) {
      throw new Error(`${name} scorer exited ${scorerStatus}; artifacts retained in ${root}`);
    }
    if (!lstatSync(summary, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(
        `${name} scorer did not create a fresh summary; artifacts retained in ${root}`,
      );
    }
    results.push({
      dataset: name,
      checkerStatus,
      scorerStatus,
      verifiedCount,
      predictions,
      summary,
    });
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [operation, source, destination, ...extra] = process.argv.slice(2);
  if (operation === "run") {
    const [teamDir, runDir, checkerCommand, ...trailingArgs] = [destination, ...extra];
    if (!teamDir || !runDir || !checkerCommand || trailingArgs.length > 0) {
      throw new Error(
        "Usage: node scripts/evaluation/sources.mjs run <official-dir> <team-dir> <new-run-dir> <trusted-checker-wrapper>",
      );
    }
    const results = runEvaluation({
      officialDir: source,
      teamDir,
      runDir,
      checkerCommand,
      checkerEnv: { MODEL_OFF: process.env.MODEL_OFF ?? "1" },
    });
    console.log(`Scored ${results.length} datasets`);
  } else {
    if (
      extra.length ||
      !source ||
      !["verify", "stage"].includes(operation) ||
      (operation === "stage" ? !destination : destination)
    ) {
      throw new Error(
        "Usage: node scripts/evaluation/sources.mjs verify <official-dir> | stage <dataset-dir> <new-input-dir>",
      );
    }
    if (operation === "verify") console.log(`Verified ${verifyOfficial(source)} pinned files`);
    else
      console.log(
        `Staged ${stagePredictionInputs(source, destination).length} prediction input files`,
      );
  }
}
