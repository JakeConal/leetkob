import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";

const script = fileURLToPath(new URL("../../deploy/pa6-recovery.sh", import.meta.url));
const pa5 = "7786b4dc0fe3719bfe101d5fc580969223755315";

// Model a Git checkout and boundary time. No daemon or real deployment is contacted.
function invoke(args, overrides = {}) {
  const result = spawnSync(
    "/bin/bash",
    [
      "-c",
      `
 docker(){ echo "unexpected Docker call" >&2; exit 90; }
 date(){ echo "$STAMP"; }
 git(){
   case "$1" in
     rev-parse) if [[ $2 == HEAD ]]; then echo "$HEAD_SHA"; else echo "$TAG"; fi ;;
     merge-base) return "$ANCESTRY" ;;
     diff) printf "%s\\n" "$@" >&2; return "$DIFF" ;;
     *) exit 91 ;;
   esac
 }
 source "$0"
 `,
      script,
      ...args,
    ],
    {
      encoding: "utf8",
      env: {
        PATH: "/usr/bin:/bin",
        STAMP: "20261230150000",
        TAG: pa5,
        HEAD_SHA: "b".repeat(40),
        ANCESTRY: "0",
        DIFF: "0",
        ...overrides,
      },
    },
  );
  assert.doesNotMatch(result.stderr, /unexpected Docker call/);
  return result;
}

test("plan blocks a moved release tag, divergent history or incompatible storage and deployment inputs", () => {
  const plan = invoke(["plan"]);
  assert.equal(plan.status, 0, plan.stderr);
  for (const path of [
    "apps/backend/db",
    "deploy/docker-compose.yml",
    "deploy/docker-compose.model.yml",
    "apps/backend/sandbox/cpp17",
  ])
    assert.ok(plan.stderr.split("\n").includes(path));
  for (const change of [
    { TAG: "a".repeat(40) },
    { HEAD_SHA: "short" },
    { ANCESTRY: "1" },
    { DIFF: "1" },
  ]) {
    assert.equal(invoke(["plan"], change).status, 1);
  }
});

test("recovery requires an explicit operation and keeps PA5 protected through the deadline", () => {
  for (const args of [[], ["restore"], ["backup-pa5", "--force"], ["drill", "other-database"]])
    assert.equal(invoke(args).status, 1);
  for (const STAMP of ["20261224120000", "20261230150000"]) {
    const blocked = invoke(["backup-pa5"], { STAMP });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /marking window/);
  }
});
