import assert from "node:assert/strict";
import test from "node:test";

import type { LabSummary } from "../lib/api-types.js";
import { filterLabs, labAvailability } from "../lib/lab-catalog.js";
import { getSession, resetProtectedStateForTests, startSession } from "../lib/protected-state.js";
import { fetchClassLabs } from "../lib/session-client.js";

const lab: LabSummary = {
  id: "11111111-1111-4111-8111-111111111111",
  classId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  title: "Array sum",
  opensAt: "2026-11-27T08:00:00.000Z",
  deadline: "2026-11-27T09:00:00.000Z",
  revision: 1,
};

test("catalog availability includes opening time and excludes the deadline", () => {
  const opens = Date.parse(lab.opensAt);
  const deadline = Date.parse(lab.deadline);
  assert.equal(labAvailability(lab, opens - 1), "Upcoming");
  assert.equal(labAvailability(lab, opens), "Open");
  assert.equal(labAvailability(lab, deadline - 1), "Open");
  assert.equal(labAvailability(lab, deadline), "Closed");
});

test("search and availability intersect without changing the original lab set", () => {
  const closed = { ...lab, id: "closed", title: "Binary search", deadline: lab.opensAt };
  const labs = [lab, closed];
  const now = Date.parse(lab.opensAt);
  assert.deepEqual(filterLabs(labs, " ARRAY ", "Open", now), [lab]);
  assert.deepEqual(filterLabs(labs, "Binary", "Open", now), []);
  assert.deepEqual(filterLabs(labs, "closed", "All labs", now), [closed]);
  assert.deepEqual(labs, [lab, closed]);
});

test("catalog fetch preserves pagination and drops undocumented private fields", async () => {
  let requestedUrl = "";
  const page = await fetchClassLabs(lab.classId, {
    cursor: "next page&cursor",
    fetcher: async (input, init) => {
      requestedUrl = String(input);
      assert.equal(init?.cache, "no-store");
      assert.equal(new Headers(init?.headers).has("X-CSRF-Token"), false);
      return Response.json({
        items: [{ ...lab, source: "private", findings: ["private"] }],
        nextCursor: "second-page",
      });
    },
  });
  const url = new URL(requestedUrl, "http://localhost");
  assert.equal(url.pathname, `/v2/classes/${lab.classId}/labs`);
  assert.equal(url.searchParams.get("cursor"), "next page&cursor");
  assert.equal(url.searchParams.get("limit"), "100");
  assert.deepEqual(page, { items: [lab], nextCursor: "second-page" });
});

test("an expired catalog session clears the in-memory identity", async () => {
  resetProtectedStateForTests();
  startSession({
    user: { id: "catalog-student", displayName: "Student", role: "student" },
    csrfToken: "test-only-proof",
    expiresAt: "2026-11-28T00:00:00.000Z",
  });
  await assert.rejects(
    fetchClassLabs(lab.classId, {
      fetcher: async () =>
        Response.json({ title: "Sign in required", status: 401 }, { status: 401 }),
    }),
  );
  assert.equal(getSession(), null);
  resetProtectedStateForTests();
});
