import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ContractError,
  parseAcceptedInvitation,
  parseAdminClasses,
  parseInvitation,
  parseInvitationList,
  parseTAAssignment,
  parseTARemoval,
  parseTAs,
} from "../lib/live/api.js";
import { RegisterForm } from "../components/live/onboarding.js";

const invitation = {
  id: "7c1e0a10-7b21-4a11-8c11-111111111111",
  classId: "6f0c1a10-7b21-4a11-8c11-aaaaaaaaaaaa",
  email: "student@example.test",
  status: "pending",
  createdAt: "2026-12-02T10:00:00.000Z",
  expiresAt: "2026-12-09T10:00:00.000Z",
  acceptedAt: null,
  revokedAt: null,
  delivery: { state: "queued", attempts: 0, lastAttemptAt: null },
};

test("invitation projections keep only metadata and a bounded delivery state", () => {
  const parsed = parseInvitation(invitation);
  assert.deepEqual(parsed, invitation);
  assert.equal("token" in parsed, false);
  for (const status of ["pending", "accepted", "revoked", "expired"] as const) {
    assert.equal(parseInvitation({ ...invitation, status }).status, status);
  }
  for (const state of ["queued", "sending", "accepted", "failed"] as const) {
    assert.equal(
      parseInvitation({ ...invitation, delivery: { ...invitation.delivery, state } }).delivery
        .state,
      state,
    );
  }
  assert.throws(() => parseInvitation({ ...invitation, status: "sending" }), ContractError);
  assert.throws(
    () => parseInvitation({ ...invitation, delivery: { ...invitation.delivery, attempts: -1 } }),
    ContractError,
  );
  assert.throws(() => parseInvitation({ ...invitation, token: "secret" }), ContractError);
  assert.deepEqual(parseInvitationList({ items: [invitation], nextCursor: null }).items, [parsed]);
});

test("accepted invitations, admin classes, TA entries and mutations are parsed", () => {
  assert.deepEqual(
    parseAcceptedInvitation({
      classId: invitation.classId,
      className: "PA3 Class A",
      enrolledAt: "2026-12-02T10:00:00.000Z",
      alreadyEnrolled: false,
    }),
    {
      classId: invitation.classId,
      className: "PA3 Class A",
      enrolledAt: "2026-12-02T10:00:00.000Z",
      alreadyEnrolled: false,
    },
  );
  const classes = parseAdminClasses({
    items: [
      {
        id: invitation.classId,
        name: "PA3 Class A",
        activeStudentCount: 2,
        taCount: 1,
      },
    ],
    nextCursor: "next",
  });
  assert.equal(classes.items[0]?.activeStudentCount, 2);
  const tas = parseTAs({
    items: [
      {
        userId: "6f0c1a10-7b21-4a11-8c11-222222222222",
        email: "ta@example.test",
        displayName: "Synthetic TA",
        assignedAt: "2026-12-02T10:00:00.000Z",
        verification: "operator",
      },
    ],
    nextCursor: null,
  });
  assert.equal(tas.items[0]?.verification, "operator");
  assert.equal(
    parseTAAssignment({
      userId: "6f0c1a10-7b21-4a11-8c11-222222222222",
      classId: invitation.classId,
      role: "ta",
      assignedAt: "2026-12-02T10:00:00.000Z",
    }).role,
    "ta",
  );
  assert.equal(
    parseTARemoval({
      userId: "6f0c1a10-7b21-4a11-8c11-222222222222",
      classId: invitation.classId,
      role: "ta",
      removedAt: "2026-12-02T10:00:00.000Z",
    }).role,
    "ta",
  );
  assert.throws(
    () => parseTAs({ items: [{ ...tas.items[0], verification: "student" }], nextCursor: null }),
    ContractError,
  );
});

test("registration screen explains verified student signup and TA assignment", () => {
  const html = renderToStaticMarkup(createElement(RegisterForm));
  assert.match(html, /Create account/);
  assert.match(html, /Student registration is verified by email/);
  assert.match(html, /TA access is assigned by an administrator/);
  assert.match(html, /type="email"/);
  assert.match(html, /Send verification link/);
});
