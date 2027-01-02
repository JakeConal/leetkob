import process from "node:process";
import { URL } from "node:url";

export { chromium } from "playwright";
export { expect } from "playwright/test";

// One production Next server can serve all eight suites. Keep focused runs compatible.
export function fixtureOrigin(legacyVariable = "TA_PUBLISH_TEST_ORIGIN") {
  const url = new URL(
    process.env.BROWSER_TEST_ORIGIN ?? process.env[legacyVariable] ?? "http://127.0.0.1:31061",
  );
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.href !== url.origin + "/") {
    throw new Error(
      "Browser fixtures require a bare http://127.0.0.1 origin with an optional port.",
    );
  }
  return url;
}
