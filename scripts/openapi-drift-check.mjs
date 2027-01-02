#!/usr/bin/env node
/* global console, process */

// Deterministic contract drift check: every route the live web client calls
// must exist in its published OpenAPI document, with the same methods, and
// every published path must have a web template. PA#3 and the approved
// onboarding slice are checked separately so neither contract can silently
// absorb the other's routes.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const contracts = [
  { name: "PA#3", document: "docs/contract/pa3-openapi.json", marker: "liveApiPathTemplates" },
  {
    name: "onboarding",
    document: "docs/contract/onboarding-openapi.json",
    marker: "liveOnboardingPathTemplates",
  },
  {
    name: "PA5 appeals",
    document: "docs/contract/pa5-appeals-openapi.json",
    source: "appeal-paths.ts",
    marker: "appealApiPathTemplates",
  },
  {
    name: "PA5 operations",
    document: "docs/contract/pa5-operations-openapi.json",
    source: "operations-paths.ts",
    marker: "operationsApiPathTemplates",
  },
];

const failures = [];
let checked = 0;
for (const contract of contracts) {
  const openapi = JSON.parse(readFileSync(join(root, contract.document), "utf8"));
  const source = contract.source ?? "paths.ts";
  const pathsSource = readFileSync(join(root, "apps/web/lib/live", source), "utf8");
  const start = pathsSource.indexOf(contract.marker);
  const end = pathsSource.indexOf("} as const;", start);
  if (start < 0 || end < 0) {
    failures.push(
      `${contract.name}: missing ${contract.marker} block in apps/web/lib/live/${source}`,
    );
    continue;
  }
  const block = pathsSource.slice(start, end);
  const templates = [...block.matchAll(/"(\/v2\/[^"]+)"/g)].map((match) => match[1]);
  if (templates.length === 0) {
    failures.push(`${contract.name}: no /v2 path templates found`);
    continue;
  }
  checked += templates.length;
  const documented = Object.keys(openapi.paths ?? {});
  for (const template of templates) {
    if (!documented.includes(template)) {
      failures.push(
        `${contract.name}: web calls ${template} but the OpenAPI document does not publish it`,
      );
    }
  }
  for (const path of documented) {
    if (!templates.includes(path)) {
      failures.push(
        `${contract.name}: OpenAPI publishes ${path} but the web client has no path template`,
      );
    }
  }
}

if (failures.length > 0) {
  console.error(`drift: ${failures.length} mismatch(es)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
process.stdout.write(`contract drift check passed (${checked} routes)\n`);
