import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

import { WorkspaceFrame } from "../components/app-shell.js";
import { AccountControls, WorkspaceNavView } from "../components/ui/workspace-chrome.js";
import type { Role } from "../lib/live/roles.js";
import {
  currentWorkspaceDestination as current,
  workspaceDestinations,
} from "../lib/live/workspace-navigation.js";

const roleCases: readonly { role: Role | undefined; hrefs: readonly string[] }[] = [
  { role: undefined, hrefs: ["/labs", "/live/classes"] },
  { role: "student", hrefs: ["/live/dashboard", "/labs", "/live/classes"] },
  { role: "ta", hrefs: ["/live/dashboard", "/live/classes", "/publication"] },
  {
    role: "admin",
    hrefs: ["/live/dashboard", "/labs", "/live/classes", "/publication", "/admin/classes"],
  },
];

test("each role retains the exact permitted workspace destinations and order", () => {
  for (const { role, hrefs } of roleCases) {
    assert.deepEqual(
      workspaceDestinations(role).map(({ href }) => href),
      hrefs,
    );
    for (const href of hrefs) assert.deepEqual(current(href, role), { href, current: "page" });
  }
});

test("class and lab deep links indicate a section, not the destination page", () => {
  for (const { role } of roleCases) {
    for (const path of ["/live/classes/class-a", "/live/classes/class-a/labs/new"]) {
      assert.deepEqual(current(path, role), { href: "/live/classes", current: "location" });
    }
    for (const path of [
      "/live/labs/lab-a",
      "/live/labs/lab-a/reviews",
      "/live/labs/lab-a/result",
      "/live/submissions/submission-a",
    ]) {
      assert.deepEqual(current(path, role), {
        href: role === "ta" ? "/live/classes" : "/labs",
        current: "location",
      });
    }
  }
});

test("unrelated paths and role transitions cannot select a removed destination", () => {
  for (const { role } of roleCases) {
    for (const path of [
      "/",
      "/live/operations",
      "/not-found",
      "/labs-other",
      "/live/classes-other",
    ]) {
      assert.equal(current(path, role), undefined);
    }
  }
  assert.deepEqual(current("/publication/", "ta"), { href: "/publication", current: "page" });
  assert.equal(current("/publication", "student"), undefined);
  assert.equal(current("/admin/classes", "ta"), undefined);
  assert.equal(current("/live/dashboard", undefined), undefined);
});

test("rendered navigation exposes the same ordered native links and one current location", () => {
  for (const { role, hrefs } of roleCases) {
    const html = render(h(WorkspaceNavView, { role, pathname: "/live/labs/lab-a" }));
    assert.match(html, /<nav[^>]*aria-label="Workspace"/);
    assert.match(html, /<ul[^>]*role="list"/);
    assert.deepEqual(
      [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]),
      hrefs,
    );
    assert.equal([...html.matchAll(/aria-current="location"/g)].length, 1);
    assert.doesNotMatch(html, /aria-current="page"/);
  }
});

const user = { displayName: "Synthetic Teaching Assistant with a long name", role: "ta" } as const;

test("account controls retain full identity and native sign-out when available", () => {
  const html = render(h(AccountControls, { user, canSignOut: true, onSignOut() {} }));
  assert.match(html, /role="group" aria-label="Account"/);
  assert.match(html, /title="Synthetic Teaching Assistant with a long name"/);
  assert.match(html, /href="\/live\/dashboard"/);
  assert.match(html, /Teaching assistant/);
  assert.match(html, /<button[^>]*type="button"[^>]*>Sign out<\/button>/);
  assert.doesNotMatch(html, /aria-haspopup|role="menu"/);
});

test("guest and missing-CSRF account states provide sign-in recovery only", () => {
  const guest = render(h(AccountControls, { user: undefined, canSignOut: false }));
  assert.match(guest, /href="\/live"/);
  assert.match(guest, /Sign in/);
  assert.doesNotMatch(guest, /Sign out|Synthetic|\/live\/dashboard/);
  const recovery = render(h(AccountControls, { user, canSignOut: false }));
  assert.match(recovery, /href="\/live"[^>]*>Sign in again<\/a>/);
  assert.doesNotMatch(recovery, /<button|Sign out/);
});

test("workspace frame keeps skip target, navigation and content in reading order", () => {
  const html = render(
    h(WorkspaceFrame, {
      account: h(AccountControls, { user, canSignOut: true }),
      navigation: h(WorkspaceNavView, { role: "ta", pathname: "/publication" }),
      children: h("h1", null, "Release results"),
      rail: h("p", null, "Supporting details"),
    }),
  );
  assert.match(html, /href="#main-content">Skip to content<\/a>/);
  assert.match(html, /<main[^>]*id="main-content"[^>]*tabindex="-1"/);
  assert.ok(html.indexOf("<header") < html.indexOf("<nav"));
  assert.ok(html.indexOf("<nav") < html.indexOf("<main"));
  assert.ok(html.indexOf("<h1") < html.indexOf("<aside"));
  assert.ok(html.indexOf("<aside") < html.indexOf("<footer"));
  assert.equal([...html.matchAll(/aria-current="page"/g)].length, 1);
});
