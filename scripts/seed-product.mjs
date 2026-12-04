#!/usr/bin/env node
/* global process, console */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";

const databaseURL = process.env.DATABASE_URL;
if (databaseURL === undefined || databaseURL === "") {
  console.error(
    "seed:product: set DATABASE_URL, for example the local launcher database URL from scripts/LOCAL.md",
  );
  process.exit(2);
}

const backend = join(dirname(process.argv[1]), "..", "apps", "backend");
const go = process.env.GO ?? "go";
const result = spawnSync(go, ["run", "./cmd/seed-product"], {
  cwd: backend,
  env: { ...process.env, DATABASE_URL: databaseURL },
  stdio: "inherit",
});
if (result.error) {
  console.error(`seed:product: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
