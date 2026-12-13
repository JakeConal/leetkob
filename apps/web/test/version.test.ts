import assert from "node:assert/strict";
import test from "node:test";

import { GET } from "../app/version/route.js";

test("version exposes only a full revision and never caches the answer", async () => {
  const previous = process.env["LEETKOB_COMMIT"];
  try {
    const commit = "34567890abcdef1234567890abcdef1234567890";
    for (const value of [commit, "main", "", "d495ad3", commit + "extra"]) {
      process.env["LEETKOB_COMMIT"] = value;
      const response = GET();
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(await response.json(), { commit: value === commit ? commit : null });
    }
  } finally {
    if (previous === undefined) delete process.env["LEETKOB_COMMIT"];
    else process.env["LEETKOB_COMMIT"] = previous;
  }
});
