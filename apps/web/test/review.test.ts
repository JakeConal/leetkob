import assert from "node:assert/strict";
import test from "node:test";

import { ApiError, type ApiProblem } from "../lib/api-client.js";
import { parseLabDetail } from "../lib/api-types.js";
import {
  canOpenReviewQueue,
  collectMemberNames,
  currentFindingRevision,
  fetchReviewQueue,
  firstDecisionErrorField,
  parseReviewFinding,
  parseReviewQueue,
  publicationCheck,
  REVIEW_PRIVATE_MEMBERS,
  staleRevisionConflict,
  staleRevisionMessage,
  submissionMarks,
  submitReviewDecision,
  UNSURE_CAUSES,
  unsureCauseLabel,
  validateDecisionDraft,
} from "../lib/review.js";
import { isAllowedV2Request } from "../lib/proxy.js";
import {
  adoptCurrentUser,
  cacheProtected,
  endSession,
  getLastEndReason,
  getSession,
  readProtected,
  resetProtectedStateForTests,
  startSession,
} from "../lib/protected-state.js";
import { parseSubmission } from "../lib/student-submission.js";

const CLASS_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LAB_ID = "2c1b7b37-1a0f-4e4e-b3f2-6d8f8f0f2f12";
const SUBMISSION_ID = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";
const FINDING_ID = "3d2c8c48-2b1a-4f5f-84a3-7e9a9a1a3a23";

const userA = {
  id: "11111111-1111-4111-8111-111111111111",
  displayName: "PA3 TA One",
  role: "ta",
} as const;

const userB = {
  id: "22222222-2222-4222-8222-222222222222",
  displayName: "PA3 TA Two",
  role: "ta",
} as const;

const findingBody = {
  id: FINDING_ID,
  submissionId: SUBMISSION_ID,
  labId: LAB_ID,
  constraintId: "C1",
  constraintRevision: 1,
  source: "int main() {\n  std::sort(a, a + n);\n}\n",
  checkerVerdict: "violation",
  evidence: [{ line: 2, text: "  std::sort(a, a + n);" }],
  deduction: 3,
  requiredReview: true,
} as const;

const queueBody = {
  items: [findingBody],
  nextCursor: null,
  processingPending: true,
  reviewPending: 1,
} as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function problem(
  status: number,
  type: string,
  extensions: Record<string, unknown> = {},
): ApiProblem {
  return {
    type: `https://leetkob.example/problems/${type}`,
    title: "Problem",
    status,
    detail: "The request could not be completed.",
    instance: `/v2/labs/${LAB_ID}/reviews`,
    extensions,
  };
}

test("the queue parser keeps the private TA projection and bounded counts", () => {
  const queue = parseReviewQueue(queueBody);
  assert.deepEqual(queue.items[0], findingBody);
  assert.equal(queue.processingPending, true);
  assert.equal(queue.reviewPending, 1);
  assert.equal(queue.nextCursor, null);

  const unsure = parseReviewFinding({
    ...findingBody,
    checkerVerdict: "unsure",
    unsureCause: "timeout",
    evidence: [],
  });
  assert.equal(unsure.checkerVerdict, "unsure");
  assert.equal(unsure.unsureCause, "timeout");
  assert.deepEqual(unsure.evidence, []);
});

test("every documented unsure cause is parsed and has a readable explanation", () => {
  for (const cause of UNSURE_CAUSES) {
    const finding = parseReviewFinding({
      ...findingBody,
      checkerVerdict: "unsure",
      unsureCause: cause,
      evidence: [],
    });
    assert.equal(finding.unsureCause, cause);
    assert.ok(unsureCauseLabel(cause).length > 0, cause);
  }
  assert.match(unsureCauseLabel("model-off"), /Model checks are disabled/);
});

test("the queue parser refuses values outside the documented enums and bounds", () => {
  assert.throws(() => parseReviewFinding({ ...findingBody, checkerVerdict: "ok" }), /one of/);
  assert.throws(
    () => parseReviewFinding({ ...findingBody, checkerVerdict: "unsure", unsureCause: "network" }),
    /one of/,
  );
  assert.throws(() => parseReviewFinding({ ...findingBody, deduction: 11 }), /between 0 and 10/);
  assert.throws(() => parseReviewFinding({ ...findingBody, deduction: -1 }), /between 0 and 10/);
  assert.throws(
    () => parseReviewFinding({ ...findingBody, evidence: [{ line: 0, text: "x" }] }),
    /integer >= 1/,
  );
  assert.throws(
    () => parseReviewFinding({ ...findingBody, evidence: [{ line: 1, text: "" }] }),
    /between 1 and 4096/,
  );
  assert.throws(() => parseReviewFinding({ ...findingBody, requiredReview: "yes" }), /boolean/);
  assert.throws(
    () =>
      parseReviewQueue({
        ...queueBody,
        reviewPending: -1,
      }),
    /integer >= 0/,
  );
});

test("undocumented extra members never reach the review renderer", () => {
  const parsed = parseReviewFinding({
    ...findingBody,
    mark: 17,
    grade: "A",
    hiddenSource: "sentinel",
  });
  assert.equal("mark" in parsed, false);
  assert.equal("grade" in parsed, false);
  assert.equal("hiddenSource" in parsed, false);
  assert.deepEqual(parsed, findingBody);
});

test("the current finding revision comes from the decision, defaulting to the initial revision", () => {
  const fresh = parseReviewFinding(findingBody);
  assert.equal(currentFindingRevision(fresh), 1);

  const decided = parseReviewFinding({
    ...findingBody,
    decision: {
      verdict: "violation",
      reason: "calls std::sort",
      evidence: { line: 2, text: "  std::sort(a, a + n);" },
      revision: 4,
      decidedBy: userA.id,
      decidedAt: "2026-11-23T10:00:00.000Z",
    },
  });
  assert.equal(currentFindingRevision(decided), 4);
});

test("marks use only confirmed violation deductions and flag unresolved reviews", () => {
  const decidedViolation = {
    ...findingBody,
    deduction: 3,
    decision: {
      verdict: "violation" as const,
      reason: "banned call",
      evidence: { line: 2, text: "  std::sort(a, a + n);" },
      revision: 2,
      decidedBy: userA.id,
      decidedAt: "2026-11-23T10:00:00.000Z",
    },
  };
  const unresolvedUnsure = {
    ...findingBody,
    id: "44444444-4444-4444-8444-444444444444",
    checkerVerdict: "unsure" as const,
    unsureCause: "model-off" as const,
    deduction: 4,
    evidence: [],
    requiredReview: true,
  };
  const provisional = submissionMarks([decidedViolation, unresolvedUnsure]);
  assert.equal(provisional.length, 1);
  assert.equal(provisional[0]?.deduction, 3);
  assert.equal(provisional[0]?.mark, "7.00");
  assert.equal(provisional[0]?.pending, 1);
  assert.equal(provisional[0]?.confirmedViolations, 1);

  const decidedPass = {
    ...unresolvedUnsure,
    decision: {
      verdict: "pass" as const,
      reason: "satisfied",
      revision: 2,
      decidedBy: userA.id,
      decidedAt: "2026-11-23T10:00:00.000Z",
    },
  };
  const completed = submissionMarks([decidedViolation, decidedPass]);
  assert.equal(completed[0]?.pending, 0);
  assert.equal(completed[0]?.mark, "7.00");

  const clamped = submissionMarks([{ ...decidedViolation, deduction: 12 }]);
  assert.equal(clamped[0]?.mark, "0.00");

  const otherSubmission = submissionMarks([
    {
      ...decidedViolation,
      id: "55555555-5555-4555-8555-555555555555",
      submissionId: SUBMISSION_ID.replace("2222", "3333"),
    },
  ]);
  assert.equal(otherSubmission.length, 1);
  assert.notEqual(otherSubmission[0]?.submissionId, provisional[0]?.submissionId);
});

test("processing or pending reviews never enable production publication (PA3-UI-01)", () => {
  const processing = publicationCheck({ processingPending: true, reviewPending: 0 });
  assert.equal(processing.processingIncomplete, true);
  assert.equal(processing.publishEnabled, false);
  assert.match(processing.summary, /Processing is incomplete/);

  const pending = publicationCheck({ processingPending: false, reviewPending: 2 });
  assert.equal(pending.publishEnabled, false);
  assert.match(pending.summary, /2 reviews remain unresolved/);

  const clear = publicationCheck({ processingPending: false, reviewPending: 0 });
  assert.equal(clear.publishEnabled, false);
  assert.match(clear.summary, /unavailable in this checkpoint/);
});

test("decision drafts mirror the reason and evidence bounds before submission", () => {
  const noVerdict = validateDecisionDraft({
    verdict: "",
    reason: "checked the source",
    evidenceLine: "",
    evidenceText: "",
  });
  assert.equal(noVerdict.ok, false);
  if (!noVerdict.ok) {
    assert.equal(firstDecisionErrorField(noVerdict.errors), "verdict");
    assert.match(noVerdict.errors.verdict ?? "", /no default/);
  }

  const blankReason = validateDecisionDraft({
    verdict: "pass",
    reason: "   ",
    evidenceLine: "",
    evidenceText: "",
  });
  assert.equal(blankReason.ok, false);
  if (!blankReason.ok) assert.match(blankReason.errors.reason ?? "", /reason/);

  const violationWithoutEvidence = validateDecisionDraft({
    verdict: "violation",
    reason: "calls std::sort",
    evidenceLine: "",
    evidenceText: "",
  });
  assert.equal(violationWithoutEvidence.ok, false);
  if (!violationWithoutEvidence.ok) {
    assert.match(violationWithoutEvidence.errors.evidenceLine ?? "", /violation/);
    assert.match(violationWithoutEvidence.errors.evidenceText ?? "", /violation/);
  }

  const validPass = validateDecisionDraft({
    verdict: "pass",
    reason: "  checked the source  ",
    evidenceLine: "",
    evidenceText: "",
  });
  assert.equal(validPass.ok, true);
  if (validPass.ok) {
    assert.equal(validPass.value.reason, "checked the source");
    assert.equal(validPass.value.evidence, undefined);
  }

  const validViolation = validateDecisionDraft({
    verdict: "violation",
    reason: "calls std::sort",
    evidenceLine: "2",
    evidenceText: "  std::sort(a, a + n);",
  });
  assert.equal(validViolation.ok, true);
  if (validViolation.ok) {
    assert.deepEqual(validViolation.value.evidence, {
      line: 2,
      text: "  std::sort(a, a + n);",
    });
  }

  const badLine = validateDecisionDraft({
    verdict: "violation",
    reason: "calls std::sort",
    evidenceLine: "0",
    evidenceText: "x",
  });
  assert.equal(badLine.ok, false);
  if (!badLine.ok) assert.match(badLine.errors.evidenceLine ?? "", /between 1/);

  const longReason = validateDecisionDraft({
    verdict: "pass",
    reason: "x".repeat(2001),
    evidenceLine: "",
    evidenceText: "",
  });
  assert.equal(longReason.ok, false);
  if (!longReason.ok) assert.match(longReason.errors.reason ?? "", /at most 2000/);
});

test("queue reads carry no mutation proof and never cache", async () => {
  const observed: Array<{ url: string; init: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    observed.push({ url, init: init ?? {} });
    return jsonResponse(queueBody);
  };

  await fetchReviewQueue(LAB_ID, { fetcher });
  const read = observed[0];
  assert.ok(read);
  assert.ok(read.url.startsWith(`/v2/labs/${LAB_ID}/reviews?`));
  assert.match(read.url, /limit=50/);
  const headers = new Headers(read.init.headers);
  assert.equal(headers.get("x-csrf-token"), null);
  assert.equal(headers.get("idempotency-key"), null);
  assert.equal(read.init.cache, "no-store");
});

test("a decision posts one revision-bound body with CSRF and an idempotency key", async () => {
  const updated = {
    ...findingBody,
    decision: {
      verdict: "violation",
      reason: "calls std::sort",
      evidence: { line: 2, text: "  std::sort(a, a + n);" },
      revision: 2,
      decidedBy: userA.id,
      decidedAt: "2026-11-23T10:00:00.000Z",
    },
  };
  const observed: Array<{ url: string; init: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    observed.push({ url, init: init ?? {} });
    return jsonResponse(updated);
  };

  const result = await submitReviewDecision(
    LAB_ID,
    FINDING_ID,
    {
      expectedRevision: 1,
      verdict: "violation",
      reason: "calls std::sort",
      evidence: { line: 2, text: "  std::sort(a, a + n);" },
    },
    { csrfToken: "csrf-proof", idempotencyKey: "0123456789abcdef", fetcher },
  );

  assert.equal(result.decision?.revision, 2);
  const post = observed[0];
  assert.ok(post);
  assert.equal(post.url, `/v2/labs/${LAB_ID}/reviews/${FINDING_ID}/decision`);
  assert.equal(post.init.method, "POST");
  const headers = new Headers(post.init.headers);
  assert.equal(headers.get("x-csrf-token"), "csrf-proof");
  assert.equal(headers.get("idempotency-key"), "0123456789abcdef");
  assert.deepEqual(JSON.parse(String(post.init.body)), {
    expectedRevision: 1,
    verdict: "violation",
    reason: "calls std::sort",
    evidence: { line: 2, text: "  std::sort(a, a + n);" },
  });
});

test("a decision that fails local validation never reaches the network", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(queueBody);
  };
  await assert.rejects(
    submitReviewDecision(
      LAB_ID,
      FINDING_ID,
      { expectedRevision: 1, verdict: "violation", reason: "x" },
      { csrfToken: "csrf-proof", idempotencyKey: "0123456789abcdef", fetcher },
    ),
    /not valid/,
  );
  await assert.rejects(
    submitReviewDecision(
      LAB_ID,
      FINDING_ID,
      {
        expectedRevision: 0,
        verdict: "pass",
        reason: "x",
      },
      { csrfToken: "csrf-proof", idempotencyKey: "0123456789abcdef", fetcher },
    ),
    /not valid/,
  );
  assert.equal(calls, 0);
});

test("a stale revision conflict reports both revisions and stays distinguishable", () => {
  const error = new ApiError(
    409,
    problem(409, "conflict", {
      conflictKind: "stale-revision",
      expectedRevision: 7,
      currentRevision: 9,
    }),
  );

  const conflict = staleRevisionConflict(error);
  assert.deepEqual(conflict, { expectedRevision: 7, currentRevision: 9 });
  assert.ok(conflict);
  const message = staleRevisionMessage(conflict);
  assert.match(message, /revision 7/);
  assert.match(message, /current revision is 9/);
  assert.match(message, /refreshed/);

  assert.equal(
    staleRevisionConflict(
      new ApiError(409, problem(409, "conflict", { conflictKind: "idempotency-content-mismatch" })),
    ),
    null,
  );
  assert.equal(staleRevisionConflict(new ApiError(500, problem(500, "internal-error"))), null);
  assert.equal(staleRevisionConflict(new Error("offline")), null);
});

test("a 401 on a protected review read clears the session and protected cache", async () => {
  resetProtectedStateForTests();
  startSession({ user: userA, csrfToken: "csrf-a", expiresAt: "2026-11-23T20:00:00.000Z" });
  cacheProtected(`review-queue:${LAB_ID}`, queueBody);

  const fetcher: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        type: "https://leetkob.example/problems/authentication-required",
        title: "Authentication required",
        status: 401,
        detail: "Authentication is required to access this resource.",
        instance: `/v2/labs/${LAB_ID}/reviews`,
      }),
      {
        status: 401,
        headers: { "content-type": "application/problem+json" },
      },
    );

  await assert.rejects(fetchReviewQueue(LAB_ID, { fetcher }), /Authentication required/);
  assert.equal(getSession(), null);
  assert.equal(getLastEndReason(), "authentication-required");
  assert.equal(readProtected(`review-queue:${LAB_ID}`), null);
});

test("a 403 on a review mutation clears a stale in-memory session proof", async () => {
  resetProtectedStateForTests();
  startSession({ user: userA, csrfToken: "csrf-stale", expiresAt: "2026-11-23T20:00:00.000Z" });
  cacheProtected(`review-queue:${LAB_ID}`, queueBody);

  const fetcher: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        type: "https://leetkob.example/problems/role-required",
        title: "Role required",
        status: 403,
        detail: "Your account is not permitted to perform this operation.",
        instance: `/v2/labs/${LAB_ID}/reviews/${FINDING_ID}/decision`,
      }),
      { status: 403, headers: { "content-type": "application/problem+json" } },
    );

  await assert.rejects(
    submitReviewDecision(
      LAB_ID,
      FINDING_ID,
      { expectedRevision: 1, verdict: "pass", reason: "checked" },
      { csrfToken: "csrf-stale", idempotencyKey: "0123456789abcdef", fetcher },
    ),
    (error: unknown) => error instanceof ApiError && error.status === 403,
  );
  assert.equal(getSession(), null);
  assert.equal(getLastEndReason(), "authentication-required");
  assert.equal(readProtected(`review-queue:${LAB_ID}`), null);
});

test("logout and account changes clear the cached review queue (PA3-UI-02)", () => {
  resetProtectedStateForTests();
  startSession({ user: userA, csrfToken: "csrf-a", expiresAt: "2026-11-23T20:00:00.000Z" });
  cacheProtected(`review-queue:${LAB_ID}`, queueBody);
  assert.notEqual(readProtected(`review-queue:${LAB_ID}`), null);

  endSession("logout");
  assert.equal(readProtected(`review-queue:${LAB_ID}`), null);

  startSession({ user: userA, csrfToken: "csrf-b", expiresAt: "2026-11-23T20:00:00.000Z" });
  cacheProtected(`review-queue:${LAB_ID}`, queueBody);
  const changed = startSession({
    user: userB,
    csrfToken: "csrf-c",
    expiresAt: "2026-11-23T20:00:00.000Z",
  });
  assert.equal(changed.accountChanged, true);
  assert.equal(readProtected(`review-queue:${LAB_ID}`), null);

  // The review screen reconciles with /v2/auth/me first; that path clears the
  // previous owner's queue when the cookie belongs to another account.
  startSession({ user: userA, csrfToken: "csrf-d", expiresAt: "2026-11-23T20:00:00.000Z" });
  cacheProtected(`review-queue:${LAB_ID}`, queueBody);
  assert.equal(adoptCurrentUser(userB), "account-changed");
  assert.equal(readProtected(`review-queue:${LAB_ID}`), null);
  assert.equal(getLastEndReason(), "account-change");
});

test("only an assigned TA can be offered the review link", () => {
  assert.equal(
    canOpenReviewQueue({
      role: "ta",
      classes: [{ id: CLASS_ID, name: "PA3 Class A" }],
      labClassId: CLASS_ID,
    }),
    true,
  );
  assert.equal(
    canOpenReviewQueue({
      role: "ta",
      classes: [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "PA3 Class B" }],
      labClassId: CLASS_ID,
    }),
    false,
  );
  assert.equal(
    canOpenReviewQueue({
      role: "student",
      classes: [{ id: CLASS_ID, name: "PA3 Class A" }],
      labClassId: CLASS_ID,
    }),
    false,
  );
  assert.equal(
    canOpenReviewQueue({
      role: "admin",
      classes: [{ id: CLASS_ID, name: "PA3 Class A" }],
      labClassId: CLASS_ID,
    }),
    false,
  );
});

test("the proxy allows the review list and decision routes only", () => {
  assert.equal(isAllowedV2Request("GET", ["labs", LAB_ID, "reviews"]), true);
  assert.equal(
    isAllowedV2Request("POST", ["labs", LAB_ID, "reviews", FINDING_ID, "decision"]),
    true,
  );

  assert.equal(isAllowedV2Request("POST", ["labs", LAB_ID, "reviews"]), false);
  assert.equal(
    isAllowedV2Request("GET", ["labs", LAB_ID, "reviews", FINDING_ID, "decision"]),
    false,
  );
  assert.equal(isAllowedV2Request("GET", ["labs", LAB_ID, "reviews", FINDING_ID]), false);
  assert.equal(
    isAllowedV2Request("POST", ["labs", LAB_ID, "reviews", "not-a-uuid", "decision"]),
    false,
  );
  assert.equal(
    isAllowedV2Request("POST", ["labs", LAB_ID, "reviews", FINDING_ID, "decision", "extra"]),
    false,
  );
  assert.equal(isAllowedV2Request("PUT", ["labs", LAB_ID, "reviews"]), false);
  assert.equal(isAllowedV2Request("GET", ["labs", LAB_ID, "submissions"]), true);
  assert.equal(isAllowedV2Request("GET", ["labs", LAB_ID, "submissions", "extra"]), false);
});

test("the student submission renderer only receives documented safe fields (PA3-REVIEW-05)", () => {
  const submission = parseSubmission({
    id: SUBMISSION_ID,
    labId: LAB_ID,
    state: "judged",
    receivedAt: "2026-11-23T09:00:00.000Z",
    judge: { verdict: "WA", tests: [{ id: "01", verdict: "WA", timeMs: 9 }] },
    source: "SOURCE-SENTINEL",
    evidence: [{ line: 1, text: "EVIDENCE-SENTINEL" }],
    deduction: 4,
    mark: 99,
    review: { decision: "violation" },
    checkerVerdict: "violation",
    requiredReview: true,
    reviewPending: 2,
    processingPending: true,
  });

  const names = collectMemberNames(submission);
  for (const privateName of [...REVIEW_PRIVATE_MEMBERS, "deduction", "mark", "review"]) {
    assert.equal(names.includes(privateName), false, `${privateName} must not reach students`);
  }

  const serialized = JSON.stringify(submission);
  assert.equal(serialized.includes("SOURCE-SENTINEL"), false);
  assert.equal(serialized.includes("EVIDENCE-SENTINEL"), false);
  assert.deepEqual(submission, {
    id: SUBMISSION_ID,
    labId: LAB_ID,
    state: "judged",
    receivedAt: "2026-11-23T09:00:00.000Z",
    judge: { verdict: "WA", tests: [{ id: "01", verdict: "WA", timeMs: 9 }] },
  });
});

test("the safe lab view drops hidden tests and checker findings, keeping only configured deductions", () => {
  const lab = parseLabDetail({
    id: LAB_ID,
    classId: CLASS_ID,
    title: "Sorting lab",
    statement: "Implement merge sort.",
    opensAt: "2026-11-20T04:00:00.000Z",
    deadline: "2026-11-25T15:00:00.000Z",
    revision: 1,
    constraints: [{ id: "C1", text: "Do not call `std::sort`.", deduction: 3 }],
    limits: { cpuSeconds: 1, memoryMiB: 256 },
    modelNotice: "TA-approved deductions only.",
    sampleTests: [{ id: "01", input: "3\n3 1 2\n", expectedOutput: "1 2 3\n", sample: true }],
    hiddenTests: [{ id: "h1", input: "HIDDEN-INPUT-SENTINEL" }],
    checkerFindings: [{ evidence: "FINDING-SENTINEL" }],
    source: "SOURCE-SENTINEL",
    mark: 99,
  });

  const names = collectMemberNames(lab);
  for (const privateName of [
    "hiddenTests",
    "checkerFindings",
    "source",
    "mark",
    "evidence",
    "checkerVerdict",
    "requiredReview",
  ]) {
    assert.equal(names.includes(privateName), false, `${privateName} must not reach students`);
  }

  const serialized = JSON.stringify(lab);
  assert.equal(serialized.includes("HIDDEN-INPUT-SENTINEL"), false);
  assert.equal(serialized.includes("FINDING-SENTINEL"), false);
  assert.equal(serialized.includes("SOURCE-SENTINEL"), false);

  // Student lab reads intentionally expose TA-configured constraint
  // deductions (docs/contract/pa3-api.md); a checker/model deduction never
  // appears as a separate member.
  assert.deepEqual(lab.constraints, [{ id: "C1", text: "Do not call `std::sort`.", deduction: 3 }]);
});
