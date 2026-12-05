/* global fetch, console, process, AbortSignal, setTimeout */
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile, rename, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const local = process.argv.includes("--local");
const stateLabel = local ? ".local-dev" : ".e2e";
const stateDir = join(root, stateLabel);
const statePath = join(stateDir, "state.json");
const envPath = join(stateDir, "config.env");
const dataset = JSON.parse(await readFile(join(root, "scripts/e2e/data.json"), "utf8"));
const project = "leetkob-e2e";
const dockerBinary = "/usr/bin/docker";
const safePath = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
const alphabetical = (left, right) => left.localeCompare(right);
const classA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const classB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
const sessions = new Map();
let state;

function port(value, fallback) {
  const selected = Number(value ?? fallback);
  assert(Number.isInteger(selected) && selected > 1024 && selected <= 65535, "Invalid E2E port");
  return selected;
}

async function save() {
  const temporary = `${statePath}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  await rename(temporary, statePath);
}

async function existingPostgresPassword() {
  try {
    const raw = await readFile(envPath, "utf8");
    return raw.match(/^POSTGRES_PASSWORD='([^']+)'$/m)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function localPostgresPassword() {
  const value =
    process.env.LOCAL_POSTGRES_PASSWORD ??
    (await readFile(join(stateDir, "postgres-password"), "utf8").catch(() => "")).trim();
  assert(value, "Start the local launcher or set LOCAL_POSTGRES_PASSWORD");
  return value;
}

async function load(create = false) {
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  try {
    state = JSON.parse(await readFile(statePath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT" || !create) throw error;
    state = {
      version: 1,
      datasetVersion: dataset.version,
      createdAt: new Date().toISOString(),
      webPort: port(
        local ? process.env.LOCAL_WEB_PORT : process.env.E2E_WEB_PORT,
        local ? 3000 : 3300,
      ),
      apiPort: port(
        local ? process.env.LOCAL_API_PORT : process.env.E2E_API_PORT,
        local ? 8080 : 8180,
      ),
      postgresPort: port(
        local ? process.env.LOCAL_POSTGRES_PORT : process.env.E2E_POSTGRES_PORT,
        local ? 5545 : 5544,
      ),
      accounts: {},
      labs: {},
      submissions: {},
    };
    assert(
      new Set([state.webPort, state.apiPort, state.postgresPort]).size === 3,
      "Ports must differ",
    );
    await save();
  }
  assert.equal(state.version, 1, "Unsupported E2E state version");
  if (local) {
    state.webPort = port(process.env.LOCAL_WEB_PORT, 3000);
    state.apiPort = port(process.env.LOCAL_API_PORT, 8080);
    state.postgresPort = port(process.env.LOCAL_POSTGRES_PORT, 5545);
    await save();
  } else if (typeof state.postgresPassword !== "string" || state.postgresPassword.length < 16) {
    state.postgresPassword =
      (await existingPostgresPassword()) ?? randomBytes(24).toString("base64url");
    await save();
  }
  for (const key of ["webPort", "apiPort", "postgresPort"]) port(state[key]);
}

function docker(args, capture = false) {
  return new Promise((done, reject) => {
    // Pin the local Unix daemon and a fixed executable path; do not inherit
    // remote contexts, provider configuration, or a caller-controlled PATH.
    const child = spawn(dockerBinary, ["--host", "unix:///var/run/docker.sock", ...args], {
      cwd: root,
      env: { PATH: safePath },
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let output = "";
    if (capture)
      child.stdout.on("data", (chunk) => {
        output += chunk;
      });
    if (capture) child.stderr.on("data", () => {});
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) done(output);
      else
        reject(new Error(`Docker ${args[0]} failed (${code ?? signal}); inspect npm run e2e:logs`));
    });
    for (const signal of ["SIGINT", "SIGTERM"]) {
      const stop = () => child.kill(signal);
      process.once(signal, stop);
      child.once("exit", () => process.removeListener(signal, stop));
    }
  });
}

function compose(args, capture = false) {
  return docker(
    [
      "compose",
      "--project-name",
      project,
      "--env-file",
      envPath,
      "-f",
      "deploy/docker-compose.yml",
      "-f",
      "scripts/e2e/compose.yml",
      ...args,
    ],
    capture,
  );
}

function origin() {
  return `http://127.0.0.1:${state.webPort}`;
}

async function request(
  path,
  { method = "GET", body, session, key, expected = 200, retryRateLimit = 0 } = {},
) {
  const headers = { Origin: origin() };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (session) {
    headers.Cookie = session.cookie;
    headers["X-CSRF-Token"] = session.csrf;
  }
  if (key) headers["Idempotency-Key"] = key;
  const response = await fetch(origin() + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
    redirect: "manual",
  });
  const data = response.status === 204 ? {} : await response.json();
  const retryAfter = Number(response.headers.get("retry-after"));
  if (
    response.status === 429 &&
    retryRateLimit > 0 &&
    Number.isInteger(retryAfter) &&
    retryAfter > 0 &&
    retryAfter <= 60
  ) {
    console.log(`Login throttled; honoring Retry-After (${retryAfter}s).`);
    await delay(Math.min(retryAfter + 1, 60) * 1000);
    return request(path, {
      method,
      body,
      session,
      key,
      expected,
      retryRateLimit: retryRateLimit - 1,
    });
  }
  assert.equal(
    response.status,
    expected,
    `${method} ${path}: HTTP ${response.status} (${data.title ?? "unexpected response"})`,
  );
  assert.equal(
    response.headers.get("cache-control"),
    "no-store",
    `${path}: protected response must not be cached`,
  );
  return { data, response };
}

async function login(name) {
  if (sessions.has(name)) return sessions.get(name);
  const account = state.accounts[name];
  assert(
    account?.password,
    `Missing synthetic password for ${name}; preserve .e2e/state.json with its database volume`,
  );
  const { data, response } = await request("/v2/auth/login", {
    method: "POST",
    body: { email: account.email, password: account.password },
    retryRateLimit: 2,
  });
  const cookie = response.headers
    .getSetCookie()
    .map((item) => item.split(";", 1)[0])
    .join("; ");
  assert(cookie && data.csrfToken, "Login must return a session cookie and CSRF proof");
  const session = { cookie, csrf: data.csrfToken };
  sessions.set(name, session);
  return session;
}

async function up() {
  await docker(["info"], true);
  const socket = await stat("/var/run/docker.sock");
  await mkdir(join(stateDir, "work"), { recursive: true, mode: 0o700 });
  const buildNetwork = process.env.E2E_BUILD_NETWORK ?? state.buildNetwork ?? "default";
  assert(["default", "host"].includes(buildNetwork), "E2E_BUILD_NETWORK must be default or host");
  state.buildNetwork = buildNetwork;
  await save();
  const config = {
    E2E_BUILD_NETWORK: buildNetwork,
    POSTGRES_USER: "leetkob_e2e",
    POSTGRES_PASSWORD: state.postgresPassword,
    POSTGRES_DB: "leetkob_e2e",
    POSTGRES_PORT: state.postgresPort,
    API_PORT: state.apiPort,
    WEB_PORT: state.webPort,
    WEB_ORIGIN: origin(),
    SECURE_COOKIES: 0,
    MODEL_OFF: 1,
    WORKER_UID: process.getuid(),
    WORKER_GID: process.getgid(),
    DOCKER_GID: socket.gid,
    LEETKOB_WORK_DIR: join(stateDir, "work"),
    LEETKOB_BACKEND_IMAGE: "leetkob-backend:e2e",
    LEETKOB_WEB_IMAGE: "leetkob-web:e2e",
    WORKER_SANDBOX_IMAGE: "leetkob-sandbox:pa3",
  };
  assert(!/[\r\n']/.test(root), "Repository path cannot contain newlines or single quotes");
  await writeFile(
    envPath,
    Object.entries(config)
      .map(([key, value]) => `${key}='${value}'`)
      .join("\n") + "\n",
    { mode: 0o600 },
  );
  if (!process.argv.includes("--no-build")) {
    await docker(["build", "-t", "leetkob-sandbox:pa3", "apps/backend/sandbox"]);
    await docker(["build", "-t", "leetkob-analyzer:pa3", "apps/backend/analyzer"]);
    await compose(["build", "api", "web"]);
  }
  await compose([
    "up",
    "-d",
    "--no-build",
    "--wait",
    "--wait-timeout",
    "180",
    "postgres",
    "api",
    "worker",
    "web",
  ]);
  const health = await fetch(`http://127.0.0.1:${state.apiPort}/healthz`, {
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(health.status, 200, "API and database must be healthy");
  const page = await fetch(origin() + "/sign-in", { signal: AbortSignal.timeout(30_000) });
  assert.equal(page.status, 200, "Sign-in page must render");
}

async function seed() {
  state.datasetVersion ??= dataset.version;
  if (state.datasetVersion !== dataset.version) {
    assert(
      Number.isInteger(dataset.version) && dataset.version > (state.datasetVersion ?? 0),
      "Dataset versions must increase",
    );
    state.datasetVersion = dataset.version;
    state.createdAt = new Date().toISOString();
    state.labs = {};
    state.submissions = {};
    state.submissionRun = 0;
    await save();
  }
  if (process.argv.includes("--resubmit")) {
    state.submissionRun = (state.submissionRun ?? 0) + 1;
    state.submissions = {};
    await save();
  }
  const provisioned = local
    ? (
        await promisify(execFile)(join(stateDir, "bin/provision"), [], {
          cwd: root,
          env: {
            PATH: safePath,
            DATABASE_URL: `postgres://leetkob_local:${encodeURIComponent(await localPostgresPassword())}@127.0.0.1:${state.postgresPort}/leetkob_local?sslmode=disable`,
          },
        })
      ).stdout
    : await compose(["--profile", "tools", "run", "--rm", "--no-deps", "provision"], true);
  for (const line of provisioned.split(/\r?\n/)) {
    const [email, role, className, password] = line.split("\t");
    if (!email?.endsWith("@leetkob.local")) continue;
    const name = email.split("@", 1)[0];
    if (password !== "(unchanged)") {
      state.accounts[name] = { email, role, className, password };
      await save();
    }
    assert(
      state.accounts[name]?.password,
      `Existing ${email} has no saved E2E password; refusing to reset it`,
    );
  }
  assert.equal(
    Object.keys(state.accounts).length,
    5,
    "Expected five provisioned synthetic accounts",
  );
  const ta = await login("ta1");
  const taOther = await login("ta2");
  const anchor = Date.parse(state.createdAt);
  assert(
    Date.now() < anchor + 30 * 86400_000,
    "This dataset has expired; use a new E2E dataset after preserving the old volume",
  );
  const definitions = [
    ...dataset.scenarios.map((scenario) => ({ ...scenario, classID: classA, session: ta })),
    { key: "empty", title: "E2E: empty review queue", classID: classA, session: ta },
    {
      key: "closed",
      title: "E2E: submission deadline passed",
      classID: classA,
      session: ta,
      closed: true,
    },
    {
      key: "other-class",
      title: "E2E: another TA's private lab",
      classID: classB,
      session: taOther,
    },
  ];
  for (const item of definitions) {
    const body = {
      title: item.title,
      statement: dataset.statement,
      opensAt: new Date(anchor - 2 * 86400_000).toISOString(),
      deadline: new Date(anchor + (item.closed ? -1 : 30) * 86400_000).toISOString(),
      constraints: dataset.constraints,
      tests: dataset.tests,
      limits: { cpuSeconds: 2, memoryMiB: 128 },
    };
    const { data } = await request(`/v2/classes/${item.classID}/labs`, {
      method: "POST",
      body,
      session: item.session,
      key: `e2e-v${dataset.version}-${item.key}`,
      expected: 201,
    });
    if (state.labs[item.key])
      assert.equal(data.id, state.labs[item.key].id, "Seeding must reuse the original lab");
    state.labs[item.key] = { id: data.id, title: item.title, url: origin() + `/labs/${data.id}` };
    await save();
  }
  for (const item of dataset.scenarios) {
    const source = await readFile(join(root, "scripts/e2e/fixtures", item.source), "utf8");
    const { data } = await request(`/v2/labs/${state.labs[item.key].id}/submissions`, {
      method: "POST",
      body: { source },
      session: await login(item.student),
      key: `e2e-v${dataset.version}-${item.key}${state.submissionRun ? `-run-${state.submissionRun}` : ""}`,
      expected: 202,
    });
    if (state.submissions[item.key])
      assert.equal(
        data.id,
        state.submissions[item.key].id,
        "Seeding must reuse the original submission",
      );
    state.submissions[item.key] = {
      id: data.id,
      sourceSha256: createHash("sha256").update(source).digest("hex"),
    };
    await save();
  }
  console.log("Seeded 5 accounts, 2 classes, 8 labs and 5 real submissions (idempotent).");
}

async function waitFor(description, check) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(1000);
  }
  throw new Error(`Timed out waiting for ${description}; inspect npm run e2e:logs`);
}

async function smoke() {
  const report = { startedAt: new Date().toISOString(), modelOff: true, checks: [] };
  await writeFile(
    join(stateDir, "report.json"),
    JSON.stringify({ ...report, status: "running" }, null, 2) + "\n",
  );
  const ta = await login("ta1");
  const otherTA = await login("ta2");
  const student = await login("student1");
  for (const item of dataset.scenarios) {
    const lab = state.labs[item.key];
    const submission = state.submissions[item.key];
    assert(lab && submission, "Run npm run e2e:seed first");
    const owner = await login(item.student);
    const judged = await waitFor(item.key + " judging", async () => {
      const { data } = await request(`/v2/submissions/${submission.id}`, { session: owner });
      return data.state === "judged" && data;
    });
    assert.equal(judged.judge.verdict, item.judge, `${item.key}: incorrect judge verdict`);
    assert.deepEqual(
      Object.keys(judged).sort(alphabetical),
      ["id", "judge", "labId", "receivedAt", "state"],
      "Student result leaked private fields",
    );
    for (const test of judged.judge.tests) {
      assert.deepEqual(
        Object.keys(test).sort(alphabetical),
        ["id", "timeMs", "verdict"],
        "Per-test result leaked hidden test data",
      );
    }
    const queue = await waitFor(item.key + " checking", async () => {
      const { data } = await request(`/v2/labs/${lab.id}/reviews`, { session: ta });
      return !data.processingPending && data;
    });
    if (item.judge === "AC") {
      assert.equal(queue.items.length, 2, "Accepted submission must produce both findings");
      const hard = queue.items.find((finding) => finding.constraintId === "C1");
      const semantic = queue.items.find((finding) => finding.constraintId === "C2");
      assert.equal(
        hard.checkerVerdict,
        item.hardRule,
        `${item.key}: real hard-rule analysis failed`,
      );
      if (item.hardRule === "violation")
        assert(hard.evidence.length > 0, "Violation requires original evidence");
      assert.equal(semantic.checkerVerdict, "unsure");
      assert.equal(semantic.unsureCause, "model-off");
      assert.equal(semantic.requiredReview, true, "Unsure findings must require review");
      assert.equal(
        queue.reviewPending,
        queue.items.filter((finding) => finding.requiredReview && !finding.decision).length,
        "Pending count must match undecided required reviews",
      );
    } else {
      assert.equal(queue.items.length, 0, "Non-AC submissions must bypass constraint checking");
    }
    await request(`/v2/submissions/${submission.id}`, { session: otherTA, expected: 404 });
    const otherStudent = await login(item.student === "student1" ? "student2" : "student1");
    await request(`/v2/submissions/${submission.id}`, { session: otherStudent, expected: 404 });
    await request(`/v2/labs/${lab.id}/reviews`, { session: owner, expected: 403 });
    const { data: detail } = await request(`/v2/labs/${lab.id}`, { session: owner });
    assert.equal(detail.sampleTests.length, 1, "Hidden tests leaked to student lab view");
    assert(!("tests" in detail) && !("findings" in detail), "Private lab data leaked");
    report.checks.push({
      scenario: item.key,
      judge: item.judge,
      hardRule: item.hardRule ?? null,
      privacy: "passed",
    });
    console.log(`PASS ${item.key}: ${item.judge}, review and privacy checks`);
  }
  await request(`/v2/labs/${state.labs["other-class"].id}`, { session: student, expected: 404 });
  await request(`/v2/labs/${state.labs.closed.id}/submissions`, {
    method: "POST",
    session: student,
    key: "e2e-closed-probe",
    body: { source: "int main(){}" },
    expected: 409,
  });
  const admin = await login("admin");
  await request(`/v2/labs/${state.labs.compliant.id}/reviews`, { session: admin, expected: 403 });
  const { data: empty } = await request(`/v2/labs/${state.labs.empty.id}/reviews`, { session: ta });
  assert.equal(empty.items.length, 0);
  assert.equal(empty.reviewPending, 0);
  await request("/v2/auth/logout", {
    method: "POST",
    session: student,
    expected: 204,
    body: undefined,
  });
  await request("/v2/auth/me", { session: student, expected: 401 });
  report.finishedAt = new Date().toISOString();
  report.status = "passed";
  await writeFile(join(stateDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(
    `PASS role/class isolation, expired deadline and empty queue. Report: ${stateLabel}/report.json`,
  );
}

const command = process.argv[2] ?? "run";
try {
  assert(
    ["run", "up", "seed", "smoke", "down", "logs"].includes(command),
    "Usage: e2e.mjs [run|up|seed|smoke|down|logs] [--no-build]",
  );
  assert(!local || ["seed", "smoke"].includes(command), "--local supports seed or smoke only");
  await load(command === "run" || command === "up" || (local && command === "seed"));
  if (command === "run" || command === "up") await up();
  if (command === "run" || command === "up" || command === "seed") await seed();
  if (command === "run" || command === "smoke") await smoke();
  if (command === "down") await compose(["down"]);
  if (command === "logs") await compose(["logs", "--tail", "100", "api", "worker", "web"]);
  if (["run", "up", "seed"].includes(command)) {
    console.log(
      `Ready: ${origin()}/sign-in\nSynthetic login passwords and lab links: ${stateLabel}/state.json\nStop (preserves data): ${local ? "Ctrl+C in the local launcher terminal" : "npm run e2e:down"}`,
    );
  }
} catch (error) {
  if (command === "run" || command === "smoke") {
    await writeFile(
      join(stateDir, "report.json"),
      JSON.stringify(
        { status: "failed", command, error: error.message, finishedAt: new Date().toISOString() },
        null,
        2,
      ) + "\n",
    ).catch(() => {});
  }
  console.error(`E2E failed: ${error.message}`);
  process.exitCode = 1;
}
