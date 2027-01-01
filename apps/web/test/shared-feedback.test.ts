import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

import { Feedback } from "../components/ui/feedback.js";
import { InlineConfirmation } from "../components/ui/inline-confirmation.js";
import { PublishGate } from "../components/live/publish-control.js";
import { LiveError } from "../components/live/live-status.js";
import { ApiProblem } from "../lib/live/api.js";
import { livePublicationGate } from "../lib/live/view-rules.js";

const gate = livePublicationGate({
  deadlinePassed: true,
  processingPending: false,
  reviewPending: 0,
});

test("feedback tone and announcement urgency are independent", () => {
  const neutral = render(h(Feedback, { tone: "warning", children: "Outcome unknown." }));
  assert.match(neutral, /data-tone="warning"/);
  assert.doesNotMatch(neutral, /role="(?:alert|status)"/);
  const progress = render(h(Feedback, { tone: "info", announce: "polite", children: "Checking." }));
  assert.match(progress, /data-tone="info" role="status"/);
  assert.doesNotMatch(progress, /success/);
  const failure = render(h(Feedback, { tone: "error", announce: "assertive", children: "Retry." }));
  assert.match(failure, /data-tone="error" role="alert"/);
});

test("the persistent block preserves caller content and IDs", () => {
  const html = render(
    h(Feedback, {
      as: "div",
      tone: "error",
      id: "read-error",
      children: h("p", null, "Try again in 15 seconds."),
    }),
  );
  assert.match(html, /^<div[^>]*id="read-error"/);
  assert.match(html, /<p>Try again in 15 seconds.<\/p>/);
});

test("the common API error preserves the sign-in recovery link", () => {
  const html = render(
    h(LiveError, {
      error: new ApiProblem({
        type: "https://leetkob.example/problems/unauthenticated",
        title: "Sign in required",
        status: 401,
        detail: "Your session expired.",
        instance: "/v2/auth/me",
      }),
    }),
  );
  assert.match(html, /role="alert"/);
  assert.match(html, /Your session expired/);
  assert.match(html, /href="\/live">Sign in<\/a>/);
});

test("confirmation has connected name and description and safe action order", () => {
  const html = render(
    h(InlineConfirmation, {
      title: "Confirm action",
      confirmLabel: "Release",
      pendingLabel: "Releasing",
      children: "This cannot be undone.",
    }),
  );
  const heading = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
  const description = /aria-describedby="([^"]+)"/.exec(html)?.[1];
  assert.ok(heading && html.includes(`id="${heading}">Confirm action`));
  assert.ok(description && html.includes(`id="${description}">This cannot be undone.`));
  assert.match(html, /role="group"/);
  assert.doesNotMatch(html, /aria-modal|role="dialog"/);
  assert.ok(html.indexOf(">Cancel</button>") < html.indexOf(">Release</button>"));
  assert.match(html, /Press Escape to cancel/);
});

test("pending confirmation has disabled actions and an announced wait state", () => {
  const html = render(h(PublishGate, { gate, confirming: true, pending: true }));
  assert.match(html, /<button[^>]*disabled[^>]*>Cancel<\/button>/);
  assert.match(html, /<button[^>]*disabled[^>]*aria-busy="true"[^>]*>Publishing…<\/button>/);
  assert.match(html, /role="status"[^>]*tabindex="-1">Publishing… Wait/);
  assert.doesNotMatch(html, /Press Escape to cancel|Publication complete/);
});

test("ambiguous publication is not a successful or definitively refused publication", () => {
  const html = render(
    h(PublishGate, {
      gate,
      confirming: true,
      outcomeUnknown: true,
      error: new Error("Connection lost."),
    }),
  );
  assert.match(html, /Publication not completed/);
  assert.match(html, /Publication not confirmed/);
  assert.match(html, /outcome is unknown/);
  assert.match(html, /retrying the same publication/);
  assert.doesNotMatch(html, /Publication complete|data-tone="success"/);
  assert.match(html, /Publish final grades/);

  const stale = render(
    h(PublishGate, {
      gate,
      confirming: true,
      readinessUnavailable: true,
      error: new Error("Readiness could not be loaded."),
    }),
  );
  assert.match(stale, /latest readiness checks could not be verified/);
  // Unavailable readiness is a stricter fail-closed state than known blockers.
  // Do not expose a publication control, even disabled, until a read succeeds.
  assert.doesNotMatch(stale, /<button\b|Publish lab/);
  assert.match(stale, /role="alert"[^>]*>Readiness could not be loaded\./);
  assert.doesNotMatch(stale, /Processing complete|Confirm publication|Publication complete/);
});
