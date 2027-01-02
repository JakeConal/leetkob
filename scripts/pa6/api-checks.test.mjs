import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import test from "node:test";
import { roster, watchLab } from "./check-browser.mjs";
import { runCheck, approvedLab, matchesAccount, Confirmation } from "./api-checks.mjs";

const id = randomUUID();
const classId = randomUUID();
const students = { first: { id: randomUUID() }, second: { id: randomUUID() } };
const deduction = randomUUID();
const problem = (status, reason) => ({
  status,
  media: "application/problem+json",
  body: { status, type: "https://leetkob.example/problems/" + reason },
});
function fixture(overrides = {}) {
  const writes = [];
  let reviewReads = 0;
  const call = async (who, path, post) => {
    if (post) {
      writes.push([who, path]);
      return overrides.post ?? problem(404, "deduction-not-found");
    }
    if (path.endsWith("/reviews") && ++reviewReads === 2 && overrides.after) return overrides.after;
    if (path.endsWith("/grades/me")) return problem(404, "grade-not-found");
    if (path.endsWith("/appeals")) return problem(409, "grades-not-published");
    if (who === "other") return problem(404, "resource-not-found");
    return {
      status: 200,
      media: "application/json",
      body: {
        id,
        classId,
        deadline: "2025-01-01T00:00:00Z",
        reviewPending: 1,
        processingPending: false,
        labId: id,
        studentId: students.second.id,
        deductions: [{ id: deduction, appeal: null }],
        ...overrides.data,
      },
    };
  };
  return { writes, run: (cmd) => runCheck(cmd, { id, classId, actors: students, call }) };
}

test("only the expected synthetic class, account and newly created UUID are eligible", () => {
  const actor = { id: students.first.id, role: "student", classes: [classId] };
  const me = { user: { id: actor.id, role: actor.role }, classes: [{ id: classId }] };
  assert(matchesAccount(me, actor));
  assert(!matchesAccount({ ...me, classes: [] }, actor));
  assert(!matchesAccount({ ...me, user: { ...me.user, id: students.second.id } }, actor));
  assert(!matchesAccount({ ...me, user: { ...me.user, role: "ta" } }, actor));
  assert.equal(approvedLab({ id, classId }, classId), id);
  for (const value of [null, {}, { id: "../publish", classId }, { id, classId: randomUUID() }])
    assert.equal(approvedLab(value, classId), null);
});

test("wrong phase, invalid target or missing confirmation cannot send Publish", async () => {
  for (const data of [
    { processingPending: true },
    { reviewPending: 0 },
    { deadline: "invalid" },
    { deadline: "2999-01-01T00:00:00Z" },
    { classId: randomUUID() },
  ]) {
    const { writes, run } = fixture({ data });
    await assert.rejects(run("h2 " + id.slice(-6)));
    assert.equal(writes.length, 0);
  }
  const { writes, run } = fixture();
  for (const cmd of ["h2", "h2 wrong", "h3", "post /v2/anything"]) await assert.rejects(run(cmd));
  assert.equal(writes.length, 0);
});

test("a generic denial, wrong problem, expired login or accidental success never passes", async () => {
  for (const post of [
    problem(409, "lab-still-open"),
    problem(401, "authentication-required"),
    { ...problem(409, "reviews-pending"), status: 403 },
    { ...problem(409, "reviews-pending"), media: "application/json" },
    { status: 200, body: { detail: "private value" } },
  ]) {
    const { writes, run } = fixture({ post });
    await assert.rejects(run("h2 " + id.slice(-6)), (e) => !e.message.includes("private value"));
    assert.equal(writes.length, 1);
  }
});

test("A1 uses an unissued ID, A2 uses only the second student's actual deduction", async () => {
  const { writes, run } = fixture();
  await run("a1");
  assert.equal(writes[0][0], "second");
  assert.notEqual(writes[0][1], "/deductions/" + deduction + "/appeals");
  await run("a2");
  assert.deepEqual(writes[1], ["first", "/deductions/" + deduction + "/appeals"]);
  for (const data of [
    { studentId: students.first.id },
    { labId: randomUUID() },
    { deductions: [] },
    { deductions: [{ id: deduction, appeal: {} }] },
  ]) {
    const f = fixture({ data });
    await assert.rejects(f.run("a2"));
    assert.equal(f.writes.length, 0);
  }
});

test("H3 cannot mistake bad CSRF for the student's role denial", async () => {
  const { run, writes } = fixture({
    data: { reviewPending: 0 },
    post: problem(403, "role-required"),
  });
  await assert.rejects(run("h3"), /deduction-not-found/);
  assert.equal(writes.length, 1);
  assert.match(writes[0][1], /\/appeals$/);
});

test("Admin may see additional classes, but TA B must not belong to class A", () => {
  const extra = randomUUID();
  const me = { user: { id, role: "admin" }, classes: [{ id: classId }, { id: extra }] };
  assert(matchesAccount(me, { ...me.user, classes: [classId] }));
  me.user.role = "ta";
  assert(!matchesAccount(me, { ...me.user, classes: [extra] }));
});

test("changed review state prevents a pass after a correct denial", async () => {
  const post = problem(409, "reviews-pending");
  const after = {
    status: 200,
    media: "application/json",
    body: { reviewPending: 0, processingPending: false },
  };
  await fixture({ post }).run("h2 " + id.slice(-6));
  await assert.rejects(fixture({ post, after }).run("h2 " + id.slice(-6)), /Review state changed/);
});

test("H2 binds one confirmation to the newest class A creation and open TA window", async () => {
  const origin = "http://127.0.0.1:31962";
  const actors = roster(false);
  const [a] = actors.ta.classes;
  const ta = new EventEmitter();
  const pages = { ta, second: {} };
  let location = origin + "/live/labs/" + id;
  ta.url = () => location;
  const run = watchLab(pages, origin, actors);
  let posts = 0;
  for (const [name, page] of Object.entries(pages)) {
    page.evaluate = async (_, request) => {
      const actor = actors[name];
      const ok = (body) => ({ status: 200, media: "application/json", body });
      if (request.path === "/auth/me") return ok({ user: actor, classes: [{ id: a }] });
      if (request.post) {
        posts++;
        return problem(409, "reviews-pending");
      }
      if (request.path.endsWith("/grades/me")) return problem(404, "grade-not-found");
      return ok({
        id,
        classId: a,
        deadline: "2025-01-01T00:00:00Z",
        reviewPending: 2,
        processingPending: false,
      });
    };
  }
  const created = (which, base = origin) =>
    ta.emit("response", {
      url: () => base + "/v2/classes/" + a + "/labs",
      request: () => ({ method: () => "POST" }),
      status: () => 201,
      json: async () => ({ id: which, classId: a }),
    });
  const confirm = "h2 " + id.slice(-6);
  await assert.rejects(run("h2"), /latest lab/);
  created(id, "https://wrong.invalid");
  await assert.rejects(run("h2"), /latest lab/);
  created(id);
  await assert.rejects(run(confirm), /first/);
  await assert.rejects(run("h2"), Confirmation);
  created(randomUUID());
  await assert.rejects(run(confirm), /latest lab/);
  created(id);
  await assert.rejects(run("h2"), Confirmation);
  location = origin + "/live/dashboard";
  await assert.rejects(run(confirm), /latest lab/);
  assert.equal(posts, 0);
  location = origin + "/live/labs/" + id + "/reviews";
  await assert.rejects(run("h2"), Confirmation);
  await run(confirm);
  await assert.rejects(run(confirm), /first/);
  assert.equal(posts, 1);
});
