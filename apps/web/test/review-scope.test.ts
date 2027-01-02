import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { Finding } from "../lib/live/api.js";
import { reviewScope, ReviewSummary } from "../components/live/review-scope.js";

function finding(
  id: string,
  checkerVerdict: Finding["checkerVerdict"],
  requiredReview: boolean,
): Finding {
  return {
    id,
    checkerVerdict,
    requiredReview,
    labId: "lab",
    submissionId: "sub",
    constraintId: id,
    constraintRevision: 1,
    source: "",
    deduction: 3,
    evidence: [],
  };
}

test("the default queue keeps server-selected passes and every violation and unsure", () => {
  const rows = [
    finding("optional", "pass", false),
    finding("violation", "violation", true),
    finding("unsure", "unsure", true),
    finding("sample", "pass", true),
  ];
  const scope = reviewScope(rows, false);
  assert.deepEqual(
    scope.visible.map((f) => f.id),
    ["violation", "unsure", "sample"],
  );
  assert.equal(scope.sampled, 1);
  assert.equal(scope.passes, 2);
  assert.equal(scope.pending, 3);
  assert.deepEqual(reviewScope(rows, true).visible, rows);
});

test("loaded counts never imply the whole lab is ready when a later page is pending", () => {
  const scope = reviewScope([finding("optional", "pass", false)], false);
  const html = renderToStaticMarkup(
    createElement(ReviewSummary, { scope, hasMore: true, reviewPending: 2 }),
  );
  assert.match(html, /loaded/i);
  assert.match(html, /Load more/);
  assert.doesNotMatch(html, /Ready to publish/);
  assert.equal(scope.visible.length, 0);
});

test("a saved decision keeps the original sample visible without counting it as pending", () => {
  const saved = {
    ...finding("sample", "pass", true),
    decision: { verdict: "pass" as const, reason: "Confirmed" },
  };
  const scope = reviewScope([saved], false);
  assert.equal(scope.pending, 0);
  assert.equal(scope.sampled, 1);
  assert.deepEqual(scope.visible, [saved]);
});
