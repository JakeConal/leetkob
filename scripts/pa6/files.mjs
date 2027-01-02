// Copy a fixed set of public files. Never mix the pack with the private login handoff.
import console from "node:console";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { URL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "leetkob-pa6-files-"));
function copy(source, name) {
  copyFileSync(new URL(source, import.meta.url), join(dir, name));
}
try {
  writeFileSync(
    join(dir, "statement.txt"),
    "Read n followed by n integers. Use merge sort to print the integers in ascending order, separated by spaces. Keep duplicates. Do not call std::sort.\n",
  );
  copy("../../apps/web/public/constraint-file-example.json", "constraints.json");
  copy("../../apps/web/public/test-file-example.json", "tests.json");
  for (const name of [
    "merge.cpp",
    "sort.cpp",
    "wrong.cpp",
    "compile-error.cpp",
    "injection.cpp",
    "own-sort.cpp",
    "d1-constraints.json",
  ])
    copy("../e2e/fixtures/" + name, name);
  console.log(dir);
} catch (error) {
  rmSync(dir, { recursive: true, force: true });
  throw error;
}
