/**
 * Structural checks for the proposed verified-onboarding contract.
 *
 * This test does not implement or exercise the HTTP routes. It keeps the
 * owner-reviewed contract document, its OpenAPI document, the acceptance
 * vectors and the OpenSpec scenarios in agreement so a later implementation
 * can be bound to stable inputs. No external service or credential is used.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

type Rec = Record<string, unknown>;

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const contractRoot = join(repositoryRoot, "docs/contract");
const contractDocument = readFileSync(join(contractRoot, "onboarding-api.md"), "utf8");
const openapi = rec(
  JSON.parse(readFileSync(join(contractRoot, "onboarding-openapi.json"), "utf8")),
  "onboarding OpenAPI",
);
const vectors = rec(
  JSON.parse(readFileSync(join(contractRoot, "fixtures/onboarding-contract-vectors.json"), "utf8")),
  "onboarding vectors",
);

const LAYERS = new Set(["http", "dispatcher", "unit", "integration", "browser"]);
const PROBLEM = /^[a-z][a-z0-9-]*$/;
const PROBLEM_URI = "https://leetkob.example/problems/";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const EXTENSIONS = new Set(["capacity", "reason", "conflictKind", "errors"]);
const FORBIDDEN_SUCCESS_BODY_KEYS = new Set([
  "role",
  "classIds",
  "emailVerified",
  "verification",
  "csrfToken",
  "session",
]);

function rec(value: unknown, label: string): Rec {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), label);
  return value as Rec;
}

function text(value: unknown, label: string): string {
  assert.equal(typeof value, "string", label);
  return value as string;
}

function list(value: unknown, label: string): unknown[] {
  assert.ok(Array.isArray(value), label);
  return value;
}

function scenarioIds(): Set<string> {
  const found = new Set<string>();
  const roots = [join(repositoryRoot, "openspec/changes"), join(repositoryRoot, "openspec/specs")];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (entry.name.endsWith(".md")) {
        const content = readFileSync(path, "utf8");
        for (const match of content.matchAll(/\b(?:ONBOARD|EMAIL)-\d{2}\b/g)) {
          found.add(match[0]);
        }
      }
    }
  };
  for (const root of roots) {
    try {
      walk(root);
    } catch {
      // A missing optional root is fine; the change spec root must exist.
    }
  }
  return found;
}

function problemTable(): Map<string, number> {
  const problems = new Map<string, number>();
  for (const line of contractDocument.split("\n")) {
    const match = /^\|\s+`([a-z][a-z0-9-]*)`\s+\|\s+(\d{3})\s+\|/.exec(line);
    if (match !== null && match[1] !== undefined) problems.set(match[1], Number(match[2] ?? 0));
  }
  return problems;
}

function parameterName(item: unknown): string {
  const parameter = rec(item, "parameter");
  if (typeof parameter["$ref"] === "string") {
    const name = parameter["$ref"].split("/").at(-1) ?? "";
    const components = rec(openapi["components"], "components");
    const defined = rec(rec(components["parameters"], "parameters")[name], `parameter ${name}`);
    return text(defined["name"], `parameter ${name} name`);
  }
  return text(parameter["name"], "parameter name");
}

function operations(): Map<
  string,
  { path: string; method: string; op: Rec; pathParameters: unknown[] }
> {
  const byId = new Map<
    string,
    { path: string; method: string; op: Rec; pathParameters: unknown[] }
  >();
  const paths = rec(openapi["paths"], "openapi.paths");
  for (const [path, value] of Object.entries(paths)) {
    const pathParameters = list((value as Rec)["parameters"] ?? [], `${path} path parameters`);
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      const op = (value as Rec)[method];
      if (op === undefined) continue;
      const operation = rec(op, `${method} ${path}`);
      const id = text(operation["operationId"], `${method} ${path} operationId`);
      assert.ok(!byId.has(id), `duplicate operationId ${id}`);
      byId.set(id, {
        path,
        method: method.toUpperCase(),
        op: operation,
        pathParameters,
      });
    }
  }
  return byId;
}

test("the onboarding OpenAPI is a complete, additive /v2 surface", () => {
  assert.match(text(openapi["openapi"], "openapi"), /^3\.1\./);
  assert.match(text(rec(openapi["info"], "info")["x-status"], "x-status"), /proposed/);
  const ops = operations();
  assert.ok(ops.size >= 11, "expected every onboarding operation");
  for (const [id, { path, method, op, pathParameters }] of ops) {
    assert.match(path, /^\/v2\//, `${id} must stay under /v2`);
    assert.ok(method.length > 0, `${id} method`);
    const responses = rec(op["responses"], `${id} responses`);
    const success = Object.keys(responses).filter((status) => /^2\d\d$/.test(status));
    assert.ok(success.length > 0, `${id} must document a success`);
    for (const status of success) {
      const response = rec(responses[status], `${id} ${status}`);
      const content = response["content"];
      assert.ok(content !== undefined, `${id} ${status} must document a body`);
    }
    const parameters = [...pathParameters, ...list(op["parameters"] ?? [], `${id} parameters`)];
    const declared = new Set(parameters.map(parameterName));
    for (const match of path.matchAll(/\{([^}]+)\}/g)) {
      const parameter = match[1];
      assert.ok(parameter !== undefined, `${id} path parameter name`);
      assert.ok(declared.has(parameter), `${id} must declare path parameter ${parameter}`);
    }
  }
});

test("every vector maps to a numbered OpenSpec scenario and a documented operation", () => {
  const scenarios = scenarioIds();
  assert.ok(scenarios.size >= 40, "expected ONBOARD/EMAIL scenario IDs in the change spec");
  const ops = operations();
  const problems = problemTable();
  const fixtures = rec(vectors["fixtures"], "fixtures");
  for (const key of ["verificationToken", "invitationToken"]) {
    const token = text(fixtures[key], key);
    assert.match(token, TOKEN, `${key} must exercise the documented token shape`);
    assert.equal(
      new Set(token).size,
      1,
      `${key} must stay a visibly synthetic repeated character, not a credential`,
    );
  }

  const seen = new Set<string>();
  const covered = new Set<string>();
  for (const item of list(vectors["vectors"], "vectors")) {
    const vector = rec(item, "vector");
    const id = text(vector["id"], "vector id");
    const scenario = text(vector["scenario"], `${id} scenario`);
    const layer = text(vector["layer"], `${id} layer`);
    assert.ok(!seen.has(id), `duplicate vector id ${id}`);
    seen.add(id);
    assert.ok(scenarios.has(scenario), `${id} references unknown scenario ${scenario}`);
    assert.ok(LAYERS.has(layer), `${id} has an unknown layer ${layer}`);
    const expect = rec(vector["expect"], `${id} expect`);
    covered.add(scenario);

    if (layer === "http") {
      const operationId = text(vector["operation"], `${id} operation`);
      const operation = ops.get(operationId);
      assert.ok(operation !== undefined, `${id} references unknown operation ${operationId}`);
      assert.equal(vector["pathTemplate"], operation.path, `${id} pathTemplate`);
      const request = rec(vector["request"], `${id} request`);
      assert.equal(request["method"], operation.method, `${id} method`);
      text(request["path"], `${id} path`);
      const expectedStatus = expect["status"];
      assert.ok(Number.isInteger(expectedStatus), `${id} status`);
      const responses = rec(operation.op["responses"], `${id} responses`);
      assert.ok(
        Object.hasOwn(responses, String(expectedStatus)),
        `${id} status ${expectedStatus} is not documented for ${operationId}`,
      );
      const problem = expect["problem"];
      if (problem !== undefined) {
        const name = text(problem, `${id} problem`);
        assert.match(name, PROBLEM);
        assert.ok(problems.has(name), `${id} unknown problem ${name}`);
        assert.equal(problems.get(name), expectedStatus, `${id} problem status`);
      }
      for (const extension of Object.keys(rec(expect["extensions"] ?? {}, `${id} extensions`))) {
        assert.ok(EXTENSIONS.has(extension), `${id} extension ${extension}`);
      }
      if (Number(expectedStatus) < 400) {
        const body = request["body"];
        if (body !== undefined && typeof body === "object" && body !== null) {
          for (const key of Object.keys(body as Rec)) {
            assert.ok(
              !FORBIDDEN_SUCCESS_BODY_KEYS.has(key),
              `${id} success request must not send authority field ${key}`,
            );
          }
        }
      }
      const headers = rec(request["headers"] ?? {}, `${id} headers`);
      assert.ok(!("Authorization" in headers), `${id} must use the session cookie, not a bearer`);
    } else {
      assert.equal(vector["operation"], null, `${id} non-HTTP vector has an operation`);
      text(vector["precondition"], `${id} precondition`);
      const effects = list(expect["effects"] ?? [], `${id} effects`);
      const absent = list(expect["absent"] ?? [], `${id} absent`);
      assert.ok(effects.length + absent.length > 0, `${id} must state an observable outcome`);
    }
  }

  for (const scenario of scenarios) {
    assert.ok(covered.has(scenario), `scenario ${scenario} has no acceptance vector`);
  }
  for (const operationId of ops.keys()) {
    assert.ok(
      [...list(vectors["vectors"], "vectors")].some(
        (item) => rec(item, "vector")["operation"] === operationId,
      ),
      `operation ${operationId} has no HTTP acceptance vector`,
    );
  }
});

test("vectors and the contract use synthetic, non-authoritative inputs", () => {
  const serialized = JSON.stringify(vectors);
  assert.equal(serialized.includes("BEGIN PRIVATE KEY"), false);
  assert.equal(serialized.includes("smtp://"), false);
  assert.equal(serialized.includes("apiKey"), false);
  assert.equal(serialized.includes("Authorization"), false);
  for (const match of serialized.matchAll(/"(?:password|secret|token)"\s*:\s*"([^"]*)"/g)) {
    const value = match[1];
    assert.ok(value !== undefined, "literal value");
    assert.ok(
      value === "" ||
        value.startsWith("{{") ||
        value.startsWith("synthetic-") ||
        value.startsWith("eleven-char") ||
        value === "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" ||
        value === "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
      `unsafe-looking literal ${value}`,
    );
  }
  for (const line of contractDocument.split("\n")) {
    const match = /^\|\s+`([a-z][a-z0-9-]*)`\s+\|\s+(\d{3})\s+\|/.exec(line);
    if (match !== null && match[1] !== undefined) assert.ok(PROBLEM.test(match[1]));
  }
  assert.match(contractDocument, /proposed for owner approval/i);
  assert.match(contractDocument, /No route implementation may start before that approval/i);
  assert.equal(PROBLEM_URI, "https://leetkob.example/problems/");
});
