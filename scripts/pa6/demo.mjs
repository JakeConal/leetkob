import assert from "node:assert/strict";
import console from "node:console";
import { expect } from "playwright/test";
import { consoleChecks, roster } from "./check-browser.mjs";
import { signIn } from "./flow.mjs";

export async function openDemo(browser, origin, users, observer, compose, interactive, worker) {
  const actors = roster(false);
  assert.equal(actors.observer.id, observer);
  assert.equal(Object.keys(users).length, Object.keys(actors).length);
  const pages = {};
  await Promise.all(
    Object.entries(actors).map(async ([name, { id, role, classes: visible }]) => {
      const session = await signIn(browser, origin, users[id], "Asia/Ho_Chi_Minh");
      const { user, classes } = await session.get("/auth/me");
      assert.equal(session.id, id);
      assert.equal(user.id, id);
      assert.equal(user.role, role);
      assert.deepEqual(classes.map((c) => c.id).sort(), visible);
      await session.get("/operations/metrics", id === observer ? 200 : 403);
      if (id === observer) await session.page.goto("/live/operations");
      const heading = id === observer ? "Alert history" : "Workspace overview";
      await expect(session.page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      pages[name] = session.page;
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
    await pages.ta.bringToFront();
    console.log("TA A ready. Press Ctrl+C here to remove this temporary stack.");
    await consoleChecks(browser, origin, pages, actors, worker);
  }
}
