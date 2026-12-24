import assert from "node:assert/strict";
import console from "node:console";
import { once } from "node:events";
import { expect } from "playwright/test";
import { signIn } from "./flow.mjs";

const prefix = "6f0c1a10-7b21-4a11-8c11-";
const a = prefix + "aaaaaaaaaaaa";
const b = prefix + "bbbbbbbbbbbb";

export async function openDemo(browser, origin, users, observer, compose, interactive) {
  const roster = [
    [prefix + "111111111111", "admin", [a, b]],
    [prefix + "222222222222", "ta", [a]],
    [prefix + "333333333333", "ta", [b]],
    [prefix + "444444444444", "student", [a]],
    [prefix + "555555555555", "student", [a]],
    [observer, "student", []],
  ];
  assert.equal(Object.keys(users).length, roster.length);
  const sessions = await Promise.all(
    roster.map(async ([id, role, visible]) => {
      const session = await signIn(browser, origin, users[id], "Asia/Ho_Chi_Minh");
      const { user, classes } = await session.get("/auth/me");
      assert.equal(session.id, id);
      assert.equal(user.id, id);
      assert.equal(user.role, role);
      assert.deepEqual(classes.map((c) => c.id).sort(), visible);
      await session.get("/operations/metrics", id === observer ? 200 : 403);
      if (id === observer) await session.page.goto("/live/operations");
      const name = id === observer ? "Alert history" : "Workspace overview";
      await expect(session.page.getByRole("heading", { name, exact: true })).toBeVisible();
      return session;
    }),
  );
  const counts = compose(
    "exec",
    "-T",
    "postgres",
    "psql",
    "-XAt",
    "-U",
    "leetkob_local",
    "-d",
    "leetkob_local",
    "-c",
    `SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM classes),
       (SELECT count(*) FROM memberships WHERE removed_at IS NULL),
       (SELECT count(*) FROM labs), (SELECT count(*) FROM submissions)`,
  );
  assert.equal(counts, "6|2|4|0|0", "Unexpected demo data");
  console.log(
    "PASS six independent logins, two classes, four memberships, observer-only metrics, zero labs and submissions",
  );
  if (interactive) {
    await sessions[1].page.bringToFront();
    console.log("TA A ready. Press Ctrl+C here to remove this temporary stack.");
    await once(browser, "disconnected");
  }
}
