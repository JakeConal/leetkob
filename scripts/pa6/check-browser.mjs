import console from "node:console";
import process from "node:process";
import { createInterface } from "node:readline";
import { URL } from "node:url";
import { watchReceipts, probe, workerCommand } from "./worker-checks.mjs";
import { approvedLab, CheckError, Confirmation, matchesAccount, runCheck } from "./api-checks.mjs";

const local = "6f0c1a10-7b21-4a11-8c11-";
const pa5 = "24cf4bd5-aab4-4a3e-af1e-97038f1b";
export function roster(deployed) {
  const a = deployed ? pa5 + "0101" : local + "aaaaaaaaaaaa";
  const b = deployed ? pa5 + "0100" : local + "bbbbbbbbbbbb";
  return {
    ta: { id: deployed ? pa5 + "0300" : local + "222222222222", role: "ta", classes: [a] },
    other: { id: deployed ? pa5 + "0200" : local + "333333333333", role: "ta", classes: [b] },
    first: { id: deployed ? pa5 + "0301" : local + "444444444444", role: "student", classes: [a] },
    second: { id: deployed ? pa5 + "0302" : local + "555555555555", role: "student", classes: [a] },
    admin: { id: local + "111111111111", role: "admin", classes: [a, b] },
    observer: { id: pa5 + "0105", role: "student", classes: [] },
  };
}

// Runs inside the signed-in tab. No cookie, session token, header or error detail
// is returned to the terminal. Fetch does not follow redirects or retry.
async function send({ origin, path, post, expectedSource }) {
  if (globalThis.location.origin !== origin) return null;
  const init = {
    method: post ? "POST" : "GET",
    credentials: "same-origin",
    mode: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(10000),
  };
  if (post) {
    const proof = globalThis.sessionStorage.getItem("leetkob.live.csrf");
    if (!proof?.trim()) return null;
    init.headers = { "X-CSRF-Token": proof, "Idempotency-Key": globalThis.crypto.randomUUID() };
    if (path.endsWith("/appeals")) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify({ explanation: "Please check this deduction." });
    }
  }
  const response = await globalThis.fetch(origin + "/v2" + path, init);
  const media = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const status = response.status;
  const data = await response.json().catch(() => null);
  // Playwright serializes send into the page, so the projection stays inside it.
  function project() {
    if (!data) return null;
    if (!response.ok) return { status: data.status, type: data.type };
    if (post) return null;
    if (path === "/auth/me")
      return {
        user: { id: data.user?.id, role: data.user?.role },
        classes: data.classes?.map((c) => ({ id: c.id })),
      };
    if (path.startsWith("/operations/")) return data;
    if (expectedSource) {
      return {
        processingPending: data.processingPending,
        nextCursor: data.nextCursor === null ? null : true,
        items: data.items.map((f) => ({
          submissionId: f.submissionId,
          labId: f.labId,
          constraintId: f.constraintId,
          sourceKind: f.sourceKind,
          checkerVerdict: f.checkerVerdict,
          deduction: f.deduction,
          unsureCause: f.unsureCause,
          requiredReview: f.requiredReview,
          lines: f.evidence?.map((e) => e.line) ?? [],
          fixture: f.source === expectedSource,
        })),
      };
    }
    return {
      id: data.id,
      state: data.state,
      judge: data.judge,
      classId: data.classId,
      deadline: data.deadline,
      processingPending: data.processingPending,
      reviewPending: data.reviewPending,
      labId: data.labId,
      studentId: data.studentId,
      deductions: data.deductions?.map((d) => ({
        id: d.id,
        appeal: d.appeal === null ? null : true,
      })),
    };
  }
  return { status, media, body: project() };
}

export async function checkIdentity(page, origin, actor) {
  const me = await page.evaluate(send, { origin, path: "/auth/me" });
  if (me?.status !== 200 || !matchesAccount(me.body, actor))
    throw new CheckError("Check the signed-in account, role and class in each window.");
}

export function watchLab(pages, origin, actors, worker) {
  const receipts = pages.observer ? watchReceipts(pages, origin) : new Map();
  const [classId] = actors.ta.classes;
  const creation = origin + "/v2/classes/" + classId + "/labs";
  let latest = Promise.resolve(null);
  pages.ta.on("response", (response) => {
    if (
      response.url() === creation &&
      response.request().method() === "POST" &&
      response.status() === 201
    ) {
      receipts.clear();
      latest = response
        .json()
        .then((data) => approvedLab(data, classId))
        .catch(() => null);
    }
  });
  let confirmationFor;
  return async (command) => {
    const creationSeen = latest;
    const confirmed = confirmationFor === creationSeen;
    confirmationFor = undefined;
    if (command === "worker" || command === "worker start" || command === "worker stop") {
      if (!worker) throw new CheckError("Worker control is local only.");
      return worker.control(command);
    }
    const id = await creationSeen;
    const viewingLab = () => {
      const url = new URL(pages.ta.url());
      const path = "/live/labs/" + id;
      return (
        latest === creationSeen &&
        url.origin === origin &&
        (url.pathname === path || url.pathname.startsWith(path + "/"))
      );
    };
    if (!id || !viewingLab())
      throw new CheckError("Open the latest lab created in this TA A window.");
    async function call(who, path, post, expectedSource) {
      const page = pages[who];
      await checkIdentity(page, origin, actors[who]);
      if (!viewingLab()) throw new CheckError("TA A changed lab. Check its state.");
      const result = await page.evaluate(send, { origin, path, post, expectedSource });
      if (!viewingLab()) throw new CheckError("TA A changed lab. Check its state.");
      if (!result) throw new CheckError("Wrong origin or missing session. Sign in again.");
      return result;
    }
    if (workerCommand.test(command)) {
      const options = { id, call, worker, receipts };
      if (command === "d1") {
        const first = receipts.get("first");
        const rows = [...(await probe("d1 1", options)), ...(await probe("d1 2", options))];
        if (first !== receipts.get("first")) throw new CheckError("Submission changed. Repeat d1.");
        return rows;
      }
      return probe(command, options);
    }
    if (command.startsWith("h2 ") && !confirmed)
      throw new CheckError("Type h2 first to inspect the current lab.");
    try {
      return await runCheck(command, { id, classId, actors, call });
    } catch (error) {
      if (error instanceof Confirmation) confirmationFor = creationSeen;
      throw error;
    }
  };
}

async function printResult(command, run) {
  try {
    const rows = await run(command);
    if (!command.startsWith("q1")) console.log("PASS " + command.split(" ")[0].toUpperCase());
    console.log(rows.join("\n"));
  } catch (error) {
    console.log(
      error instanceof Confirmation ? "CONFIRM ·" : "NOT VERIFIED ·",
      error instanceof CheckError
        ? error.message
        : "Request interrupted. Check the lab before continuing.",
    );
  }
}

export async function consoleChecks(browser, origin, pages, actors, worker) {
  const run = watchLab(pages, origin, actors, worker);
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  browser.once("disconnected", () => input.close());
  console.log("Keep TA A on the new lab. Type one command at a time.");
  console.log(
    "t1  TA B reads · a1  early appeal · h2  pending reviews · h3  forbidden Publish · a2  peer appeal · quit",
  );
  console.log("trace [1|2] · deepseek [1|2] · d1 · g4 · g5 · default SV2 · read-only");
  if (worker)
    console.log("Local only · worker · worker stop · q1 [1|2] · worker start · repeat q1");
  try {
    for await (const line of input) {
      const command = line.trim().toLowerCase();
      if (command === "quit") break;
      if (!workerCommand.test(command) && !/^(?:t1|a1|h2(?: [a-f0-9]{6})?|h3|a2)$/.test(command)) {
        console.log("Choose a listed command or quit.");
        continue;
      }
      await printResult(command, run);
    }
  } finally {
    input.close();
  }
}
