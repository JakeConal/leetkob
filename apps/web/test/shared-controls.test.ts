import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ActionButton, ActionLink } from "../components/ui/actions.js";
import { InputField, SelectField, TextareaField } from "../components/ui/fields.js";

test("actions use native elements and opt in to form submission", () => {
  const button = renderToStaticMarkup(createElement(ActionButton, { children: "Retry" }));
  assert.match(button, /^<button\b[^>]*type="button"/);
  assert.doesNotMatch(button, /\bdisabled=|role="button"/);
  const submit = renderToStaticMarkup(
    createElement(ActionButton, { type: "submit", children: "Create lab" }),
  );
  assert.match(submit, /type="submit"/);
  const link = renderToStaticMarkup(
    createElement(ActionLink, {
      href: "/live/classes",
      variant: "secondary",
      compact: true,
      children: "View classes",
    }),
  );
  assert.match(link, /^<a\b/);
  assert.match(link, /href="\/live\/classes"/);
  assert.match(link, /class="live-button live-button-secondary live-button-sm"/);
  assert.doesNotMatch(link, /role="button"|type="button"/);
});

test("a pending action is natively disabled and reports busy without replacing its label", () => {
  const markup = renderToStaticMarkup(
    createElement(ActionButton, {
      type: "submit",
      block: true,
      pending: true,
      disabled: false,
      children: "Signing in.",
    }),
  );
  assert.match(markup, /disabled=""/);
  assert.match(markup, /aria-busy="true"/);
  assert.match(markup, /class="live-button live-button-block"/);
  assert.match(markup, /Signing in\.<\/button>/);
  const disabled = renderToStaticMarkup(
    createElement(ActionButton, { disabled: true, children: "Unavailable" }),
  );
  assert.match(disabled, /disabled=""/);
  assert.doesNotMatch(disabled, /aria-busy="true"/);
});

test("input fields keep native constraints and associate the visible label, help and error", () => {
  const markup = renderToStaticMarkup(
    createElement(InputField, {
      id: "example-email",
      name: "email",
      type: "email",
      label: "Email",
      required: true,
      autoComplete: "email",
      defaultValue: "student@example.test",
      description: "Use your verified address.",
      error: "Enter a valid address.",
      "aria-describedby": "existing-hint example-email-description",
    }),
  );
  assert.match(markup, /<label for="example-email">Email<\/label><input\b/);
  assert.match(markup, /type="email"/);
  assert.match(markup, /name="email"/);
  assert.match(markup, /required=""/);
  assert.match(markup, /autocomplete="email"/i);
  assert.match(markup, /value="student@example\.test"/);
  assert.match(markup, /aria-invalid="true"/);
  assert.match(
    markup,
    /aria-describedby="existing-hint example-email-description example-email-error"/,
  );
  assert.match(markup, /id="example-email-description"[^>]*>Use your verified address\./);
  assert.match(markup, /id="example-email-error"[^>]*role="alert"[^>]*>Enter a valid address\./);
});

test("clearing a field error preserves caller-owned messages without dangling generated IDs", () => {
  const markup = renderToStaticMarkup(
    createElement(InputField, {
      id: "email",
      label: "Email",
      "aria-describedby": "external-error",
      "aria-invalid": true,
      defaultValue: "student@example.test",
    }),
  );
  assert.match(markup, /aria-describedby="external-error"/);
  assert.match(markup, /aria-invalid="true"/);
  assert.doesNotMatch(markup, /id="email-error"|role="alert"/);
  const clean = renderToStaticMarkup(createElement(InputField, { id: "email", label: "Email" }));
  assert.doesNotMatch(clean, /aria-invalid|aria-describedby|role="alert"/);
});

test("select fields preserve disabled/required and the selected native option", () => {
  const markup = renderToStaticMarkup(
    createElement(SelectField, {
      id: "decision",
      label: "Appeal decision",
      disabled: true,
      required: true,
      defaultValue: "rejected",
      children: [
        createElement("option", { key: "accepted", value: "accepted" }, "Accept"),
        createElement("option", { key: "rejected", value: "rejected" }, "Reject"),
      ],
    }),
  );
  assert.match(markup, /<label for="decision">Appeal decision<\/label><select\b/);
  assert.match(markup, /disabled=""/);
  assert.match(markup, /required=""/);
  assert.match(markup, /<option[^>]*value="rejected"[^>]*selected=""[^>]*>Reject<\/option>/);
  assert.doesNotMatch(markup, /role="combobox"|tabindex=/i);
});

test("textarea fields keep a recoverable draft and native length and row constraints", () => {
  const markup = renderToStaticMarkup(
    createElement(TextareaField, {
      id: "reason",
      label: "Reason",
      name: "reason",
      rows: 3,
      maxLength: 128,
      required: true,
      defaultValue: "Review the submitted solution.",
      error: "Please check this reason.",
    }),
  );
  assert.match(markup, /<label for="reason">Reason<\/label><textarea\b/);
  assert.match(markup, /rows="3"/);
  assert.match(markup, /maxLength="128"/i);
  assert.match(markup, /required=""/);
  assert.match(markup, /aria-describedby="reason-error"/);
  assert.match(markup, />Review the submitted solution\.<\/textarea>/);
});
