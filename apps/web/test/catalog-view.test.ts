import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LabCatalogGuest, LabCatalogView } from "../components/lab-catalog-view";
import type { ComponentProps } from "react";

const now = Date.parse("2026-12-02T11:00:00Z");
const classId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const classes = [{ id: classId, name: "Algorithms & data structures" }];
const lab = {
  id: "first",
  classId,
  title: "Array sum",
  opensAt: "2026-12-01T00:00:00Z",
  deadline: "2026-12-03T00:00:00Z",
  revision: 7,
};
const closed = { ...lab, id: "second", title: "Binary search", deadline: "2026-12-02T00:00:00Z" };
const ready = {
  kind: "ready" as const,
  items: [lab, closed],
  hasMore: true,
  morePending: false,
  moreError: false,
  refreshPending: false,
  refreshError: false,
};
function render(overrides: Partial<ComponentProps<typeof LabCatalogView>> = {}) {
  const noop = () => {};
  return renderToStaticMarkup(
    createElement(LabCatalogView, {
      role: "student",
      classes,
      classId,
      search: "",
      availability: "All labs",
      now,
      read: ready,
      onClassChange: noop,
      onSearchChange: noop,
      onAvailabilityChange: noop,
      onRetry: noop,
      onLoadMore: noop,
      ...overrides,
    }),
  );
}

test("catalog presents class before search, loaded records and all four labelled fields", () => {
  const markup = render();
  assert.ok(markup.indexOf('id="catalog-class"') < markup.indexOf('id="catalog-search"'));
  assert.match(markup, /Algorithms &amp; data structures/);
  assert.match(markup, /2 labs loaded/);
  for (const field of ["Lab", "Availability", "Deadline", "Revision"])
    assert.ok(markup.includes(`data-label="${field}"`));
  assert.match(markup, /href="\/live\/labs\/first"/);
  assert.match(markup, /dateTime="2026-12-03T00:00:00Z"/);
  assert.match(markup, /data-label="Revision">7</);
});

test("catalog counts matching loaded records rather than claiming a server-wide result", () => {
  const markup = render({ search: "ARRAY", availability: "Open" });
  assert.match(markup, /1 of 2 loaded labs match/);
  assert.match(markup, /Array sum/);
  assert.doesNotMatch(markup, /Binary search/);
  assert.match(markup, /Clear filters/);
  assert.match(markup, /Load more labs/);
});

test("zero records with a continuation are not proof of an empty class", () => {
  const firstPage = render({ read: { ...ready, items: [] } });
  assert.match(firstPage, /No labs loaded yet/);
  assert.match(firstPage, /Load more labs/);
  assert.doesNotMatch(firstPage, /No labs in this class yet/);
  const exhausted = render({ read: { ...ready, items: [], hasMore: false }, role: "ta" });
  assert.match(exhausted, /No labs in this class yet/);
  assert.doesNotMatch(exhausted, /Load more labs/);
});

test("catalog role actions preserve teaching and read-only boundaries", () => {
  assert.match(render({ role: "ta" }), new RegExp(`/live/classes/${classId}/labs/new`));
  for (const role of ["student", "admin"] as const)
    assert.doesNotMatch(render({ role }), /Create lab/);
  const noClass = render({ role: "ta", classes: [], classId: "" });
  assert.match(noClass, /No classes available/);
  assert.doesNotMatch(noClass, /Create lab|catalog-class|Array sum/);
  const guest = renderToStaticMarkup(createElement(LabCatalogGuest));
  assert.match(guest, /Sign in to browse your labs/);
  assert.doesNotMatch(guest, /Create lab|catalog-class|Array sum/);
});

test("initial loading and failure do not render fabricated records", () => {
  const loading = render({ read: { kind: "loading" } });
  assert.match(loading, /Loading your labs/);
  assert.doesNotMatch(loading, /Array sum|No labs in this class/);
  const error = render({
    read: { kind: "error", error: new Error("Synthetic read failed"), pending: false },
  });
  assert.match(error, /Labs unavailable/);
  assert.match(error, /Retry/);
  assert.doesNotMatch(error, /Array sum|Load more labs/);
});

test("transient page and refresh failures retain loaded records and honest recovery", () => {
  const page = render({ read: { ...ready, moreError: true } });
  assert.match(page, /Array sum/);
  assert.match(page, /Could not load the next page/);
  const refresh = render({ read: { ...ready, refreshError: true } });
  assert.match(refresh, /Array sum/);
  assert.match(refresh, /Showing the last loaded records/);
  assert.match(refresh, /Retry/);
});
