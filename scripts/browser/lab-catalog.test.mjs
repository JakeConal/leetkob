/* global document, window */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { URL } from "node:url";
import { chromium, expect, fixtureOrigin } from "./fixture.mjs";

const origin = fixtureOrigin();
const classA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const classB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const title = "Dynamic programming " + "LongUnbrokenTitle".repeat(8);
const classes = [
  { id: classA, name: "Algorithms and problem solving" },
  { id: classB, name: "Advanced data structures" },
];
const lab = {
  id: "11111111-1111-4111-8111-111111111111",
  classId: classA,
  title,
  opensAt: "2026-12-01T00:00:00Z",
  deadline: "2026-12-03T00:00:00Z",
  revision: 7,
};
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

test("catalog preserves continuation, filters and class-specific TA actions at narrow widths", async (t) => {
  const context = await browser.newContext({
    baseURL: origin.origin,
    viewport: { width: 320, height: 850 },
  });
  t.after(() => context.close());
  await context.clock.setFixedTime(new Date("2026-12-02T11:00:00Z"));
  await context.addInitScript(() =>
    window.sessionStorage.setItem("leetkob.live.csrf", "synthetic-ui-csrf"),
  );
  const reads = [];
  const writes = [];
  await context.route("**/v2/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") {
      writes.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === "/v2/auth/me")
      return route.fulfill({
        json: { user: { id: "synthetic-ta", displayName: "Synthetic TA", role: "ta" }, classes },
      });
    if (url.pathname === `/v2/classes/${classA}/labs`) {
      const cursor = url.searchParams.get("cursor");
      reads.push(cursor);
      return route.fulfill({
        json: cursor
          ? { items: [lab], nextCursor: null }
          : { items: [], nextCursor: "page two & more" },
      });
    }
    if (url.pathname === `/v2/classes/${classB}/labs`)
      return route.fulfill({ json: { items: [], nextCursor: null } });
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto("/labs");
  const main = page.getByRole("main");
  const choose = main.getByRole("combobox", { name: "Filter by class" });
  const search = main.getByRole("searchbox", { name: "Search labs" });
  await expect(main.getByRole("heading", { name: "No labs loaded yet." })).toBeVisible();
  await expect(main.getByRole("heading", { name: "No labs in this class yet." })).toHaveCount(0);
  await choose.focus();
  await page.keyboard.press("Tab");
  await expect(search).toBeFocused();
  await main.getByRole("button", { name: "Load more labs" }).click();
  const table = main.getByRole("table", { name: "Class labs" });
  const link = table.getByRole("link", { name: title });
  await expect(link).toBeVisible();
  await expect(table.locator('[data-label="Revision"]')).toHaveText("7");
  await expect(table.locator('[data-label="Availability"]')).toHaveText("Open");
  await expect(table.locator('[data-label="Deadline"] time')).toHaveAttribute(
    "datetime",
    lab.deadline,
  );
  await expect(main.getByRole("button", { name: "Load more labs" })).toHaveCount(0);
  assert.ok(reads.includes("page two & more"));
  await search.fill("no match");
  await expect(main.getByText("0 of 1 loaded labs match", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toBeFocused();
  await expect(link).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  assert.equal(overflow, false);
  assert.ok((await link.boundingBox()).height >= 44);
  await choose.selectOption(classB);
  await expect(main.getByRole("heading", { name: "No labs in this class yet." })).toBeVisible();
  await expect(main.getByRole("link", { name: "Create lab" })).toHaveAttribute(
    "href",
    `/live/classes/${classB}/labs/new`,
  );
  await expect(link).toHaveCount(0);
  assert.deepEqual(writes, []);
});
