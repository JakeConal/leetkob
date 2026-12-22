import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { URL } from "node:url";

import {
  assertNoProviderSecret,
  brokerEnvironment,
  candidateEnvironment,
  classifyEvaluationEvent,
} from "./real-eval-policy.mjs";

const workflow = readFileSync(
  new URL("../../.github/workflows/quality.yml", import.meta.url),
  "utf8",
).replace(/\r\n/g, "\n");
const realEval = readFileSync(new URL("./real-eval.mjs", import.meta.url), "utf8");
const packageJson = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
);

function jobBlock(jobId) {
  const marker = `\n  ${jobId}:\n`;
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, `missing job ${jobId}`);
  const rest = workflow.slice(start + marker.length);
  const next = rest.search(/\n {2}[a-z0-9-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

function stepsOf(job) {
  const marker = "\n    steps:\n";
  const start = job.indexOf(marker);
  assert.notEqual(start, -1, "job has no steps block");
  const body = job.slice(start + marker.length);
  return body
    .split(/\n {6}- /)
    .map((step, index) => (index === 0 ? step.replace(/^\s*- /, "") : step));
}

function stepNamed(name) {
  const step = stepsOf(jobBlock("real-model-assessment")).find((candidate) =>
    candidate.includes(`name: ${name}`),
  );
  assert.ok(step, `missing step ${name}`);
  return step;
}

test("existing required check names are unchanged and the assessment job is distinct", () => {
  const expected = new Map([
    ["lint", "Lint"],
    ["format", "Format"],
    ["typecheck", "Typecheck"],
    ["build", "Build"],
    ["test", "Test"],
    ["sandbox-attacks", "Sandbox attacks"],
    ["security", "Security"],
  ]);
  for (const [id, name] of expected) {
    assert.match(jobBlock(id), new RegExp(`^    name: ${name}$`, "m"));
  }
  const assessment = jobBlock("real-model-assessment");
  assert.match(assessment, /^ {4}name: Real model assessment \(trusted\)$/m);
  for (const name of expected.values()) {
    assert.doesNotMatch(assessment, new RegExp(`^    name: ${name}$`, "m"));
  }
});

test("assessment runs for pull requests, main, and the pa4 tag", () => {
  assert.match(workflow, /^ {2}pull_request:\n {4}branches: \[main\]$/m);
  assert.match(workflow, /^ {4}branches: \[main\]\n {4}tags: \[pa2, pa3, pa4\]$/m);
  assert.match(
    jobBlock("real-model-assessment"),
    /github.event_name == 'pull_request'[\s\S]*refs\/heads\/main[\s\S]*refs\/tags\/pa4/,
  );
});

test("workflow never uses privileged or swallow-error shortcuts", () => {
  for (const forbidden of [
    "pull_request_target",
    "continue-on-error",
    "|| true",
    "--privileged",
    "/var/run/docker.sock",
    "docker.sock",
    "secrets: inherit",
    "--network host",
    "--network=host",
    "id-token: write",
    "actions: write",
    "contents: write",
  ]) {
    assert.equal(workflow.includes(forbidden), false, `workflow must not contain ${forbidden}`);
  }
  assert.match(workflow, /^permissions:\n {2}contents: read$/m);
  assert.match(jobBlock("real-model-assessment"), /permissions:\n {6}contents: read/);
});

test("fork PRs fail closed before checkout with an explicit promotion path", () => {
  const assessment = jobBlock("real-model-assessment");
  const jobHeader = assessment.slice(0, assessment.indexOf("\n    steps:\n"));
  assert.doesNotMatch(jobHeader, /head\.repo\.full_name|secrets\.|REAL_EVAL_APPROVED/);
  const steps = stepsOf(assessment);
  const checkoutIndexes = steps
    .map((step, index) => (step.includes("actions/checkout") ? index : -1))
    .filter((index) => index >= 0);
  assert.deepEqual(checkoutIndexes.length, 2, "candidate and trusted checkouts are separate");
  assert.ok(checkoutIndexes[0] > 0, "checkout must follow the trust gate");
  const gate = steps[0];
  assert.match(gate, /name: Require a trusted same-repository candidate/);
  assert.match(gate, /github.event.pull_request.head.repo.full_name/);
  assert.match(gate, /github.repository/);
  assert.match(gate, /trusted evaluation required/);
  assert.match(gate, /fork pull request/);
  assert.match(gate, /promote the change to a same-repository branch/);
  assert.match(gate, /exit 1/);
  assert.doesNotMatch(gate, /actions\/checkout/);

  const candidateCheckout = steps[checkoutIndexes[0]];
  const trustedCheckout = steps[checkoutIndexes[1]];
  assert.match(candidateCheckout, /path: candidate/);
  assert.doesNotMatch(candidateCheckout, /ref:.*github\.event\.pull_request\.head/);
  assert.match(trustedCheckout, /path: trusted/);
  assert.match(
    trustedCheckout,
    /ref: \$\{\{ github\.event\.pull_request\.base\.sha \|\| github\.sha \}\}/,
  );
  assert.doesNotMatch(trustedCheckout, /github\.event\.pull_request\.head/);
});

test("the provider secret appears only in the trusted broker/eval step", () => {
  assert.equal((workflow.match(/secrets\./g) ?? []).length, 1);
  assert.match(workflow, /MODEL_API_KEY: \$\{\{ secrets\.GEMINI_API_KEY \}\}/);

  const candidateBuild = stepNamed("Build candidate image without provider secrets");
  assert.doesNotMatch(candidateBuild, /secrets\.|MODEL_API_KEY|MODEL_TOKEN|--build-arg/);
  assert.match(candidateBuild, /candidate\/apps\/backend\/checker\/Dockerfile/);

  const brokerBuild = stepNamed("Build trusted broker image without provider secrets");
  assert.doesNotMatch(brokerBuild, /secrets\.|MODEL_API_KEY|MODEL_TOKEN|--build-arg/);
  assert.match(brokerBuild, /trusted\/apps\/backend\/broker\/Dockerfile/);

  const trusted = stepNamed("Run trusted broker, candidate prediction, and scoring");
  assert.match(trusted, /MODEL_API_KEY: \$\{\{ secrets\.GEMINI_API_KEY \}\}/);
  assert.match(trusted, /node trusted\/scripts\/evaluation\/real-eval\.mjs/);
  assert.match(trusted, /--official trusted\/evaluation\/official/);
  assert.match(trusted, /\$\{\{ github\.event\.pull_request\.head\.repo\.full_name \}\}/);
  assert.doesNotMatch(trusted, /actions\/checkout/);
});

test("F10 binds the Gemini secret exclusively to Flash-Lite on Google's chat endpoint", () => {
  const step = stepNamed("Run trusted broker, candidate prediction, and scoring");
  const expected = {
    REAL_EVAL_PROVIDER_URL:
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    REAL_EVAL_MODEL: "gemini-3.1-flash-lite",
    REAL_EVAL_ALLOWED_HOSTS: "generativelanguage.googleapis.com",
    REAL_EVAL_ALLOWED_MODELS: "gemini-3.1-flash-lite",
  };
  for (const [name, value] of Object.entries(expected)) {
    const lines = step
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith(name + ":"));
    assert.deepEqual(lines, [name + ": " + value]);
  }
  assert.doesNotMatch(workflow, /secrets\.MODEL_API_KEY/);
  assert.match(step, /GEMINI_API_KEY is not configured/);
  assert.match(jobBlock("real-model-assessment"), /vars\.REAL_EVAL_ENABLED != 'false'/);
  assert.throws(
    () => assertNoProviderSecret({ GEMINI_API_KEY: "synthetic" }),
    /provider secret GEMINI_API_KEY/,
  );
});

test("candidate build and prediction contexts have no provider credential", () => {
  const environment = candidateEnvironment({
    brokerUrl: "http://broker:8090/v1/semantic",
    capability: "payload.signature",
    model: "fixture-model",
    timeoutSeconds: 120,
    inputMicroUsdPerToken: 0,
    outputMicroUsdPerToken: 0,
    maxInputTokens: 120000,
    maxOutputTokens: 1500,
    runTimeoutSeconds: 3600,
    callLog: "/out/call-log.jsonl",
  });
  assert.equal(environment.MODEL_OFF, "0");
  assert.equal(environment.MODEL_BROKER_URL, "http://broker:8090/v1/semantic");
  assert.equal(environment.MODEL_BROKER_ALLOW_PLAINTEXT, "1");
  for (const forbidden of ["MODEL_API_KEY", "MODEL_TOKEN", "MODEL_URL", "OPENAI_API_KEY"]) {
    assert.equal(Object.hasOwn(environment, forbidden), false, forbidden);
  }
  assert.throws(
    () => assertNoProviderSecret({ ...environment, MODEL_API_KEY: "synthetic" }),
    /provider secret MODEL_API_KEY/,
  );
  assert.throws(
    () =>
      candidateEnvironment({
        brokerUrl: "http://example.invalid/v1/semantic",
        capability: "payload.signature",
        model: "fixture-model",
        timeoutSeconds: 120,
        inputMicroUsdPerToken: 0,
        outputMicroUsdPerToken: 0,
        maxInputTokens: 120000,
        maxOutputTokens: 1500,
        runTimeoutSeconds: 3600,
        callLog: "/out/call-log.jsonl",
      }),
    /broker Docker service/,
  );
});

test("trusted broker config keeps the provider credential in a mounted file", () => {
  const environment = brokerEnvironment({
    providerUrl: "https://provider.example/v1/chat/completions",
    model: "fixture-model",
    allowedHosts: ["provider.example"],
    allowedModels: ["fixture-model"],
    timeoutSeconds: 120,
    inputMicroUsdPerToken: 0,
    outputMicroUsdPerToken: 0,
    maxInputTokens: 120000,
    maxOutputTokens: 1500,
    labCapMicroUsd: 250000,
    runCapMicroUsd: 200000,
    maxCallsPerLab: 200,
    maxCallsPerRun: 200,
    capabilityTtlSeconds: 7200,
  });
  assert.equal(environment.BROKER_TOKEN_FILE, "/run/secrets/provider-token");
  assert.equal(environment.BROKER_PROVIDER_URL, "https://provider.example/v1/chat/completions");
  assert.equal(Object.hasOwn(environment, "MODEL_API_KEY"), false);
  assert.throws(
    () =>
      brokerEnvironment({
        providerUrl: "http://provider.example/v1/chat/completions",
        model: "fixture-model",
        allowedHosts: ["provider.example"],
        allowedModels: ["fixture-model"],
        timeoutSeconds: 120,
        inputMicroUsdPerToken: 0,
        outputMicroUsdPerToken: 0,
        maxInputTokens: 120000,
        maxOutputTokens: 1500,
        labCapMicroUsd: 250000,
        runCapMicroUsd: 200000,
        maxCallsPerLab: 200,
        maxCallsPerRun: 200,
        capabilityTtlSeconds: 7200,
      }),
    /HTTPS/,
  );
});

test("trust classification fails closed for forks, unapproved, and non-release events", () => {
  assert.throws(
    () =>
      classifyEvaluationEvent({
        eventName: "pull_request",
        headRepository: "contributor/leetkob",
        baseRepository: "owner/leetkob",
        approved: "true",
      }),
    /trusted evaluation required: fork pull request contributor\/leetkob/,
  );
  assert.throws(
    () =>
      classifyEvaluationEvent({
        eventName: "pull_request",
        headRepository: "owner/leetkob",
        baseRepository: "owner/leetkob",
        approved: "false",
      }),
    /REAL_EVAL_APPROVED/,
  );
  assert.throws(
    () =>
      classifyEvaluationEvent({ eventName: "push", ref: "refs/heads/feature", approved: "true" }),
    /only main or the pa4 tag/,
  );
  assert.deepEqual(
    classifyEvaluationEvent({
      eventName: "pull_request",
      headRepository: "owner/leetkob",
      baseRepository: "owner/leetkob",
      approved: "true",
    }),
    { trusted: true },
  );
});

test("scoring and pinned-source verification stay in the trusted driver", () => {
  const assessment = jobBlock("real-model-assessment");
  assert.doesNotMatch(assessment, /evaluation\/official\/eval\.mjs|labels\.jsonl|--data/);
  assert.doesNotMatch(assessment, /actions\/download-artifact|actions\/cache/);
  assert.equal((assessment.match(/actions\/upload-artifact/g) ?? []).length, 1);
  const upload = stepNamed("Upload trusted evaluation evidence");
  assert.match(upload, /if: always\(\)/);
  assert.match(upload, /name: real-eval-/);
  for (const path of [
    "predictions.jsonl",
    "call-log.jsonl",
    "broker.log",
    "candidate.log",
    "summary.json",
  ]) {
    assert.match(upload, new RegExp(path.replace(".", "\\.")));
  }
  assert.doesNotMatch(upload, /secrets\.|MODEL_API_KEY|MODEL_TOKEN/);
  assert.doesNotMatch(upload, /scorer\.log|labels\.jsonl|evaluation\/official/);
  assert.match(realEval, /stagePredictionInputs/);
  assert.match(realEval, /assertRegularOutput/);
  assert.match(realEval, /removeOutput/);
  assert.match(realEval, /verifyOfficial\(args\.official\)/);
  assert.match(realEval, /evaluation\/official\/eval\.mjs/);
  assert.match(realEval, /--cap-drop/);
  assert.match(realEval, /"ALL"/);
  assert.match(realEval, /--security-opt/);
  assert.match(realEval, /no-new-privileges/);
  assert.match(realEval, /--read-only/);
  assert.doesNotMatch(realEval, /--privileged/);
  assert.doesNotMatch(realEval, /\|\| true/);
});

test("the workflow contract test is part of npm test without weakening existing checks", () => {
  assert.match(packageJson.scripts.test, /scripts\/evaluation\/\*\.test\.mjs/);
  assert.match(packageJson.scripts.test, /npm run test --workspaces --if-present/);
  assert.match(packageJson.scripts.test, /scripts\/go-check\.mjs test/);
});

test("manual F10 requires the confirmed main commit and a fresh approved dispatch", () => {
  const event = {
    eventName: "workflow_dispatch",
    ref: "refs/heads/main",
    approved: "true",
    sha: "a".repeat(40),
    confirmedSha: "a".repeat(40),
    runAttempt: "1",
  };
  assert.deepEqual(classifyEvaluationEvent(event), { trusted: true });
  for (const change of [
    { ref: "refs/heads/feature" },
    { ref: "refs/tags/pa4" },
    { confirmedSha: "" },
    { confirmedSha: "b".repeat(40) },
    { confirmedSha: "abc1234", sha: "abc1234" },
    { runAttempt: "2" },
    { approved: "false" },
  ]) {
    assert.throws(
      () => classifyEvaluationEvent({ ...event, ...change }),
      /trusted evaluation required/,
    );
  }
  const job = jobBlock("real-model-assessment");
  assert.match(
    workflow,
    /workflow_dispatch:\s+inputs:\s+confirm_sha:\s+description:.*\s+required: true/,
  );
  assert.match(job, /github.event_name == 'workflow_dispatch'/);
  const gate = stepsOf(job)[0];
  assert.match(gate, /inputs.confirm_sha/);
  assert.match(gate, /GITHUB_RUN_ATTEMPT/);
  assert.match(gate, /GITHUB_SHA/);
  assert.match(gate, /refs\/heads\/main/);
  assert.match(
    stepNamed("Run trusted broker, candidate prediction, and scoring"),
    /REAL_EVAL_CONFIRMED_SHA: .*inputs.confirm_sha/,
  );
});

test("F4 verifies fresh sandbox results on PRs, main and the original pa3 tag", () => {
  const job = jobBlock("sandbox-attacks");
  const condition = job.split("\n    runs-on:")[0];
  assert.match(condition, /github.event_name == 'pull_request'/);
  assert.match(condition, /github.ref == 'refs\/heads\/main'/);
  assert.match(condition, /refs\/tags\/pa3/);
  assert.doesNotMatch(job, /secrets\.|REAL_EVAL_|--privileged/);
  assert.match(job, /persist-credentials: false/);
  const steps = stepsOf(job);
  const run = steps.findIndex((step) =>
    step.includes("go test -count=1 -json ./internal/sandbox/"),
  );
  for (const name of ["Provider keys must be absent", "Docker must be available"]) {
    const preflight = steps.findIndex((step) => step.includes(name));
    assert.ok(preflight >= 0 && preflight < run, name);
  }
  assert.match(steps[run], /set -eo pipefail/);
  assert.match(steps[run], /\|\s+node .*sandbox-report\.mjs/);
  assert.doesNotMatch(steps[run], /-skip|-run |\|\|/);
  assert.match(job, /TestImageMatchesTeamCaseLabels/);
  assert.match(job, /TestParserLauncherCanaries/);
  assert.match(job, /actions\/upload-artifact@v4/);
  assert.match(job, /if-no-files-found: error/);
});
