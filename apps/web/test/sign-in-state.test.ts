import assert from "node:assert/strict";
import test from "node:test";
import { ApiConnectionError, ApiProblem, ContractError } from "../lib/live/api";
import type { User } from "../lib/live/api";
import { signInFailure } from "../lib/live/sign-in-feedback";
import { signInState } from "../lib/live/sign-in-state";

// Deliberate reflection marker, not an actual email, password or token.
const reflection = "SYNTHETIC-PRIVATE-DETAIL";
function problem(status: number, retryAfter?: number) {
  return new ApiProblem({
    type: "about:blank",
    title: reflection,
    status,
    detail: reflection,
    instance: reflection,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  });
}
const user: User = { id: "synthetic-user", displayName: "Synthetic Account", role: "ta" };
const session = { ready: true, closing: false, hasCsrf: true, logoutFailed: false };
const read = {
  isPending: false,
  isSuccess: true,
  isError: false,
  isFetching: false,
  error: null,
  data: { user },
};

test("authentication rejection is generic and never reflects problem details", () => {
  const result = signInFailure(problem(401));
  assert.equal(result.kind, "credentials");
  assert.match(result.message, /email or password is incorrect/);
  assert.doesNotMatch(JSON.stringify(result), new RegExp(reflection));
});

test("rate limit feedback uses only validated numeric retry seconds", () => {
  assert.match(signInFailure(problem(429, 1)).message, /1 second\./);
  assert.match(signInFailure(problem(429, 30)).message, /30 seconds\./);
  for (const wait of [undefined, -1, Infinity, 0, 0.5, NaN]) {
    const result = signInFailure(problem(429, wait));
    assert.equal(result.kind, "rate-limit");
    assert.match(result.message, /Wait before trying again/);
    assert.doesNotMatch(result.message, new RegExp(reflection));
  }
});

test("transport, malformed, denied and unknown sign-in failures are safe and actionable", () => {
  for (const failure of [
    new ApiConnectionError(),
    new ContractError(),
    problem(403),
    problem(503),
    new Error(reflection),
    reflection,
  ]) {
    const result = signInFailure(failure);
    assert.equal(result.kind, "unavailable");
    assert.match(result.message, /again/);
    assert.doesNotMatch(result.message, new RegExp(reflection));
  }
});

test("account presentation projects only the verified current role and name", () => {
  for (const role of ["student", "ta", "admin"] as const) {
    const state = signInState(session, { ...read, data: { user: { ...user, role } } });
    assert.deepEqual(state, { kind: "account", user: { displayName: user.displayName, role } });
  }
});

test("session startup, logout and missing CSRF never expose cached identity", () => {
  assert.deepEqual(signInState({ ...session, ready: false }, read), { kind: "checking" });
  assert.deepEqual(signInState({ ...session, closing: true }, read), { kind: "closing" });
  assert.deepEqual(signInState(session, { ...read, isPending: true, isSuccess: false }), {
    kind: "checking",
  });
  assert.deepEqual(signInState({ ...session, hasCsrf: false }, read), {
    kind: "entry",
    sessionCheckFailed: false,
    retryPending: false,
    logoutFailed: false,
  });
});

test("session refusal and transient error do not reuse stale identity or backend text", () => {
  const failure = { ...read, isError: true, isSuccess: false };
  const unauthenticated = signInState(session, { ...failure, error: problem(401) });
  assert.deepEqual(unauthenticated, {
    kind: "entry",
    sessionCheckFailed: false,
    retryPending: false,
    logoutFailed: false,
  });
  const transient = signInState(
    { ...session, logoutFailed: true },
    { ...failure, error: problem(503), isFetching: true },
  );
  assert.deepEqual(transient, {
    kind: "entry",
    sessionCheckFailed: true,
    retryPending: true,
    logoutFailed: true,
  });
  assert.doesNotMatch(JSON.stringify(transient), new RegExp(reflection));
});
