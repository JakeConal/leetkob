import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ApiConnectionError, ApiProblem, extractSourceEvidenceOptions } from "../lib/live/api.js";
import { liveApiPathTemplates } from "../lib/live/paths.js";
import { CSRF_STORAGE_KEY, clearProtectedSession } from "../lib/live/session.js";
import {
  livePublicationGate,
  projectStudentLab,
  projectStudentStatus,
} from "../lib/live/view-rules.js";
import { PublishGate } from "../components/live/publish-control.js";
import { StudentSubmissionStatus } from "../components/live/student-submission-status.js";
import { LiveError } from "../components/live/live-status.js";

const labId = "1b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";
const submissionId = "57000000-0000-4000-8000-000000000001";

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => keysOf(item));
  if (typeof value !== "object" || value === null) return [];
  return Object.keys(value).flatMap((key) => [
    key,
    ...keysOf((value as Record<string, unknown>)[key]),
  ]);
}

test("student status payload does not keep finding fields", () => {
  const secret = "std::sort(a.begin(), a.end());";
  const view = projectStudentStatus({
    id: submissionId,
    labId,
    state: "judged",
    receivedAt: "2026-11-24T01:00:00.000Z",
    judge: {
      verdict: "AC",
      tests: [{ id: "sample-1", verdict: "AC", timeMs: 12, evidence: [{ line: 3, text: secret }] }],
      checkerVerdict: "violation",
    },
    checkerVerdict: "violation",
    evidence: [{ line: 3, text: secret }],
    deduction: 3,
    source: secret,
    unsureCause: "timeout",
    decision: { verdict: "violation", reason: "banned call" },
    findings: [{ checkerVerdict: "unsure" }],
  });
  const forbidden = [
    "checkerVerdict",
    "evidence",
    "deduction",
    "source",
    "unsureCause",
    "decision",
    "findings",
  ];
  assert.deepEqual(
    keysOf(view).filter((key) => forbidden.includes(key)),
    [],
  );
  assert.equal(JSON.stringify(view).includes(secret), false);
  assert.equal(JSON.stringify(view).includes("violation"), false);
  assert.equal(JSON.stringify(view).includes("unsure"), false);
  assert.deepEqual(view, {
    id: submissionId,
    labId,
    state: "judged",
    receivedAt: "2026-11-24T01:00:00.000Z",
    judge: { verdict: "AC", tests: [{ id: "sample-1", verdict: "AC", timeMs: 12 }] },
  });

  const html = renderToStaticMarkup(
    createElement(StudentSubmissionStatus, {
      payload: {
        id: submissionId,
        labId,
        state: "judged",
        receivedAt: "2026-11-24T01:00:00.000Z",
        source: secret,
        deduction: 4,
        judge: { verdict: "AC", tests: [{ id: "sample-1", verdict: "WA", timeMs: 12 }] },
      },
    }),
  );
  assert.match(html, /judged/);
  assert.match(html, /Submission ID/);
  assert.ok(html.includes(submissionId));
  assert.match(html, />12</);
  assert.equal(html.includes(secret), false);
  assert.equal(html.includes("deduction"), false);
});

test("a model verdict is not rendered on the student status view", () => {
  const html = renderToStaticMarkup(
    createElement(StudentSubmissionStatus, {
      payload: {
        id: submissionId,
        labId,
        state: "judged",
        receivedAt: "2026-11-24T01:00:00.000Z",
        source: "SECRET_SOURCE",
        judge: { verdict: "violation", tests: [] },
      },
    }),
  );
  assert.match(html, /This result cannot be shown/);
  assert.equal(html.includes("SECRET_SOURCE"), false);
  assert.equal(html.includes("violation"), false);
});

test("embedded status uses the result heading without leaking private review data", () => {
  const html = renderToStaticMarkup(
    createElement(StudentSubmissionStatus, {
      embedded: true,
      payload: {
        id: submissionId,
        labId,
        state: "judged",
        receivedAt: "2026-11-24T01:00:00.000Z",
        source: "PRIVATE_REVIEW_SOURCE",
        findings: [{ deduction: 4, evidence: "PRIVATE_FINDING_EVIDENCE" }],
        judge: { verdict: "AC", tests: [{ id: "sample-1", verdict: "AC", timeMs: 12 }] },
      },
    }),
  );
  assert.match(html, /aria-labelledby="lab-result-heading"/);
  assert.ok(html.includes(submissionId));
  assert.match(html, /Test timing/);
  assert.doesNotMatch(html, /<h1|PRIVATE_REVIEW_SOURCE|PRIVATE_FINDING_EVIDENCE|deduction/);
});

test("read-only publication readiness never renders mutation or confirmation controls", () => {
  const gate = livePublicationGate({
    deadlinePassed: true,
    processingPending: false,
    reviewPending: 0,
  });
  for (const loading of [false, true]) {
    const html = renderToStaticMarkup(
      createElement(PublishGate, { gate, readOnly: true, confirming: true, loading }),
    );
    assert.doesNotMatch(html, /<button|Confirm publication|Publish final grades|role="group"/);
    if (!loading) {
      assert.match(html, /Readiness checks complete/);
      assert.match(html, /This does not indicate whether results have already been published/);
      assert.match(html, /Pending reviews: 0/);
    }
  }
});

test("already-published confirmation is terminal without inventing publication metadata", () => {
  const html = renderToStaticMarkup(
    createElement(PublishGate, {
      gate: livePublicationGate({
        deadlinePassed: true,
        processingPending: false,
        reviewPending: 0,
      }),
      alreadyPublished: true,
    }),
  );
  assert.match(html, /Already published/);
  assert.match(html, /Results have already been released/);
  assert.doesNotMatch(html, /<button|<time|UTC|Publication complete|publishedBy/);
});

test("student lab view keeps sample tests and drops hidden tests", () => {
  const lab = projectStudentLab({
    id: labId,
    classId: "2c1b7b37-1a0f-4e4e-b3f2-6d8f8f0f2f12",
    title: "Sort and merge",
    statement: "Sort the numbers.",
    opensAt: "2026-11-20T04:00:00.000Z",
    deadline: "2026-11-25T15:00:00.000Z",
    revision: 1,
    modelNotice: "A person approves every deduction.",
    constraints: [{ id: "C1", text: "Do not call `std::sort`.", deduction: 3 }],
    limits: { cpuSeconds: 1, memoryMiB: 256 },
    sampleTests: [
      { id: "sample", input: "1\n", expectedOutput: "1\n", sample: true },
      { id: "hidden", input: "secret-input", expectedOutput: "secret-output", sample: false },
    ],
    hiddenTests: [{ id: "other", input: "secret-input", expectedOutput: "secret-output" }],
    findings: [{ evidence: [{ text: "secret-input" }] }],
  });
  assert.deepEqual(lab.sampleTests, [{ id: "sample", input: "1\n", expectedOutput: "1\n" }]);
  assert.equal(lab.modelNotice, "A person approves every deduction.");
  assert.equal(JSON.stringify(lab).includes("secret-input"), false);
  assert.equal(JSON.stringify(lab).includes("secret-output"), false);
  assert.equal("findings" in lab, false);
  assert.equal("hiddenTests" in lab, false);
});

test("publish gate stays disabled while pending reviews remain", () => {
  const gate = livePublicationGate({
    reviewPending: 3,
    processingPending: false,
    deadlinePassed: true,
  });
  const html = renderToStaticMarkup(createElement(PublishGate, { gate }));
  assert.equal(gate.publishable, false);
  assert.match(html, /<button[^>]*disabled/);
  assert.match(html, /Publish lab/);
  assert.match(html, /Publication blocked/);
  assert.match(html, /Every review must be resolved/);
  assert.match(html, /\b3\b/);
});

test("publish gate blocks unfinished processing, an unloaded deadline and an open lab", () => {
  const processing = livePublicationGate({
    reviewPending: 0,
    processingPending: true,
    deadlinePassed: true,
  });
  const processingHtml = renderToStaticMarkup(createElement(PublishGate, { gate: processing }));
  assert.equal(processing.publishable, false);
  assert.match(processingHtml, /<button[^>]*disabled/);
  assert.match(processingHtml, /Processing incomplete/);

  const deadlineUnknown = livePublicationGate({
    reviewPending: 0,
    processingPending: false,
    deadlinePassed: null,
  });
  assert.equal(deadlineUnknown.publishable, false);
  assert.match(deadlineUnknown.explanation, /deadline has not been loaded/);

  const stillOpen = livePublicationGate({
    reviewPending: 0,
    processingPending: false,
    deadlinePassed: false,
  });
  assert.equal(stillOpen.publishable, false);
  assert.match(stillOpen.explanation, /deadline has not passed/);
});

test("a ready gate requires a deliberate confirmation and shows keyboard controls", () => {
  const gate = livePublicationGate({
    reviewPending: 0,
    processingPending: false,
    deadlinePassed: true,
  });
  const ready = renderToStaticMarkup(createElement(PublishGate, { gate }));
  assert.equal(gate.publishable, true);
  assert.match(ready, /Ready to publish/);
  assert.doesNotMatch(ready, /<button[^>]*disabled[^>]*>Publish lab/);
  assert.match(ready, /Publish lab/);

  const confirming = renderToStaticMarkup(
    createElement(PublishGate, { gate, confirming: true, onConfirm: () => {} }),
  );
  assert.match(confirming, /Confirm publication/);
  assert.match(confirming, /It cannot be undone/);
  assert.match(confirming, /Publish final grades/);
  assert.match(confirming, /Press Escape to cancel/);

  const busy = renderToStaticMarkup(
    createElement(PublishGate, { gate, confirming: true, pending: true }),
  );
  assert.match(busy, /Publishing…/);
  assert.match(busy, /<button[^>]*disabled[^>]*>Publishing…/);
});

test("a server refusal is displayed and never becomes a published state", () => {
  const gate = livePublicationGate({
    reviewPending: 0,
    processingPending: false,
    deadlinePassed: true,
  });
  const html = renderToStaticMarkup(
    createElement(PublishGate, {
      gate,
      error: new ApiProblem({
        type: "https://leetkob.example/problems/reviews-pending",
        title: "Reviews pending",
        status: 409,
        detail: "All required reviews must be resolved before marks can be published.",
        instance: `/v2/labs/${labId}/publish`,
      }),
    }),
  );
  assert.match(html, /All required reviews must be resolved/);
  assert.equal(html.includes("Publication complete"), false);
  assert.match(html, /Publish lab/);
});

test("a completed publication reports its server timestamp", () => {
  const gate = livePublicationGate({
    reviewPending: 0,
    processingPending: false,
    deadlinePassed: true,
  });
  const html = renderToStaticMarkup(
    createElement(PublishGate, {
      gate,
      published: {
        labId,
        status: "published",
        publishedAt: "2026-11-30T10:15:00.000Z",
        publishedBy: "ta-1",
      },
    }),
  );
  assert.match(html, /Publication complete/);
  assert.match(html, /visible to students in this class/);
  assert.match(html, /30 Nov 2026/);
  assert.doesNotMatch(html, />Publish lab</);
});

test("a failed API call renders a connection error and no judged submission", () => {
  const html = renderToStaticMarkup(createElement(LiveError, { error: new ApiConnectionError() }));
  assert.match(html, /Could not reach the API/);
  assert.doesNotMatch(html, /queued|judged|Accepted/);
});

test("logout clears the session token and the protected cache", () => {
  const store = new Map<string, string>([
    [CSRF_STORAGE_KEY, "csrf-token"],
    ["unrelated", "keep"],
  ]);
  const records = ["submitted source", "review evidence"];
  clearProtectedSession(
    {
      removeItem(key: string) {
        store.delete(key);
      },
    },
    {
      clear() {
        records.length = 0;
      },
    },
  );
  assert.equal(store.has(CSRF_STORAGE_KEY), false);
  assert.equal(store.get("unrelated"), "keep");
  assert.deepEqual(records, []);
});

test("live client paths are published OpenAPI paths", () => {
  const spec = JSON.parse(
    readFileSync(new URL("../../../docs/contract/pa3-openapi.json", import.meta.url), "utf8"),
  ) as { paths: Record<string, unknown> };
  for (const template of Object.values(liveApiPathTemplates)) {
    assert.equal(Object.hasOwn(spec.paths, template), true, template);
  }
});

test("extractSourceEvidenceOptions preserves original indentation and skips empty lines", () => {
  const source = "#include <algorithm>\r\n\r\nint main() {\r\n  std::sort(a, a + n);\r\n}\r\n";
  assert.deepEqual(extractSourceEvidenceOptions(source), [
    { line: 1, text: "#include <algorithm>" },
    { line: 3, text: "int main() {" },
    { line: 4, text: "  std::sort(a, a + n);" },
    { line: 5, text: "}" },
  ]);
});

test("extractSourceEvidenceOptions limits each line to 4096 UTF-8 bytes", () => {
  const ascii = "a".repeat(4096);
  const accented = "é".repeat(2048);
  const emoji = "😀".repeat(1024);
  const source = [ascii, accented, accented + "a", emoji, emoji + "a"].join("\r\n");
  assert.deepEqual(extractSourceEvidenceOptions(source), [
    { line: 1, text: ascii },
    { line: 2, text: accented },
    { line: 4, text: emoji },
  ]);
});

test("infrastructure-failed is documented in OpenAPI and rendered as a system error, never a student verdict", () => {
  const spec = JSON.parse(
    readFileSync(new URL("../../../docs/contract/pa3-openapi.json", import.meta.url), "utf8"),
  ) as { components: { schemas: { SubmissionState: { enum: string[] } } } };
  assert.ok(spec.components.schemas.SubmissionState.enum.includes("infrastructure-failed"));

  const projected = projectStudentStatus({
    id: submissionId,
    labId,
    state: "infrastructure-failed",
    receivedAt: "2026-11-24T01:00:00.000Z",
  });
  assert.deepEqual(projected, {
    id: submissionId,
    labId,
    state: "infrastructure-failed",
    receivedAt: "2026-11-24T01:00:00.000Z",
  });

  assert.throws(() =>
    projectStudentStatus({
      id: submissionId,
      labId,
      state: "infrastructure-failed",
      receivedAt: "2026-11-24T01:00:00.000Z",
      judge: { verdict: "RE", tests: [] },
    }),
  );

  const html = renderToStaticMarkup(
    createElement(StudentSubmissionStatus, {
      payload: projected,
    }),
  );
  assert.match(html, /not an error in your code/i);
  assert.match(html, /resubmit|teaching assistant/i);
  assert.doesNotMatch(html, /Overall verdict|>AC<|>WA<|>TLE<|>CE<|>RE<|>MLE</);
});
