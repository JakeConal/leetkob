import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { URL } from "node:url";
import { preflight } from "./preflight.mjs";

const { Response, AbortSignal } = globalThis;
const head = "a".repeat(40);
const tag = "7786b4dc0fe3719bfe101d5fc580969223755315";
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": status === 401 ? "application/problem+json" : "application/json",
    },
  });
function healthy(path) {
  if (path === "/version") return json({ commit: head });
  if (path === "/healthz") return json({ status: "ok" });
  if (path.startsWith("/v2/"))
    return json(
      { status: 401, type: "https://leetkob.example/problems/authentication-required" },
      401,
    );
  const name = path === "/live" ? "Sign in" : "Operations";
  return new Response("<title>" + name + " | LeeTKOB</title>", {
    headers: { "content-type": "text/html" },
  });
}

const containers = ["postgres", "api", "worker", "web"]
  .map((name, i) =>
    [
      String(i + 1).repeat(12),
      name,
      "running",
      "Up 1 hour (healthy)",
      name === "postgres" ? "" : head,
    ].join("|"),
  )
  .join("\n");

async function run(
  args = [],
  { reply = healthy, dirty = false, pushed = true, localTag = tag, docker } = {},
) {
  const urls = [];
  const report = await preflight(args, {
    git(command) {
      switch (command[0]) {
        case "status":
          return dirty ? " M PRIVATE_FILENAME" : "";
        case "rev-parse":
          return command.includes("refs/tags/pa5^{commit}") ? localTag : head;
        case "for-each-ref":
          return pushed ? "origin/main" : "";
        default:
          throw new Error("unknown git command");
      }
    },
    docker: docker ?? (() => assert.fail("unexpected host command")),
    async fetch(url, options) {
      const { origin, pathname } = new URL(url);
      urls.push({ origin, pathname, options });
      return reply(pathname);
    },
  });
  return { report, urls };
}

test("public preflight uses six bounded anonymous GETs and keeps private checks separate", async () => {
  const { report, urls } = await run();
  assert.equal(report.ok, true);
  assert.deepEqual(
    urls.map((u) => u.pathname),
    [
      "/version",
      "/live",
      "/live/operations",
      "/v2/auth/me",
      "/v2/operations/metrics",
      "/v2/operations/alerts",
    ],
  );
  for (const { origin, options } of urls) {
    assert.equal(origin, "https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com");
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers, undefined);
    assert(options.signal instanceof AbortSignal);
  }
  assert(report.checks.some((c) => c.status === "SKIP" && c.name === "host"));
});

test("pa5 compares the tag, never labels a different HEAD as the demo", async () => {
  const { report } = await run(["--pa5"], {
    reply: (path) => (path === "/version" ? json({ commit: tag }) : healthy(path)),
  });
  assert.equal(report.ok, true);
  assert.equal(report.mode, "pa5");
  assert.equal(report.expected, tag);
  assert.equal(report.checkout, head);
});

test("unverified or stale build and dirty or unpushed demo checkout fail", async () => {
  for (const reply of [
    () => json({ commit: null }),
    () => json({ commit: head.slice(0, 7) }),
    () => json({ commit: tag }),
    () => Response.json({ commit: head }),
  ]) {
    const { report } = await run([], {
      reply: (path) => (path === "/version" ? reply() : healthy(path)),
    });
    assert.equal(report.ok, false);
  }
  for (const options of [{ dirty: true }, { pushed: false }]) {
    const { report } = await run([], options);
    assert.equal(report.ok, false);
    assert(!JSON.stringify(report).includes("PRIVATE_FILENAME"));
  }
});

test("wrong page, exposed metrics, generic denial, redirects and timeouts all fail without echoing bodies", async () => {
  const { report, urls } = await run([], {
    reply(path) {
      if (path === "/live") return healthy("/live/operations");
      if (path === "/live/operations") return new Response(null, { status: 302 });
      if (path === "/v2/auth/me") return json({ status: 401, type: "PRIVATE_DATA" }, 401);
      if (path === "/v2/operations/metrics") return json({ data: "PRIVATE_DATA" });
      if (path === "/v2/operations/alerts")
        throw Object.assign(new Error("PRIVATE_DATA"), { name: "TimeoutError" });
      return healthy(path);
    },
  });
  assert.equal(report.ok, false);
  assert.equal(urls.length, 6);
  assert.equal(report.checks.filter((c) => c.status === "FAIL").length, 5);
  assert(!JSON.stringify(report).includes("PRIVATE_DATA"));
});

test("host checks require all four healthy services, exact app labels, API health and the worker profile", async () => {
  const calls = [];
  const { report, urls } = await run(["--host"], {
    docker(args) {
      calls.push(args);
      return args[0] === "ps" ? containers : "";
    },
  });
  assert.equal(report.ok, true);
  assert(urls.some((u) => u.origin === "http://127.0.0.1:8080" && u.pathname === "/healthz"));
  assert.deepEqual(
    calls.map((args) => args[0]),
    ["ps", "exec"],
  );
  assert(!JSON.stringify(calls).includes("TOKEN"));
  for (const rows of [
    containers.replace("worker", "missing"),
    containers.replace("(healthy)", "(unhealthy)"),
    containers.replace(head, tag),
    containers + "\n" + containers,
  ]) {
    const bad = await run(["--host"], { docker: () => rows });
    assert.equal(bad.report.ok, false);
  }
  const broken = await run(["--host"], {
    docker(args) {
      if (args[0] === "ps") return containers;
      throw new Error("PRIVATE_DATA");
    },
    reply: (path) => (path === "/healthz" ? json({ status: "unavailable" }, 503) : healthy(path)),
  });
  assert.equal(broken.report.checks.filter((c) => c.status === "FAIL").length, 2);
  assert(!JSON.stringify(broken.report).includes("PRIVATE_DATA"));
});

test("rejects a moved tag, unsupported options and oversized responses", async () => {
  await assert.rejects(run(["--url", "http://localhost"]));
  const moved = await run(["--pa5"], { localTag: head });
  assert.equal(moved.report.ok, false);
  const large = await run([], {
    reply: (path) =>
      path === "/version" ? json({ commit: head, padding: "x".repeat(262144) }) : healthy(path),
  });
  assert.equal(large.report.ok, false);
});

test("the fixed worker check rejects a disabled model, wrong endpoint or disabled isolation", async () => {
  const env = {
    MODEL_NAME: "deepseek-flash",
    MODEL_URL: "https://api.deepseek.com/chat/completions",
    MODEL_OFF: "0",
    WORKER_ISOLATED_ANALYZER: "1",
  };
  for (const change of [
    {},
    { MODEL_NAME: "other" },
    { MODEL_URL: "https://example.org/" },
    { MODEL_OFF: "1" },
    { WORKER_ISOLATED_ANALYZER: "0" },
  ]) {
    const { report } = await run(["--host"], {
      docker(args) {
        if (args[0] === "ps") return containers;
        assert.deepEqual(args.slice(0, 4), ["exec", "333333333333", "/bin/sh", "-c"]);
        execFileSync("/bin/sh", ["-c", args[4]], { env: { ...env, ...change }, stdio: "ignore" });
      },
    });
    assert.equal(report.ok, Object.keys(change).length === 0);
  }
});
