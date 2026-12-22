#!/usr/bin/env node
/* global process, console */

// Trusted PA#4 real-model assessment driver.
//
// The candidate image is built elsewhere without secrets. This process:
//   1. verifies and stages only prediction inputs;
//   2. starts the trusted broker in a separate container that alone can read
//      the provider credential;
//   3. runs the candidate on an internal Docker network with a signed
//      run-scoped capability and no provider key;
//   4. scores the candidate prediction artifact in this trusted process.
//
// There is intentionally no fallback to a stale prediction file, no
// continue-on-error path, and no provider credential in any candidate step.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath, URL } from "node:url";

import {
  assertNoProviderSecret,
  assertModelOutputBudget,
  brokerClientTimeout,
  brokerEnvironment,
  candidateEnvironment,
  classifyEvaluationEvent,
  geminiLimits,
  requireCompletion,
  trustedEvaluationError,
} from "./real-eval-policy.mjs";
import { readCompleteScore, stagePredictionInputs, verifyOfficial } from "./sources.mjs";

const repositoryRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function parseArgs(argv) {
  const args = {
    official: join(repositoryRoot, "evaluation/official"),
    out: "",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (!["--candidate-image", "--broker-image", "--official", "--out"].includes(name)) {
      throw new Error(`unknown argument ${name}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`missing value for ${name}`);
    index += 1;
    if (name === "--candidate-image") args.candidateImage = value;
    else if (name === "--broker-image") args.brokerImage = value;
    else if (name === "--official") args.official = resolve(value);
    else args.out = resolve(value);
  }
  if (!args.candidateImage || !args.brokerImage) {
    throw new Error(
      "usage: real-eval.mjs --candidate-image <tag> --broker-image <tag> [--official <dir>] [--out <dir>]",
    );
  }
  return args;
}

function requiredEnv(name) {
  const value = String(process.env[name] ?? "").trim();
  if (!value) throw trustedEvaluationError(`${name} is not configured`);
  return value;
}

function integerEnv(name, fallback) {
  const raw = String(process.env[name] ?? "").trim();
  if (!raw) {
    if (fallback !== undefined) return fallback;
    throw trustedEvaluationError(`${name} is not configured`);
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw trustedEvaluationError(`${name} must be a nonnegative integer`);
  }
  return parsed;
}

function csvEnv(name) {
  const values = requiredEnv(name)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!values.length) throw trustedEvaluationError(`${name} must contain at least one value`);
  return values;
}

function safeChildEnvironment() {
  const environment = { ...process.env };
  delete environment.MODEL_API_KEY;
  delete environment.MODEL_TOKEN;
  return environment;
}

function redact(text, secret) {
  if (!secret) return text;
  return String(text).split(secret).join("[redacted]");
}

// tailLines keeps a bounded diagnostic excerpt. The candidate never sees
// labels, and its own log contains only counts, ids and bounded errors.
function tailLines(text, count) {
  const lines = String(text).trim().split(/\r?\n/);
  return lines.slice(-count).join("\n");
}

// safeScorerSummary reports only aggregate counts. Per-pair rows, labelled
// lines and evidence stay out of the public job log.
function safeScorerSummary(path) {
  try {
    const summary = JSON.parse(readFileSync(path, "utf8"));
    const safe = {};
    for (const key of [
      "pairs",
      "passLabels",
      "violationLabels",
      "wrongful",
      "caught",
      "recall",
      "unsure",
      "unsureRate",
      "missing",
      "pass",
    ]) {
      if (Object.hasOwn(summary, key)) safe[key] = summary[key];
    }
    return JSON.stringify(safe);
  } catch {
    return "unavailable";
  }
}

// brokerOutcomeSummary counts only bounded provenance outcomes. It never
// prints a prompt, source line, provider body, request id or capability.
function brokerOutcomeSummary(log) {
  const counts = {};
  for (const line of String(log).split(/\r?\n/)) {
    if (!line.trim().startsWith("{")) continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    if (!record.outcome) continue;
    const status = record.providerHTTPStatus ?? record.providerStatus;
    const key = status ? `${record.outcome}:${status}` : record.outcome;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return JSON.stringify(counts);
}

function run(command, args, { allowFailure = false, secret = "", timeout = 0 } = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    env: safeChildEnvironment(),
    maxBuffer: 32 * 1024 * 1024,
    timeout,
    killSignal: "SIGKILL",
  });
  if (result.error) throw new Error(`${command} could not start`);
  const output = redact(`${result.stdout ?? ""}${result.stderr ?? ""}`, secret);
  if (!allowFailure && result.status !== 0) {
    throw new Error(`${command} failed with exit ${result.status}: ${output.trim()}`);
  }
  return { status: result.status, output };
}

function docker(args, options = {}) {
  return run("docker", args, { timeout: 120_000, ...options });
}

function sleep(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function waitForBroker(container) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const logs = docker(["logs", container], { allowFailure: true });
    if (logs.output.includes("trusted model broker listening")) return;
    sleep(250);
  }
  throw new Error("trusted broker did not become ready");
}

function envArguments(environment) {
  assertNoProviderSecret(environment);
  return Object.entries(environment).flatMap(([name, value]) => ["-e", `${name}=${value}`]);
}

function writeSecret(path, value) {
  writeFileSync(path, value, { mode: 0o600 });
  chmodSync(path, 0o444);
}

function removeOutput(path) {
  // The candidate owns the writable output directory. Remove the directory
  // entry (a symlink is removed itself) before the trusted process writes.
  rmSync(path, { recursive: true, force: true });
}

function assertRegularOutput(path, label) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    throw new Error(`${label} is missing`);
  }
  if (!stat.isFile()) throw new Error(`${label} must be a regular file, not a link or directory`);
}

function cleanup({ broker, candidate, network, secretDirectory }) {
  for (const name of [candidate, broker]) {
    if (name) docker(["rm", "-f", name], { allowFailure: true });
  }
  if (network) docker(["network", "rm", network], { allowFailure: true });
  if (secretDirectory) rmSync(secretDirectory, { recursive: true, force: true });
}

function prepareDirectories(args) {
  const base = mkdtempSync(join(tmpdir(), "leetkob-real-eval-"));
  const out = args.out || join(base, "out");
  const candidateOut = join(out, "candidate-output");
  const inputs = join(base, "inputs");
  const secrets = join(base, "secrets");
  const official = resolve(args.official);
  if (
    out === official ||
    out.startsWith(official + sep) ||
    out === inputs ||
    out.startsWith(inputs + sep)
  ) {
    throw trustedEvaluationError(
      "evaluation output must be outside the official dataset and inputs",
    );
  }
  mkdirSync(out, { recursive: true, mode: 0o700 });
  mkdirSync(candidateOut, { recursive: true, mode: 0o700 });
  chmodSync(candidateOut, 0o777); // uid 65534 writes only prediction artifacts here
  mkdirSync(secrets, { recursive: true, mode: 0o700 });
  for (const name of ["predictions.jsonl", "call-log.jsonl"]) {
    removeOutput(join(candidateOut, name));
  }
  for (const name of [
    "summary.json",
    "candidate.log",
    "broker.log",
    "scorer.log",
    "predictions.jsonl",
    "call-log.jsonl",
  ]) {
    removeOutput(join(out, name));
  }
  return { base, candidateOut, inputs, out, secrets };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  checkTrustedEvent();
  const providerKey = requiredEnv("MODEL_API_KEY");

  const providerUrl = requiredEnv("REAL_EVAL_PROVIDER_URL");
  const model = requiredEnv("REAL_EVAL_MODEL");
  const allowedHosts = csvEnv("REAL_EVAL_ALLOWED_HOSTS");
  const allowedModels = csvEnv("REAL_EVAL_ALLOWED_MODELS");
  const settings = {
    inputPrice: integerEnv("REAL_EVAL_INPUT_MICRO_USD_PER_TOKEN"),
    outputPrice: integerEnv("REAL_EVAL_OUTPUT_MICRO_USD_PER_TOKEN"),
    maxInputTokens: integerEnv("REAL_EVAL_MAX_INPUT_TOKENS", 120_000),
    maxOutputTokens: integerEnv("REAL_EVAL_MAX_OUTPUT_TOKENS", 1_500),
    runCapMicroUsd: integerEnv("REAL_EVAL_RUN_CAP_MICRO_USD", 200_000),
    maxCallsPerLab: integerEnv("REAL_EVAL_MAX_CALLS_PER_LAB", 200),
    maxCallsPerRun: integerEnv("REAL_EVAL_MAX_CALLS_PER_RUN", 200),
  };
  const gemini = model === "gemini-3.1-flash-lite";
  const {
    inputPrice,
    outputPrice,
    maxInputTokens,
    maxOutputTokens,
    maxCallsPerLab,
    maxCallsPerRun,
    runCapMicroUsd,
  } = gemini ? geminiLimits(settings) : settings;
  const timeoutSeconds = integerEnv("REAL_EVAL_TIMEOUT_SECONDS", 30);
  const labCapMicroUsd = integerEnv("REAL_EVAL_LAB_CAP_MICRO_USD", 250_000);
  const capabilityTtlSeconds = integerEnv("REAL_EVAL_CAPABILITY_TTL_SECONDS", 7_200);
  const runTimeoutSeconds = integerEnv("REAL_EVAL_RUN_TIMEOUT_SECONDS", 1_500);

  assertModelOutputBudget(model, maxOutputTokens);
  if (labCapMicroUsd > 250_000) {
    throw trustedEvaluationError("REAL_EVAL_LAB_CAP_MICRO_USD exceeds the repository USD 0.25 cap");
  }

  const broker = brokerEnvironment({
    providerUrl,
    model,
    allowedHosts,
    allowedModels,
    timeoutSeconds,
    inputMicroUsdPerToken: inputPrice,
    outputMicroUsdPerToken: outputPrice,
    maxInputTokens,
    maxOutputTokens,
    labCapMicroUsd,
    runCapMicroUsd,
    maxCallsPerLab,
    maxCallsPerRun,
    capabilityTtlSeconds,
  });

  if (gemini) broker.BROKER_MIN_REQUEST_INTERVAL_MS = "6500";

  verifyOfficial(args.official);
  const directories = prepareDirectories(args);
  const { candidateOut, inputs, out, secrets } = directories;
  const providerFile = join(secrets, "provider-token");
  const capabilityKeyFile = join(secrets, "capability-key");
  const suffix = `${process.pid}-${randomBytes(3).toString("hex")}`;
  const network = `leetkob-eval-${suffix}`;
  const brokerName = `leetkob-broker-${suffix}`;
  const candidateName = `leetkob-candidate-${suffix}`;
  const runId = `real-eval-${suffix}`;
  const labId = `official-${suffix}`;
  let candidateStarted = false;

  try {
    stagePredictionInputs(args.official, inputs);
    writeSecret(providerFile, providerKey);
    writeSecret(capabilityKeyFile, randomBytes(48).toString("base64url"));

    const secretMounts = [
      "--mount",
      `type=bind,src=${providerFile},dst=/run/secrets/provider-token,readonly`,
      "--mount",
      `type=bind,src=${capabilityKeyFile},dst=/run/secrets/capability-key,readonly`,
    ];
    const brokerEnvArgs = envArguments(broker);

    console.log("real-eval: starting trusted broker");
    docker(["network", "create", "--internal", network]);
    docker([
      "run",
      "-d",
      "--name",
      brokerName,
      "--network",
      network,
      "--network-alias",
      "broker",
      "--read-only",
      "--tmpfs",
      "/tmp:rw,noexec,nosuid,size=16m",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--pids-limit",
      "64",
      "--memory",
      "256m",
      "--memory-swap",
      "256m",
      "--user",
      "65534:65534",
      ...secretMounts,
      ...brokerEnvArgs,
      args.brokerImage,
    ]);
    // The candidate remains on the internal network. The broker alone also
    // joins the default bridge so it can reach the allowlisted provider.
    docker(["network", "connect", "bridge", brokerName]);
    waitForBroker(brokerName);
    console.log("real-eval: trusted broker ready");

    const issued = docker([
      "run",
      "--rm",
      "--network",
      "none",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--pids-limit",
      "32",
      "--memory",
      "128m",
      "--memory-swap",
      "128m",
      "--user",
      "65534:65534",
      ...secretMounts,
      ...brokerEnvArgs,
      args.brokerImage,
      "--issue-run",
      runId,
      "--lab",
      labId,
    ]);
    const capability = issued.output.trim().split(/\r?\n/).at(-1) ?? "";
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(capability)) {
      throw new Error("trusted broker did not issue a valid run capability");
    }

    const candidate = candidateEnvironment({
      brokerUrl: "http://broker:8090/v1/semantic",
      capability,
      model,
      // Retries and backoff share one broker deadline. Allow only local
      // transport headroom beyond it, not another provider-attempt window.
      timeoutSeconds: brokerClientTimeout(timeoutSeconds),
      inputMicroUsdPerToken: inputPrice,
      outputMicroUsdPerToken: outputPrice,
      maxInputTokens,
      maxOutputTokens,
      runTimeoutSeconds,
      callLog: "/out/call-log.jsonl",
    });

    console.log("real-eval: running candidate prediction");
    candidateStarted = true;
    const candidateRun = docker(
      [
        "run",
        "--rm",
        "--name",
        candidateName,
        "--network",
        network,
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
        "--mount",
        `type=bind,src=${inputs},dst=/data,readonly`,
        "--mount",
        `type=bind,src=${candidateOut},dst=/out`,
        ...envArguments(candidate),
        args.candidateImage,
        "--data",
        "/data",
        "--predictions",
        "/out/predictions.jsonl",
      ],
      { allowFailure: true, secret: providerKey, timeout: (runTimeoutSeconds + 120) * 1000 },
    );
    console.log("real-eval: candidate prediction finished; scoring");
    removeOutput(join(out, "candidate.log"));
    writeFileSync(join(out, "candidate.log"), candidateRun.output);
    const candidateSummary = candidateRun.output
      .split(/\r?\n/)
      .filter((line) => line.includes("checker run complete"))
      .at(-1);
    console.log(`real-eval: candidate summary: ${candidateSummary ?? "not reported"}`);
    removeOutput(join(out, "broker.log"));
    const brokerLog = docker(["logs", brokerName], { allowFailure: true }).output;
    writeFileSync(join(out, "broker.log"), brokerLog);
    console.log(`real-eval: broker outcomes: ${brokerOutcomeSummary(brokerLog)}`);
    if (candidateRun.status !== 0) {
      throw new Error(
        `candidate prediction run failed with exit ${candidateRun.status}: ${tailLines(candidateRun.output, 20)}`,
      );
    }
    requireCompletion(brokerLog, { runId, labId, model });
    const predictions = join(candidateOut, "predictions.jsonl");
    assertRegularOutput(predictions, "candidate prediction artifact");
    if (readFileSync(predictions).length === 0) {
      throw new Error("candidate produced an empty prediction artifact");
    }
    // Copy validated candidate artifacts into the trusted output directory.
    // The uploaded paths are then trusted-created regular files, never a
    // candidate-controlled symlink or special file.
    const trustedPredictions = join(out, "predictions.jsonl");
    removeOutput(trustedPredictions);
    writeFileSync(trustedPredictions, readFileSync(predictions));
    const callLog = join(candidateOut, "call-log.jsonl");
    assertRegularOutput(callLog, "candidate call log");
    const trustedCallLog = join(out, "call-log.jsonl");
    removeOutput(trustedCallLog);
    writeFileSync(trustedCallLog, readFileSync(callLog));
    removeOutput(join(out, "summary.json"));
    removeOutput(join(out, "scorer.log"));
    const scoring = run(
      "node",
      [
        join(repositoryRoot, "evaluation/official/eval.mjs"),
        "--data",
        args.official,
        "--predictions",
        predictions,
        "--json",
        join(out, "summary.json"),
      ],
      { allowFailure: true, secret: providerKey },
    );
    writeFileSync(join(out, "scorer.log"), scoring.output);
    console.log(
      `real-eval: trusted scorer metrics: ${safeScorerSummary(join(out, "summary.json"))}`,
    );
    if (scoring.status === 1) {
      throw new Error("trusted scorer rejected the candidate below a fixed threshold (exit 1)");
    }
    if (scoring.status !== 0) {
      throw new Error(`trusted scorer rejected invalid input (exit ${scoring.status})`);
    }
    assertRegularOutput(join(out, "summary.json"), "trusted scorer summary");
    readCompleteScore(join(out, "summary.json"));
    verifyOfficial(args.official);
    console.log(`Real-model assessment completed; trusted artifacts: ${out}`);
  } finally {
    cleanup({
      broker: brokerName,
      candidate: candidateStarted ? candidateName : "",
      network,
      secretDirectory: secrets,
    });
    console.log(`Real-model assessment artifacts: ${out}`);
  }
}

function checkTrustedEvent() {
  const eventName = requiredEnv("REAL_EVAL_EVENT_NAME");
  const ref = String(process.env.REAL_EVAL_REF ?? "");
  const headRepository = String(process.env.REAL_EVAL_HEAD_REPOSITORY ?? "");
  const baseRepository = requiredEnv("REAL_EVAL_BASE_REPOSITORY");
  const approved = requiredEnv("REAL_EVAL_APPROVED");
  return classifyEvaluationEvent({
    eventName,
    ref,
    headRepository,
    baseRepository,
    approved,
    sha: process.env.GITHUB_SHA,
    confirmedSha: process.env.REAL_EVAL_CONFIRMED_SHA,
    runAttempt: process.env.GITHUB_RUN_ATTEMPT,
  });
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`::error::${message}`);
  process.exitCode = 1;
}
