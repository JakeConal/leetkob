import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { RegistrationView } from "../components/live/registration-view";
import { VerificationView } from "../components/live/verification-view";
import { ApiConnectionError, ApiProblem, ContractError } from "../lib/live/api";
import { onboardingFailure } from "../lib/live/onboarding-feedback";

const reflection = "SYNTHETIC-PRIVATE-DETAIL";
function problem(status: number, type = "invalid-request", retryAfter?: number) {
  return new ApiProblem({
    status,
    type: `https://leetkob.example/problems/${type}`,
    title: reflection,
    detail: reflection,
    instance: reflection,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  });
}

test("invalid public account input yields controlled correction rather than reflected detail", () => {
  const registration = onboardingFailure("registration", problem(400));
  const verification = onboardingFailure("verification", problem(400));
  assert.equal(registration.kind, "validation");
  assert.equal(verification.kind, "validation");
  assert.match(registration.message, /email address/);
  assert.match(verification.message, /display name and password/);
  assert.doesNotMatch(JSON.stringify([registration, verification]), new RegExp(reflection));
});

test("only the contracted verification-unavailable conflict becomes terminal link recovery", () => {
  const unavailable = problem(409, "verification-unavailable");
  const response = onboardingFailure("verification", unavailable);
  assert.equal(response.kind, "link-unavailable");
  assert.match(response.message, /Request a new link or sign in/);
  assert.equal(onboardingFailure("registration", unavailable).kind, "unavailable");
  assert.equal(onboardingFailure("verification", problem(409, "conflict")).kind, "unavailable");
  assert.doesNotMatch(response.message, new RegExp(reflection));
});

test("onboarding rate limits show validated retry seconds without arbitrary details", () => {
  for (const operation of ["registration", "verification"] as const) {
    assert.match(
      onboardingFailure(operation, problem(429, "rate-limited", 1)).message,
      /1 second\./,
    );
    assert.match(
      onboardingFailure(operation, problem(429, "rate-limited", 15)).message,
      /15 seconds\./,
    );
    for (const value of [undefined, -2, 0, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      const result = onboardingFailure(operation, problem(429, "rate-limited", value));
      assert.equal(result.kind, "rate-limit");
      assert.match(result.message, /Wait before trying again/);
      assert.doesNotMatch(result.message, new RegExp(reflection));
    }
  }
});

test("connection, denied, malformed and unknown account responses remain generic", () => {
  for (const operation of ["registration", "verification"] as const) {
    for (const failure of [
      new ApiConnectionError(),
      new ContractError(),
      problem(403),
      problem(503),
      new Error(reflection),
      reflection,
    ]) {
      const result = onboardingFailure(operation, failure);
      assert.equal(result.kind, "unavailable");
      assert.doesNotMatch(result.message, new RegExp(reflection));
    }
  }
  assert.match(
    onboardingFailure("verification", new ContractError()).message,
    /could not be confirmed/,
  );
});

test("registration asks for one native email without collecting credentials or claiming delivery", () => {
  const markup = renderToStaticMarkup(
    createElement(RegistrationView, {
      onRegister: async () => {},
      onResend: async () => {},
    }),
  );
  assert.match(markup, /method="post"/);
  assert.match(markup, /type="email"/);
  assert.match(markup, /name="email"/);
  assert.match(markup, /Send verification link/);
  assert.doesNotMatch(markup, /type="password"|Check your inbox|has been sent|#token=/);
});

test("verification uses native password bounds and never takes a fragment token as a view prop", () => {
  const markup = renderToStaticMarkup(
    createElement(VerificationView, { onComplete: async () => {} }),
  );
  assert.match(markup, /name="displayName"/);
  assert.match(markup, /maxLength="100"/);
  assert.match(markup, /name="password"/);
  assert.match(markup, /type="password"/);
  assert.match(markup, /autoComplete="new-password"/);
  assert.match(markup, /minLength="12"/);
  assert.match(markup, /maxLength="128"/);
  assert.match(markup, /aria-describedby="verify-password-description"/);
  assert.match(markup, /Show password/);
  assert.doesNotMatch(markup, /name="token"|#token=|value="[^" ]{12,}"/);
});
