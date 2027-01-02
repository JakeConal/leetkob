import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ApiProblem,
  ContractError,
  isGradeNotFound,
  parseMyGrade,
  parsePublication,
  publishLab,
  readMyGrade,
} from "../lib/live/api.js";
import { liveApi } from "../lib/live/paths.js";
import { PublishedResultView } from "../components/live/published-result-view.js";

const labId = "1b0a6a26-0f9e-4d3d-a2e1-5c7f7e9e1f01";

test("publish sends an empty, CSRF-protected, idempotent request", async (t) => {
  let request: { input: string; init: RequestInit | undefined } | undefined;
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    request = { input, init };
    return Response.json({
      labId,
      status: "published",
      publishedAt: "2026-11-30T10:15:00.000Z",
      publishedBy: "ta-1",
    });
  });

  const publication = await publishLab(labId, "csrf-token", "publish-key-0001");
  assert.deepEqual(publication, {
    labId,
    status: "published",
    publishedAt: "2026-11-30T10:15:00.000Z",
    publishedBy: "ta-1",
  });
  assert.equal(request?.input, `/v2/labs/${labId}/publish`);
  assert.equal(request?.init?.method, "POST");
  assert.equal(request?.init?.body, undefined);
  assert.equal(request?.init?.credentials, "include");
  assert.equal(request?.init?.cache, "no-store");
  const headers = new Headers(request?.init?.headers);
  assert.equal(headers.get("X-CSRF-Token"), "csrf-token");
  assert.equal(headers.get("Idempotency-Key"), "publish-key-0001");
  assert.equal(headers.has("content-type"), false);
});

test("a direct API refusal is surfaced as a problem, not a publication", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      {
        type: "https://leetkob.example/problems/reviews-pending",
        title: "Reviews pending",
        status: 409,
        detail: "All required reviews must be resolved before marks can be published.",
        instance: `/v2/labs/${labId}/publish`,
      },
      { status: 409 },
    ),
  );

  await assert.rejects(publishLab(labId, "csrf-token", "publish-key-0002"), (error: unknown) => {
    assert.equal(error instanceof ApiProblem, true);
    assert.equal((error as ApiProblem).status, 409);
    assert.match((error as ApiProblem).problem.type, /reviews-pending$/);
    assert.match((error as ApiProblem).message, /All required reviews/);
    return true;
  });
});

test("a success response that is not a publication is rejected", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ labId, status: "open", publishedAt: "2026-11-30T10:15:00.000Z" }),
  );
  await assert.rejects(publishLab(labId, "csrf-token", "publish-key-0003"), ContractError);
});

test("grades/me before publication is grade-not-found, not a missing lab", async (t) => {
  let request: { input: string; init: RequestInit | undefined } | undefined;
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    request = { input, init };
    assert.equal(input, `/v2/labs/${labId}/grades/me`);
    return Response.json(
      {
        type: "https://leetkob.example/problems/grade-not-found",
        title: "Grade not found",
        status: 404,
        detail: "No published grade is visible to this account.",
        instance: `/v2/labs/${labId}/grades/me`,
      },
      { status: 404 },
    );
  });

  await assert.rejects(readMyGrade(labId, controller.signal), (error: unknown) => {
    assert.equal(isGradeNotFound(error), true);
    return true;
  });
  assert.equal(request?.init?.method, "GET");
  assert.equal(request?.init?.credentials, "include");
  assert.equal(request?.init?.cache, "no-store");
  assert.equal(request?.init?.signal, controller.signal);
  assert.equal(new Headers(request?.init?.headers).has("X-CSRF-Token"), false);
  assert.equal(
    isGradeNotFound(
      new ApiProblem({
        type: "https://leetkob.example/problems/lab-not-found",
        title: "Lab not found",
        status: 404,
        detail: "The requested lab does not exist.",
        instance: `/v2/labs/${labId}`,
      }),
    ),
    false,
  );
});

test("the owner projection keeps only the published grade and confirmed deductions", () => {
  const view = parseMyGrade({
    labId,
    grade: "7.00",
    formulaGrade: "7.00",
    deductions: [{ constraintId: "C1", amount: "3.00", reason: "Confirmed by the TA." }],
    unexpectedFutureMember: "ignored",
  });
  assert.deepEqual(view, {
    labId,
    grade: "7.00",
    formulaGrade: "7.00",
    deductions: [{ constraintId: "C1", amount: "3.00", reason: "Confirmed by the TA." }],
  });
  assert.equal("unexpectedFutureMember" in view, false);

  const valid = {
    labId,
    grade: "7.00",
    formulaGrade: "7.00",
    deductions: [{ constraintId: "C1", amount: "3.00", reason: "Confirmed." }],
  };
  for (const key of [
    "checkerVerdict",
    "evidence",
    "source",
    "unsureCause",
    "decision",
    "findings",
    "requiredReview",
    "sample",
    "sampleMembership",
    "sampleTests",
    "reviewHistory",
    "provenance",
    "modelCall",
    "modelVerdict",
    "provisionalDeduction",
    "deduction",
  ]) {
    assert.throws(() => parseMyGrade({ ...valid, [key]: "secret" }), ContractError, key);
  }
  assert.throws(
    () =>
      parseMyGrade({
        ...valid,
        deductions: [{ ...valid.deductions[0], evidence: [{ line: 4, text: "SECRET_EVIDENCE" }] }],
      }),
    ContractError,
  );
  assert.throws(
    () => parseMyGrade({ labId, grade: "7", formulaGrade: "7.00", deductions: [] }),
    ContractError,
  );
  assert.throws(() => parsePublication({ labId, status: "published" }), ContractError);
});

test("before publication the result view shows no grade or deduction", () => {
  const html = renderToStaticMarkup(createElement(PublishedResultView, { labId, grade: null }));
  assert.match(html, /No published grade yet/);
  assert.match(html, /Nothing is deducted before publication/);
  assert.doesNotMatch(html, /live-result-grade/);
  assert.equal(html.includes("7.00"), false);
  assert.equal(html.includes("Deduction</th>"), false);
});

test("after publication the result view shows confirmed deductions only", () => {
  const grade = parseMyGrade({
    labId,
    grade: "7.00",
    formulaGrade: "7.00",
    deductions: [{ constraintId: "C1", amount: "3.00", reason: "Confirmed by the TA." }],
  });
  const html = renderToStaticMarkup(createElement(PublishedResultView, { labId, grade }));
  assert.match(html, /7\.00/);
  assert.match(html, /3\.00/);
  assert.match(html, /C1/);
  assert.match(html, /Confirmed by the TA/);
  assert.equal(html.includes("SECRET_EVIDENCE"), false);
  assert.equal(html.includes("checker"), false);
  assert.equal(html.includes("evidence"), false);
  assert.equal(html.includes("unsure"), false);
  assert.equal(html.includes("sample"), false);
});

test("publication and owner-result paths are part of the v2 contract", () => {
  const spec = readFileSync(
    new URL("../../../docs/contract/v2/openapi.yaml", import.meta.url),
    "utf8",
  );
  assert.match(spec, /^ {2}\/v2\/labs\/\{labId\}\/publish:/m);
  assert.match(spec, /^ {2}\/v2\/labs\/\{labId\}\/grades\/me:/m);
  assert.equal(liveApi.publish(labId), `/v2/labs/${labId}/publish`);
  assert.equal(liveApi.myGrade(labId), `/v2/labs/${labId}/grades/me`);
});
