// Read-only probes for the documented Azure deployment. Never accept a caller-supplied URL.
import { execFileSync } from "node:child_process";
import { Buffer } from "node:buffer";
import console from "node:console";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { parseArgs } from "node:util";

const origin = "https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com";
export const pa5Release = "7786b4dc0fe3719bfe101d5fc580969223755315";
const sha = /^[a-f0-9]{40}$/;
const timeout = 10000;
const command = { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "ignore"] };
const system = {
  git: (args) =>
    execFileSync("/usr/bin/git", args, {
      ...command,
      cwd: new URL("../../", import.meta.url),
    }).trim(),
  docker: (args) =>
    execFileSync("/usr/bin/docker", ["--host", "unix:///var/run/docker.sock", ...args], {
      ...command,
      env: { PATH: "/usr/bin:/bin" },
    }),
  fetch: globalThis.fetch,
};

const result = (name, status, detail) => ({ name, status, detail });
const pass = (name, detail) => result(name, "PASS", detail);
const fail = (name, detail) => result(name, "FAIL", detail);
const skip = (name, detail) => result(name, "SKIP", detail);

function revision(git, ref) {
  const value = git(["rev-parse", "--verify", ref]);
  if (!sha.test(value)) throw new Error("Invalid revision");
  return value;
}

function verifyVersion({ commit }, expected) {
  if (typeof commit !== "string" || !sha.test(commit))
    return fail("/version", "No valid full commit");
  if (commit !== expected)
    return fail("/version", "Deployed " + commit + " differs from expected SHA");
  return pass("/version", commit);
}

function verifyDenial(body, path) {
  return body.status === 401 &&
    body.type === "https://leetkob.example/problems/authentication-required"
    ? pass(path, "401 authentication required")
    : fail(path, "Unexpected authentication problem");
}

const pages = new Map([
  ["/live", "Sign in"],
  ["/live/operations", "Operations"],
]);

async function readBody(response) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 256 * 1024) throw new Error("Oversized response");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function inspectResponse(response, path, expected) {
  const title = pages.get(path);
  const protectedRoute = path.startsWith("/v2/");
  const status = protectedRoute ? 401 : 200;
  const type = protectedRoute ? "application/problem+json" : "application/json";
  const media = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (response.status !== status || media !== (title ? "text/html" : type)) {
    await response.body?.cancel();
    return fail(path, "Unexpected status or content type (HTTP " + response.status + ")");
  }
  if (!title) return inspectJson(response, path, expected);

  const html = await readBody(response);
  return html.includes("<title>" + title + " | LeeTKOB</title>")
    ? pass(path, title + " page")
    : fail(path, "Wrong page");
}

async function inspectJson(response, path, expected) {
  if (
    !response.headers
      .get("cache-control")
      ?.toLowerCase()
      .split(",")
      .some((value) => value.trim() === "no-store")
  ) {
    await response.body?.cancel();
    return fail(path, "Missing no-store");
  }
  const body = JSON.parse(await readBody(response));
  if (path.startsWith("/v2/")) return verifyDenial(body, path);
  if (path === "/version") return verifyVersion(body, expected);
  return body.status === "ok" ? pass(path, "API health ok") : fail(path, "API unhealthy");
}

async function probe(fetch, path, expected) {
  const base = path === "/healthz" ? "http://127.0.0.1:8080" : origin;
  try {
    const response = await fetch(base + path, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      signal: globalThis.AbortSignal.timeout(timeout),
    });
    return await inspectResponse(response, path, expected);
  } catch (error) {
    return fail(
      path,
      error.name === "TimeoutError"
        ? "Timeout after 10s"
        : "Request failed, redirected or returned invalid data",
    );
  }
}

// Query only health and non-secret labels. Do not dump Compose config, logs or environment.
function hostChecks(docker, expected) {
  let rows;
  try {
    rows = docker([
      "ps",
      "--all",
      "--no-trunc",
      "--filter",
      "label=com.docker.compose.project=leetkob",
      "--format",
      '{{.ID}}|{{.Label "com.docker.compose.service"}}|{{.State}}|{{.Status}}|{{.Label "org.opencontainers.image.revision"}}',
    ])
      .trimEnd()
      .split("\n")
      .map((line) => line.split("|"));
  } catch {
    return [fail("host", "Cannot query the local Docker socket")];
  }
  return ["postgres", "api", "web", "worker"].flatMap((service) =>
    serviceChecks(service, rows, expected, docker),
  );
}

function serviceChecks(service, rows, expected, docker) {
  const matches = rows.filter((row) => row[1] === service);
  if (matches.length !== 1) {
    return [fail(service, "Expected one container")];
  }
  const [id, , state, health, label] = matches[0];
  if (state !== "running" || !health.includes("(healthy)") || !/^[a-f0-9]{12,64}$/.test(id)) {
    return [fail(service, "Container is not running and healthy")];
  }
  if (service !== "postgres" && label !== expected)
    return [fail(service, "Missing or mismatched image revision")];
  const checks = [pass(service, "Healthy")];
  if (service === "worker") checks.push(workerProfile(docker, id));
  return checks;
}

function workerProfile(docker, id) {
  try {
    // Fixed shell expression inside the trusted worker. Only the exit status is used.
    docker([
      "exec",
      id,
      "/bin/sh",
      "-c",
      'test "$MODEL_OFF" = 0 && test "$WORKER_ISOLATED_ANALYZER" = 1 && test "$MODEL_NAME" = deepseek-flash && test "$MODEL_URL" = https://api.deepseek.com/chat/completions',
    ]);
    return pass("worker profile", "Isolated analyzer and DeepSeek configured");
  } catch {
    return fail(
      "worker profile",
      "Cannot confirm isolated analyzer and live DeepSeek configuration",
    );
  }
}

export async function preflight(args, io = system) {
  const { values } = parseArgs({
    args,
    options: { pa5: { type: "boolean" }, host: { type: "boolean" }, json: { type: "boolean" } },
  });
  const checkout = revision(io.git, "HEAD");
  const expected = values.pa5 ? revision(io.git, "refs/tags/pa5^{commit}") : checkout;
  const mode = values.pa5 ? "pa5" : "demo";
  const checks = [];
  if (values.pa5) {
    checks.push(
      expected === pa5Release
        ? pass("pa5", "Tag matches the published release")
        : fail("pa5", "Local tag differs from the published release"),
    );
    checks.push(skip("checkout", "PA5 tag check only, not a demo checkout check"));
  } else {
    const dirty = io.git(["status", "--porcelain", "--untracked-files=normal"]);
    checks.push(
      dirty ? fail("checkout", "Commit or set aside pending changes") : pass("checkout", "Clean"),
    );
    const remote = io.git([
      "for-each-ref",
      "--contains=" + expected,
      "--format=%(refname)",
      "refs/remotes/origin",
    ]);
    checks.push(
      remote
        ? pass("origin", "Found in local remote-tracking refs")
        : fail("origin", "Fetch origin and verify the commit was pushed"),
    );
  }
  const paths = [
    "/version",
    ...pages.keys(),
    "/v2/auth/me",
    "/v2/operations/metrics",
    "/v2/operations/alerts",
  ];
  if (values.host) paths.push("/healthz");
  checks.push(...(await Promise.all(paths.map((path) => probe(io.fetch, path, expected)))));
  if (values.host) checks.push(...hostChecks(io.docker, expected));
  else
    checks.push(
      skip(
        "host",
        "Database, worker and model configuration require --host on the deployment host",
      ),
    );
  checks.push(
    skip("live exercise", "Verify signed-in sessions, judge, model call and trace separately"),
  );
  return {
    mode,
    origin,
    checkout,
    expected,
    checks,
    ok: checks.every((check) => check.status !== "FAIL"),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const usage = "Usage: npm run preflight:pa6 -- [--pa5] [--host] [--json]";
  if (args.length === 1 && args[0] === "--help") console.log(usage);
  else {
    try {
      const report = await preflight(args);
      if (args.includes("--json")) console.log(JSON.stringify(report, null, 2));
      else {
        console.log(report.mode + " preflight · " + report.origin);
        console.log("Checkout " + report.checkout + "\nExpected " + report.expected);
        for (const { status, name, detail } of report.checks)
          console.log(status + " " + name + " · " + detail);
      }
      process.exitCode = report.ok ? 0 : 1;
    } catch {
      console.error("Check Git, the checkout and requested tag. " + usage);
      process.exitCode = 2;
    }
  }
}
