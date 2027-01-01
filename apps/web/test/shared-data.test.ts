import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

import { CodeRegion, DataRegion, DataTable } from "../components/ui/data-region.js";
import { LoadMore } from "../components/ui/pagination.js";
import {
  EmptyState,
  LoadingState,
  Panel,
  RecordList,
  StatusCue,
} from "../components/ui/surfaces.js";
import type { StatusTone } from "../components/ui/surfaces.js";
import { nextTabIndex, TabList, TabPanel } from "../components/ui/tabs.js";

test("panels and record lists preserve native structure, context, and full record text", () => {
  const title = "Lab-" + "x".repeat(300);
  const markup = render(
    h(Panel, { as: "article", "aria-labelledby": "class-heading" }, [
      h("h2", { id: "class-heading", key: "heading" }, "Class labs"),
      h(
        RecordList,
        { "aria-label": "Available labs", key: "list" },
        h("li", null, h("a", { href: "/live/labs/lab-1" }, title)),
      ),
    ]),
  );
  assert.match(markup, /^<article\b[^>]*aria-labelledby="class-heading"/);
  assert.match(markup, /<ul\b[^>]*aria-label="Available labs"[^>]*role="list"/);
  assert.ok(markup.includes(`<li><a href="/live/labs/lab-1">${title}</a></li>`));
});

test("status tones do not replace assessment labels or automatically announce success", () => {
  const cases: readonly [StatusTone, string][] = [
    ["neutral", "Deadline pending"],
    ["ok", "Accepted by mail server"],
    ["warn", "Review required"],
    ["bad", "Wrong answer"],
    ["info", "Judging"],
  ];
  for (const [tone, label] of cases) {
    const markup = render(h(StatusCue, { tone }, label));
    assert.ok(markup.includes(`>${label}</span>`));
    assert.equal(markup.includes(`live-status--${tone}`), tone !== "neutral");
    assert.doesNotMatch(markup, /role="status"|aria-live=/);
  }
  const announced = render(h(StatusCue, { as: "p", tone: "ok", role: "status" }, "Saved"));
  assert.match(announced, /^<p\b[^>]*role="status"[^>]*>Saved<\/p>/);
});

test("loading and empty states expose different truthful messages without dummy records", () => {
  const empty = render(h(EmptyState, null, "No submissions yet."));
  const loading = render(h(LoadingState, null, "Loading submissions."));
  assert.match(empty, /class="live-empty"[^>]*>No submissions yet\./);
  assert.doesNotMatch(empty, /role="status"|aria-busy/);
  assert.match(loading, /class="live-loading"[^>]*role="status"[^>]*>Loading submissions\./);
  assert.doesNotMatch(loading, /No submissions|<table|<li>/);
});

test("bounded table retains native headers and all values, including zero and unknown", () => {
  const key = "constraint_" + "Y".repeat(256);
  const table = h(DataTable, { layout: "wide" }, [
    h("caption", { key: "caption" }, "Imported constraints"),
    h(
      "thead",
      { key: "head" },
      h(
        "tr",
        null,
        ["Constraint", "Deduction", "Usage"].map((label) =>
          h("th", { scope: "col", key: label }, label),
        ),
      ),
    ),
    h(
      "tbody",
      { key: "body" },
      h("tr", null, [
        h("th", { scope: "row", key: "rule" }, key),
        h("td", { key: "amount" }, "0.00"),
        h("td", { key: "usage" }, "Unknown"),
      ]),
    ),
  ]);
  const markup = render(
    h(DataRegion, { label: "Constraint preview", bounded: true, panel: true }, table),
  );
  assert.match(markup, /role="region" aria-label="Constraint preview" tabindex="0"/);
  assert.match(markup, /class="live-table-wrap live-panel lk-data-bounded"/);
  assert.match(markup, /<table role="table" class="live-table lk-table-wide">/);
  assert.match(markup, /<caption>Imported constraints<\/caption>/);
  assert.match(markup, /<th scope="col">Deduction<\/th>/);
  assert.ok(markup.includes(`<th scope="row">${key}</th><td>0.00</td><td>Unknown</td>`));
});

test("stacked tables preserve value labels and code regions escape supplied source", () => {
  const table = render(
    h(
      DataTable,
      null,
      h("tbody", null, h("tr", null, h("td", { "data-label": "Time (ms)" }, "0"))),
    ),
  );
  assert.match(table, /class="live-table live-table--stack"/);
  assert.match(table, /<td data-label="Time \(ms\)">0<\/td>/);
  const code = render(
    h(CodeRegion, { "aria-label": "Sample input", className: "code-block" }, "3\n  <tag> & 9\n"),
  );
  assert.match(code, /<pre\b[^>]*aria-label="Sample input"[^>]*tabindex="0"/);
  assert.ok(code.includes("3\n  &lt;tag&gt; &amp; 9\n"));
  assert.doesNotMatch(code, /<tag>/);
});

test("load-more actions remain non-submit and disabled during the actual request", () => {
  const options = { label: "Load older submissions", pendingLabel: "Loading older submissions…" };
  const ready = render(h(LoadMore, { ...options, pending: false }));
  assert.match(ready, /type="button"[^>]*>Load older submissions<\/button>/);
  assert.doesNotMatch(ready, /disabled=""|aria-busy=/);
  const pending = render(h(LoadMore, { ...options, pending: true, compact: true }));
  assert.match(pending, /disabled=""/);
  assert.match(pending, /aria-busy="true"/);
  assert.match(pending, /live-button-sm/);
  assert.match(pending, /Loading older submissions…<\/button>/);
  const blocked = render(h(LoadMore, { ...options, pending: false, disabled: true }));
  assert.match(blocked, /disabled=""/);
  assert.doesNotMatch(blocked, /aria-busy="true"/);
});

test("tab navigation wraps, handles endpoints, and leaves ordinary keys alone", () => {
  assert.equal(nextTabIndex("ArrowLeft", 0, 4), 3);
  assert.equal(nextTabIndex("ArrowRight", 3, 4), 0);
  assert.equal(nextTabIndex("Home", 2, 4), 0);
  assert.equal(nextTabIndex("End", 0, 3), 2);
  assert.equal(nextTabIndex("ArrowRight", 0, 1), 0);
  assert.equal(nextTabIndex("Tab", 0, 4), null);
  assert.equal(nextTabIndex("ArrowRight", 0, 0), null);
});

test("controlled tabs expose one selected tab, linked panels, and no extra staff destinations", () => {
  const tabs = [
    { id: "description", label: "Description" },
    { id: "samples", label: "Sample tests" },
  ];
  const markup = render(
    h(TabList, {
      prefix: "problem",
      tabs,
      active: 1,
      onSelect: () => {},
      "aria-label": "Problem sections",
    }),
  );
  assert.match(markup, /role="tablist"/);
  assert.match(
    markup,
    /id="problem-tab-description" aria-controls="problem-panel-description" aria-selected="false" tabindex="-1"/,
  );
  assert.match(
    markup,
    /id="problem-tab-samples" aria-controls="problem-panel-samples" aria-selected="true" tabindex="0"/,
  );
  assert.equal(markup.match(/aria-selected="true"/g)?.length, 1);
  assert.doesNotMatch(markup, /Submissions/);
  const visible = render(
    h(TabPanel, { prefix: "problem", tab: "samples", selected: true }, "Sample values"),
  );
  const hidden = render(
    h(TabPanel, { prefix: "problem", tab: "description", selected: false }, "Statement"),
  );
  assert.match(
    visible,
    /id="problem-panel-samples" aria-labelledby="problem-tab-samples" tabindex="0"/,
  );
  assert.doesNotMatch(visible, /hidden=""/);
  assert.match(
    hidden,
    /id="problem-panel-description" aria-labelledby="problem-tab-description" hidden="" tabindex="0"/,
  );
});
