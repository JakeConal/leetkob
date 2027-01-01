import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

import { RecoveryPanel, PageLoading } from "../components/ui/recovery.js";
import {
  isReadAccessError,
  LiveNotFound,
  LiveReadError,
  NotFoundRecovery,
} from "../components/live/live-status.js";
import { RoleGateView } from "../components/live/role-gate.js";
import { OnboardingLinkRecovery } from "../components/live/onboarding.js";
import { ApiConnectionError, ApiProblem, ContractError } from "../lib/live/api.js";
import { roleDestinations } from "../lib/live/roles.js";
import type { Role } from "../lib/live/roles.js";

function problem(status: number, retryAfter?: number) {
  return new ApiProblem({
    type: "https://leetkob.example/problems/synthetic",
    title: "Request failed",
    status,
    detail: "Synthetic private record detail",
    instance: "/synthetic/private-record",
    ...(retryAfter === undefined ? {} : { retryAfter }),
  });
}

const readError = (error: unknown, pending = false) =>
  render(h(LiveReadError, { title: "Labs unavailable", error, retry: () => {}, pending }));

test("missing verification and invitation links offer only their safe recovery destination", () => {
  const verify = render(h(OnboardingLinkRecovery, { kind: "verification" }));
  const invite = render(h(OnboardingLinkRecovery, { kind: "invitation" }));
  assert.match(verify, /<h1[^>]*>Verification link<\/h1>/);
  assert.match(verify, /href="\/onboarding\/register">Start registration/);
  assert.match(invite, /<h1[^>]*>Invitation link<\/h1>/);
  assert.match(invite, /href="\/live">Sign in/);
  for (const html of [verify, invite]) assert.doesNotMatch(html, /<button|<input|<form|#token=/);
});

test("recovery regions have unique accessible names and preserve heading hierarchy", () => {
  const html = render(
    h(
      "main",
      null,
      h(RecoveryPanel, { title: "One", detail: "<private>", headingLevel: 2 }),
      h(RecoveryPanel, { title: "Two", detail: "Another step", headingLevel: 3, announce: true }),
    ),
  );
  const ids = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  assert.ok(html.includes(`<h2 id="${ids[0]}">One</h2>`));
  assert.ok(html.includes(`<h3 id="${ids[1]}">Two</h3>`));
  assert.match(html, /&lt;private&gt;/);
  assert.match(html, /role="alert"[^>]*>Another step/);
  assert.doesNotMatch(html, /<button|<a\b|<private>/);
});

test("initial loading is status text with non-semantic skeleton and no record or controls", () => {
  const html = render(h(PageLoading, { children: "Loading your workspace." }));
  assert.match(html, /role="status"[^>]*>Loading your workspace\./);
  assert.match(html, /class="lk-loading-skeleton" aria-hidden="true"/);
  assert.doesNotMatch(html, /<button|<a\b|<table|<input|grade|student/i);
});

test("public, workspace and protected 404 name the same generic state but offer correct destinations", () => {
  const site = render(h(NotFoundRecovery, { scope: "site" }));
  const workspace = render(h(NotFoundRecovery, { scope: "workspace" }));
  const hidden = render(h(LiveNotFound));
  for (const html of [site, workspace, hidden]) {
    assert.match(html, /<h1[^>]*>Not found<\/h1>/);
    assert.match(html, /Error 404/);
    assert.doesNotMatch(html, /<button|private-record|\bgrade\b/);
  }
  assert.match(site, /href="\/">Back to home/);
  assert.match(workspace, /href="\/live">Open your account/);
  assert.match(hidden, /href="\/live">Return to sign in/);
});

test("access failures conceal resource detail and never offer a retry for unauthorized reads", () => {
  for (const status of [401, 403, 404]) {
    const error = problem(status);
    assert.ok(isReadAccessError(error));
    const html = readError(error);
    assert.match(html, /href="\/live"/);
    assert.doesNotMatch(html, /Synthetic private record detail|private-record|<button|Retry/);
  }
  assert.match(readError(problem(401)), /Sign in again/);
  assert.match(readError(problem(403)), /Access denied/);
  assert.match(readError(problem(404)), /Not found/);
  assert.equal(isReadAccessError(problem(503)), false);
  assert.equal(isReadAccessError(new ApiConnectionError()), false);
});

test("retry is opt-in, is a native read action, and preserves contract and rate-limit feedback", () => {
  const connection = readError(new ApiConnectionError());
  assert.match(connection, /role="alert"/);
  assert.match(connection, /Could not reach the API/);
  assert.match(connection, /<button[^>]*type="button"[^>]*>Retry<\/button>/);
  assert.doesNotMatch(connection, /disabled|Publish|Submit/);
  assert.match(readError(new ContractError()), /did not match the contract/);
  assert.match(readError(problem(429, 15)), /Try again in 15 seconds/);
  const pending = readError(problem(503), true);
  assert.match(pending, /<button[^>]*disabled[^>]*aria-busy="true"[^>]*>/);
  assert.match(pending, /Retrying/);
  assert.doesNotMatch(
    render(h(LiveReadError, { title: "Read failed", error: problem(503) })),
    /<button/,
  );
});

const protectedChild = h("button", null, "Private publish control");
const gateProps = { allow: ["ta"] as const, title: "Review queue", children: protectedChild };

test("loading, sign-out and read error gates never render protected children", () => {
  const loading = render(
    h(RoleGateView, { ...gateProps, state: { kind: "loading", message: "Checking access." } }),
  );
  const signedOut = render(h(RoleGateView, { ...gateProps, state: { kind: "signed-out" } }));
  const failed = render(
    h(RoleGateView, {
      ...gateProps,
      state: { kind: "error", error: problem(403), retry: () => {}, pending: false },
    }),
  );
  for (const html of [loading, signedOut, failed]) {
    assert.doesNotMatch(html, /Private publish control|Synthetic private record detail/);
  }
  assert.match(loading, /role="status"/);
  assert.match(signedOut, /Session ended/);
  assert.match(failed, /Access denied/);
});

test("each wrong role sees only its legitimate destination; allowed roles render children", () => {
  const roles: Role[] = ["student", "ta", "admin"];
  for (const role of roles) {
    const wrong = render(
      h(RoleGateView, {
        ...gateProps,
        allow: roles.filter((candidate) => candidate !== role),
        state: { kind: "role", role },
      }),
    );
    assert.doesNotMatch(wrong, /Private publish control|<button/);
    assert.ok(wrong.includes(`href="${roleDestinations[role].href}"`));
    assert.ok(wrong.includes(roleDestinations[role].action));
    const allowed = render(
      h(RoleGateView, {
        ...gateProps,
        allow: [role],
        state: { kind: "role", role },
      }),
    );
    assert.equal(allowed, "<button>Private publish control</button>");
  }
});
