// Operator only. No deployment credentials, URLs or session files as input.
import console from "node:console";
import process from "node:process";
import { chromium } from "playwright";
import { CheckError } from "./api-checks.mjs";
import { checkIdentity, consoleChecks, roster } from "./check-browser.mjs";
import { pa5Release, preflight } from "./preflight.mjs";

async function liveDemo() {
  if (process.argv.length !== 2 || !process.stdin.isTTY)
    throw new CheckError("Run npm run demo:pa6:live in an interactive terminal without arguments.");
  const { ok, expected, origin } = await preflight([]);
  if (!ok || expected === pa5Release)
    throw new CheckError(
      "Run npm run preflight:pa6 on a clean, pushed PA6 checkout matching the deployment.",
    );
  console.log("PA6", origin, expected);
  console.log(
    "Sign in privately in Chromium before sharing your screen. Never enter credentials here.",
  );
  const browser = await chromium.launch({ headless: false });
  try {
    const actors = roster(true);
    const labels = {
      ta: "TA A · Walkthrough",
      other: "TA B · Load Test",
      first: "SV A1 · Walkthrough 01",
      second: "SV A2 · Walkthrough 02",
      admin: "Admin",
      observer: "Observer",
    };
    const pages = {};
    for (const [name, actor] of Object.entries(actors)) {
      console.log("Sign in now → " + labels[name]);
      const context = await browser.newContext({ baseURL: origin, timezoneId: "Asia/Ho_Chi_Minh" });
      const page = await context.newPage();
      pages[name] = page;
      await page.goto("/live");
      await page.waitForURL(origin + "/live/dashboard", { timeout: 180000 });
      await checkIdentity(page, origin, actor);
      if (name === "observer") await page.goto("/live/operations");
    }
    await pages.ta.bringToFront();
    console.log("Ready. Create the demo lab now in TA A.");
    await consoleChecks(browser, origin, pages, actors);
  } finally {
    await browser.close();
  }
}

try {
  await liveDemo();
} catch (error) {
  console.error(
    error instanceof CheckError
      ? error.message
      : "Demo stopped. Verify the checkout, browser and sign-in.",
  );
  process.exitCode = 1;
}
