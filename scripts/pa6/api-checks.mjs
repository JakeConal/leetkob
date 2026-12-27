// Only the five rubric cases. Commands never supply a URL, role, lab or deduction ID.
import { randomUUID } from "node:crypto";

export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const problem = "https://leetkob.example/problems/";
const names = { ta: "TA A", other: "TA B", first: "SV A1", second: "SV A2" };

export function approvedLab(body, classId) {
  return body?.classId === classId && typeof body.id === "string" && uuid.test(body.id)
    ? body.id
    : null;
}

export function matchesAccount(me, actor) {
  return (
    me?.user?.id === actor.id &&
    me.user.role === actor.role &&
    Array.isArray(me.classes) &&
    (actor.role === "admin" || me.classes.length === actor.classes.length) &&
    actor.classes.every((id) => me.classes.some((c) => c.id === id))
  );
}

export class CheckError extends Error {}
export class Confirmation extends CheckError {}
export function requireState(ok, message) {
  if (!ok) throw new CheckError(message);
}

function verifyProblem(response, status, reason, step) {
  const { body, media } = response;
  const expected = body?.type === problem + reason;
  const observed = [
    "role-required",
    "csrf-rejected",
    "resource-not-found",
    "deduction-not-found",
    "grade-not-found",
    "grades-not-published",
    "reviews-pending",
    "lab-still-open",
    "authentication-required",
  ].find((label) => body?.type === problem + label);
  requireState(
    response.status === status &&
      media === "application/problem+json" &&
      body?.status === status &&
      expected,
    step +
      " · HTTP " +
      response.status +
      (observed ? " " + observed : "") +
      " · expected " +
      status +
      " " +
      reason +
      ". Stop and check the session and lab.",
  );
}

export async function runCheck(command, { id, classId, actors, call }) {
  requireState(
    typeof id === "string" && uuid.test(id),
    "Create and open a lab in the TA A window first.",
  );
  const lab = "/labs/" + id;
  const grade = lab + "/grades/me";
  const rows = [];
  async function get(who, path) {
    const r = await call(who, path);
    requireState(
      r.status === 200 && r.media === "application/json" && r.body,
      names[who] + " · GET /v2" + path + " · HTTP " + r.status + " · cannot verify state.",
    );
    return r.body;
  }
  async function denied(who, path, status, reason, post = false) {
    const step = names[who] + " · " + (post ? "POST" : "GET") + " /v2" + path;
    verifyProblem(await call(who, path, post), status, reason, step);
    rows.push(step + " → " + status + " " + reason);
  }
  async function unpublished() {
    verifyProblem(await call("second", grade), 404, "grade-not-found", "SV A2 · unpublished grade");
  }
  async function earlyAppeal(who) {
    // A deduction has no public ID before Publish.
    await denied(who, "/deductions/" + randomUUID() + "/appeals", 404, "deduction-not-found", true);
  }
  async function noAppeals() {
    verifyProblem(
      await call("ta", lab + "/appeals"),
      409,
      "grades-not-published",
      "TA A · unpublished appeals",
    );
  }
  const target = await get("ta", lab);
  requireState(approvedLab(target, classId) === id, "Expected the new lab in class A.");
  const reviews = lab + "/reviews";
  const publish = lab + "/publish";
  if (command === "t1") {
    await get("ta", reviews);
    await denied("other", lab, 404, "resource-not-found");
    await denied("other", reviews, 404, "resource-not-found");
  } else if (command === "a1") {
    await unpublished();
    await noAppeals();
    await earlyAppeal("second");
    await noAppeals();
    await unpublished();
  } else if (command === "a2") {
    const detail = grade + "/detail";
    const before = await get("second", detail);
    const item = before.deductions?.find(
      (d) => d.appeal === null && typeof d.id === "string" && uuid.test(d.id),
    );
    requireState(
      before.labId === id && before.studentId === actors.second.id && item,
      "Publish first. SV A2 needs a deduction without an appeal.",
    );
    await denied("first", "/deductions/" + item.id + "/appeals", 404, "deduction-not-found", true);
    const after = await get("second", detail);
    requireState(
      after.labId === id &&
        after.studentId === actors.second.id &&
        after.deductions?.some((d) => d.id === item.id && d.appeal === null),
      "Appeal state changed. Inspect SV A2.",
    );
  } else {
    const confirm = "h2 " + id.slice(-6);
    requireState(
      command === "h2" || command === confirm || command === "h3",
      "Unknown command or stale confirmation. Type h2 for this lab.",
    );
    requireState(Date.parse(target.deadline) <= Date.now(), "Wait until after the deadline.");
    await unpublished();
    const before = await get("ta", reviews);
    const pending = before.reviewPending;
    requireState(
      before.processingPending === false && Number.isSafeInteger(pending),
      "Wait for processing to complete.",
    );
    if (command !== "h3") {
      requireState(pending > 0, "H2 stopped. No mandatory reviews left.");
      if (command === "h2")
        throw new Confirmation(
          "Pending reviews " +
            pending +
            ". Publish is a real request. Pause all other reviews, then type " +
            confirm,
        );
      await denied("ta", publish, 409, "reviews-pending", true);
    } else {
      requireState(pending === 0, "H3 needs all mandatory reviews completed.");
      // Publish returns role-required for a bad CSRF proof too. The appeal route
      // checks that same proof and rejects invalid ones with csrf-rejected.
      await earlyAppeal("first");
      await denied("first", publish, 403, "role-required", true);
      await denied("other", publish, 404, "resource-not-found", true);
    }
    const after = await get("ta", reviews);
    requireState(
      after.reviewPending === pending && after.processingPending === false,
      "Review state changed.",
    );
    await unpublished();
    rows.push("Pending reviews " + pending + " · grade still unpublished");
  }
  return rows;
}
