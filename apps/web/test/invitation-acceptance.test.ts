import assert from "node:assert/strict";
import test from "node:test";
import { ApiConnectionError, ApiProblem, ContractError } from "../lib/live/api";
import {
  attemptForUser,
  canJoin,
  invitationFailure,
  invitationSessionState,
  type InvitationAttempt,
} from "../lib/live/invitation-acceptance";

const privateMarker = "SYNTHETIC-PRIVATE-DETAIL";
function problem(status: number, kind: string, retryAfter?: number) {
  return new ApiProblem({
    type: "https://example.test/problems/" + kind,
    status,
    title: privateMarker,
    detail: privateMarker,
    instance: privateMarker,
    ...(retryAfter === undefined ? {} : { retryAfter }),
  });
}

test("unavailable invitation does not distinguish wrong email, expiry, consumption or revocation", () => {
  const result = invitationFailure(problem(409, "invitation-unavailable"));
  assert.equal(result.kind, "unavailable-link");
  assert.match(result.message, /invited account, or ask your TA/);
  assert.equal(canJoin({ kind: "failed", failure: result }), false);
  assert.doesNotMatch(result.message, new RegExp(privateMarker));
});

test("capacity, authentication and rate-limit refusals are controlled and actionable", () => {
  for (const [error, kind, retryable] of [
    [problem(409, "class-capacity-reached"), "capacity", true],
    [problem(401, "unauthorized"), "session", false],
    [problem(403, "forbidden"), "session", false],
    [problem(400, "invalid"), "refused", false],
    [problem(429, "rate-limit", 7), "rate-limit", true],
  ] as const) {
    const result = invitationFailure(error);
    assert.equal(result.kind, kind);
    assert.doesNotMatch(result.message, new RegExp(privateMarker));
    assert.equal(canJoin({ kind: "failed", failure: result }), retryable);
  }
  assert.match(invitationFailure(problem(429, "rate-limit", 1)).message, /1 second\./);
  for (const seconds of [0, -1, Infinity, NaN, 0.5]) {
    assert.match(invitationFailure(problem(429, "rate-limit", seconds)).message, /Wait before/);
  }
});

test("ambiguous completion requires retry and never asserts enrollment", () => {
  for (const error of [
    new ApiConnectionError(),
    new ContractError(),
    problem(503, "unavailable"),
    Error(privateMarker),
  ]) {
    const result = invitationFailure(error);
    assert.equal(result.kind, "ambiguous");
    assert.match(result.message, /Retry the same request/);
    assert.doesNotMatch(result.message, new RegExp(privateMarker));
    assert.equal(canJoin({ kind: "failed", failure: result }), true);
  }
});

test("pending and confirmed attempts cannot submit another join and receipts belong to one identity", () => {
  const attempt: InvitationAttempt = {
    kind: "confirmed",
    receipt: { className: "Synthetic Class", alreadyEnrolled: false },
  };
  const owned = { ownerId: "student-a", attempt };
  assert.equal(attemptForUser(owned, "student-a"), attempt);
  assert.deepEqual(attemptForUser(owned, "student-b"), { kind: "idle" });
  assert.equal(canJoin(attempt), false);
  assert.equal(canJoin({ kind: "pending" }), false);
  assert.equal(canJoin({ kind: "idle" }), true);
});

test("invitation identity is unavailable while starting, closing, signed out or rejected", () => {
  const session = { ready: true, closing: false, hasCsrf: true };
  const user = { id: "student-a", displayName: "Synthetic Student", role: "student" as const };
  const read = { isPending: false, isSuccess: true, error: null, data: { user } };
  assert.deepEqual(invitationSessionState(session, read), { kind: "account", user });
  assert.deepEqual(invitationSessionState({ ...session, ready: false }, read), {
    kind: "checking",
  });
  assert.deepEqual(invitationSessionState({ ...session, closing: true }, read), {
    kind: "closing",
  });
  assert.deepEqual(invitationSessionState({ ...session, hasCsrf: false }, read), {
    kind: "sign-in",
  });
  assert.deepEqual(invitationSessionState(session, { ...read, isPending: true }), {
    kind: "checking",
  });
  assert.deepEqual(
    invitationSessionState(session, {
      ...read,
      isSuccess: false,
      error: problem(401, "unauthorized"),
    }),
    { kind: "sign-in" },
  );
  assert.deepEqual(
    invitationSessionState(session, {
      ...read,
      isSuccess: false,
      error: problem(503, "unavailable"),
    }),
    { kind: "read-error" },
  );
});
