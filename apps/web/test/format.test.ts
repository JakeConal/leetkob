import assert from "node:assert/strict";
import test from "node:test";

import { formatLocalTimestamp, formatRelativeTime, formatTimestamp } from "../lib/format.js";

const anchor = Date.parse("2027-01-01T00:00:00.000Z");

test("UTC timestamps stay stable for audit text", () => {
  assert.equal(formatTimestamp("2027-01-01T03:46:00.000Z"), "1 Jan 2027, 03:46 UTC");
  assert.equal(formatTimestamp("not-a-date"), "not-a-date");
});

test("local timestamps carry the reader's UTC offset", () => {
  const formatted = formatLocalTimestamp("2027-01-01T03:46:00.000Z");
  assert.match(formatted, /1 Jan 2027/);
  assert.match(formatted, /(GMT|UTC)/);
});

test("relative schedule hints are concise and bounded", () => {
  assert.equal(formatRelativeTime("2027-01-04T00:00:00.000Z", anchor), "in 3 days");
  assert.equal(formatRelativeTime("2027-01-01T06:00:00.000Z", anchor), "in 6 hr");
  assert.equal(formatRelativeTime("2026-12-31T22:00:00.000Z", anchor), "2 hr ago");
  assert.equal(formatRelativeTime("2027-01-01T00:00:30.000Z", anchor), "in less than a minute");
  assert.equal(formatRelativeTime("2027-01-02T00:00:00.000Z", anchor), "in 1 day");
  assert.equal(formatRelativeTime("not-a-date", anchor), "");
});
