import { URL } from "node:url";

export const TRUSTED_EVALUATION_REQUIRED = "trusted evaluation required";

const FORBIDDEN_CANDIDATE_NAMES = new Set([
  "MODEL_API_KEY",
  "MODEL_TOKEN",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "NVIDIA_API_KEY",
  "NIM_API_KEY",
  "AZURE_OPENAI_API_KEY",
]);

const FORBIDDEN_CANDIDATE_PATTERN = /(?:^|_)(?:SECRET|PASSWORD|CREDENTIAL|PRIVATE_KEY)(?:_|$)/;

export function trustedEvaluationError(detail) {
  return new Error(`${TRUSTED_EVALUATION_REQUIRED}: ${detail}`);
}

// Broker retries share the configured total deadline. Only local HTTP
// serialization/transport needs headroom at the candidate boundary.
export function brokerClientTimeout(timeoutSeconds) {
  return requireInteger("BROKER_TIMEOUT_SECONDS", timeoutSeconds, { minimum: 1 }) + 5;
}

export function assertModelOutputBudget(model, maxOutputTokens) {
  requireInteger("MODEL_MAX_OUTPUT_TOKENS", maxOutputTokens, { minimum: 1 });
  if (model === "minimaxai/minimax-m3.1-flash" && maxOutputTokens < 2048) {
    throw trustedEvaluationError(
      "MiniMax M3.1 Flash requires REAL_EVAL_MAX_OUTPUT_TOKENS >= 2048 for reasoning and the JSON answer",
    );
  }
}

function requireText(name, value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw trustedEvaluationError(`${name} is not configured`);
  }
  return value.trim();
}

function requireInteger(name, value, { minimum = 0 } = {}) {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw trustedEvaluationError(`${name} must be an integer >= ${minimum}`);
  }
  return parsed;
}

function parseEndpoint(name, raw, { httpsOnly = false } = {}) {
  let parsed;
  try {
    parsed = new URL(requireText(name, raw));
  } catch {
    throw trustedEvaluationError(`${name} must be an absolute URL`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw trustedEvaluationError(`${name} must not carry credentials, query or fragment`);
  }
  if (parsed.protocol !== "https:" && (httpsOnly || parsed.protocol !== "http:")) {
    throw trustedEvaluationError(`${name} must use ${httpsOnly ? "HTTPS" : "HTTP(S)"}`);
  }
  if (parsed.hostname === "") {
    throw trustedEvaluationError(`${name} must name a host`);
  }
  return parsed;
}

// The workflow calls this before any checkout. A fork PR therefore never
// reaches candidate code in a privileged context; it fails closed with an
// explicit maintainer-promotion path.
export function classifyEvaluationEvent({
  eventName,
  ref = "",
  headRepository = "",
  baseRepository = "",
  approved = "",
  sha = "",
  confirmedSha = "",
  runAttempt = "",
}) {
  const event = requireText("event name", eventName);
  if (event === "pull_request") {
    const head = requireText("pull request head repository", headRepository);
    const base = requireText("base repository", baseRepository);
    if (head.toLowerCase() !== base.toLowerCase()) {
      throw trustedEvaluationError(
        `fork pull request ${head} is assessed with ordinary no-secret checks only; ` +
          "a maintainer must promote the change to a same-repository branch and open a same-repository pull request before real-model assessment",
      );
    }
  } else if (event === "workflow_dispatch") {
    if (
      ref !== "refs/heads/main" ||
      runAttempt !== "1" ||
      !/^[0-9a-f]{40}$/.test(sha) ||
      sha !== confirmedSha
    ) {
      throw trustedEvaluationError("confirm the exact main SHA in a new dispatch");
    }
  } else if (event === "push") {
    if (ref !== "refs/heads/main" && ref !== "refs/tags/pa4") {
      throw trustedEvaluationError("only main or the pa4 tag may request a real-model assessment");
    }
  } else {
    throw trustedEvaluationError(`event ${event} is not a trusted assessment trigger`);
  }
  if (approved !== "true") {
    throw trustedEvaluationError(
      "maintainer approval variable REAL_EVAL_APPROVED is not 'true'; no model call is made",
    );
  }
  return { trusted: true };
}

export function assertNoProviderSecret(environment) {
  for (const name of Object.keys(environment)) {
    if (FORBIDDEN_CANDIDATE_NAMES.has(name) || FORBIDDEN_CANDIDATE_PATTERN.test(name)) {
      throw new Error(`candidate environment must not contain provider secret ${name}`);
    }
  }
}

export function candidateEnvironment({
  brokerUrl,
  capability,
  model,
  timeoutSeconds,
  inputMicroUsdPerToken,
  outputMicroUsdPerToken,
  maxInputTokens,
  maxOutputTokens,
  runTimeoutSeconds,
  callLog,
}) {
  const parsed = parseEndpoint("MODEL_BROKER_URL", brokerUrl);
  if (parsed.protocol === "http:" && parsed.hostname !== "broker") {
    throw trustedEvaluationError(
      "plaintext MODEL_BROKER_URL is allowed only for the broker Docker service",
    );
  }
  const token = requireText("MODEL_BROKER_CAPABILITY", capability);
  if (token.length > 4096 || /\s/.test(token)) {
    throw trustedEvaluationError("MODEL_BROKER_CAPABILITY must be one signed token");
  }
  const environment = {
    MODEL_OFF: "0",
    MODEL_BROKER_URL: parsed.toString(),
    MODEL_BROKER_CAPABILITY: token,
    MODEL_BROKER_ALLOW_PLAINTEXT: "1",
    MODEL_NAME: requireText("MODEL_NAME", model),
    MODEL_TIMEOUT_SECONDS: String(
      requireInteger("MODEL_TIMEOUT_SECONDS", timeoutSeconds, { minimum: 1 }),
    ),
    MODEL_INPUT_MICRO_USD_PER_TOKEN: String(
      requireInteger("MODEL_INPUT_MICRO_USD_PER_TOKEN", inputMicroUsdPerToken),
    ),
    MODEL_OUTPUT_MICRO_USD_PER_TOKEN: String(
      requireInteger("MODEL_OUTPUT_MICRO_USD_PER_TOKEN", outputMicroUsdPerToken),
    ),
    MODEL_MAX_INPUT_TOKENS: String(
      requireInteger("MODEL_MAX_INPUT_TOKENS", maxInputTokens, { minimum: 1 }),
    ),
    MODEL_MAX_OUTPUT_TOKENS: String(
      requireInteger("MODEL_MAX_OUTPUT_TOKENS", maxOutputTokens, { minimum: 1 }),
    ),
    MODEL_CALL_LOG: requireText("MODEL_CALL_LOG", callLog),
    RUN_TIMEOUT_SECONDS: String(
      requireInteger("RUN_TIMEOUT_SECONDS", runTimeoutSeconds, { minimum: 1 }),
    ),
    CHECKER_REQUIRE_PARSER_ISOLATION: "1",
  };
  assertNoProviderSecret(environment);
  return environment;
}

export function brokerEnvironment({
  providerUrl,
  model,
  allowedHosts,
  allowedModels,
  timeoutSeconds,
  inputMicroUsdPerToken,
  outputMicroUsdPerToken,
  maxInputTokens,
  maxOutputTokens,
  labCapMicroUsd,
  runCapMicroUsd,
  maxCallsPerLab,
  maxCallsPerRun,
  capabilityTtlSeconds,
}) {
  const parsed = parseEndpoint("BROKER_PROVIDER_URL", providerUrl, { httpsOnly: true });
  const hosts = allowedHosts.map((host) => requireText("BROKER_ALLOWED_HOSTS", host).toLowerCase());
  const models = allowedModels.map((value) => requireText("BROKER_ALLOWED_MODELS", value));
  if (!hosts.includes(parsed.host.toLowerCase())) {
    throw trustedEvaluationError("BROKER_ALLOWED_HOSTS must include the provider URL host");
  }
  const modelName = requireText("BROKER_MODEL", model);
  if (!models.includes(modelName)) {
    throw trustedEvaluationError("BROKER_ALLOWED_MODELS must include BROKER_MODEL");
  }
  const environment = {
    BROKER_PROVIDER_URL: parsed.toString(),
    BROKER_MODEL: modelName,
    BROKER_ALLOWED_HOSTS: hosts.join(","),
    BROKER_ALLOWED_MODELS: models.join(","),
    BROKER_TOKEN_FILE: "/run/secrets/provider-token",
    BROKER_CAPABILITY_KEY_FILE: "/run/secrets/capability-key",
    BROKER_LISTEN: "0.0.0.0:8090",
    BROKER_TIMEOUT_SECONDS: String(
      requireInteger("BROKER_TIMEOUT_SECONDS", timeoutSeconds, { minimum: 1 }),
    ),
    BROKER_INPUT_MICRO_USD_PER_TOKEN: String(
      requireInteger("BROKER_INPUT_MICRO_USD_PER_TOKEN", inputMicroUsdPerToken),
    ),
    BROKER_OUTPUT_MICRO_USD_PER_TOKEN: String(
      requireInteger("BROKER_OUTPUT_MICRO_USD_PER_TOKEN", outputMicroUsdPerToken),
    ),
    BROKER_MAX_INPUT_TOKENS: String(
      requireInteger("BROKER_MAX_INPUT_TOKENS", maxInputTokens, { minimum: 1 }),
    ),
    BROKER_MAX_OUTPUT_TOKENS: String(
      requireInteger("BROKER_MAX_OUTPUT_TOKENS", maxOutputTokens, { minimum: 1 }),
    ),
    BROKER_LAB_CAP_MICRO_USD: String(
      requireInteger("BROKER_LAB_CAP_MICRO_USD", labCapMicroUsd, { minimum: 1 }),
    ),
    BROKER_RUN_CAP_MICRO_USD: String(
      requireInteger("BROKER_RUN_CAP_MICRO_USD", runCapMicroUsd, { minimum: 1 }),
    ),
    BROKER_MAX_CALLS_PER_LAB: String(
      requireInteger("BROKER_MAX_CALLS_PER_LAB", maxCallsPerLab, { minimum: 1 }),
    ),
    BROKER_MAX_CALLS_PER_RUN: String(
      requireInteger("BROKER_MAX_CALLS_PER_RUN", maxCallsPerRun, { minimum: 1 }),
    ),
    BROKER_CAPABILITY_TTL_SECONDS: String(
      requireInteger("BROKER_CAPABILITY_TTL_SECONDS", capabilityTtlSeconds, { minimum: 1 }),
    ),
  };
  assertNoProviderSecret(environment);
  return environment;
}

// Reserve at least the rates used in the PA6 trial, even on a free project.
// Never expand a tighter repository limit or reduce a higher configured price.
export function geminiLimits(settings) {
  return {
    inputPrice: Math.max(1, settings.inputPrice),
    outputPrice: Math.max(2, settings.outputPrice),
    maxInputTokens: Math.min(8192, settings.maxInputTokens),
    maxOutputTokens: Math.min(2048, settings.maxOutputTokens),
    maxCallsPerLab: Math.min(100, settings.maxCallsPerLab),
    maxCallsPerRun: Math.min(100, settings.maxCallsPerRun),
    runCapMicroUsd: Math.min(250000, settings.runCapMicroUsd),
  };
}

// Only the isolated broker log can attest to an actual provider completion.
export function requireCompletion(log, { runId, labId, model }) {
  for (const line of log.split(/\r?\n/)) {
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    if (
      row?.msg === "trusted broker provider attempt" &&
      row.outcome === "completed" &&
      row.runId === runId &&
      row.labId === labId &&
      row.model === model
    )
      return;
  }
  throw trustedEvaluationError("no completed broker attempt for this run, lab and model");
}
