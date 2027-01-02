import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { requireState, uuid } from "./api-checks.mjs";
import { inspectTrace, checkDashboard, checkFindings } from "./trace-checks.mjs";

export const workerCommand =
  /^(?:(?:trace|deepseek|q1)(?: [12])?|d1|g4|g5|worker(?: start| stop)?)$/;

// Capture the promise immediately. A slow response body cannot overwrite a later
// receipt. A new TA lab invalidates both the receipts and the Q1 observations.
export function watchReceipts(pages, origin) {
  const receipts = new Map();
  for (const who of ["first", "second"]) {
    pages[who].on("response", (response) => {
      const url = new URL(response.url());
      const lab = url.pathname.split("/")[3];
      if (
        response.status() !== 202 ||
        response.request().method() !== "POST" ||
        !uuid.test(lab) ||
        url.href !== origin + "/v2/labs/" + lab + "/submissions"
      )
        return;
      const body = response
        .json()
        .then(({ id, labId, state }) =>
          typeof id === "string" && uuid.test(id) && labId === lab && state === "queued"
            ? id
            : null,
        )
        .catch(() => null);
      receipts.set(who, { lab, body });
    });
  }
  return receipts;
}

function fixture(command, first) {
  const pair = command === "d1" ? ["own-sort", "sort"] : ["merge", "injection"];
  const name = pair[first ? 0 : 1];
  return readFileSync(new URL("../e2e/fixtures/" + name + ".cpp", import.meta.url), "utf8");
}

export async function probe(command, { id: lab, call, worker, receipts }) {
  const [action, number] = command.split(" ");
  const who = number === "1" ? "first" : "second";
  if (action === "q1") requireState(worker, "Q1 requires the disposable local Compose project.");
  const receipt = receipts.get(who);
  const id = await receipt?.body;
  requireState(
    id && receipt.lab === lab,
    "Submit from the selected student window in this new lab first.",
  );
  async function get(actor, path, expectedSource) {
    const response = await call(actor, path, false, expectedSource);
    requireState(receipts.get(who) === receipt, "Submission changed. Retry the check.");
    requireState(
      response.status === 200 && response.media === "application/json" && response.body,
      "Cannot read " + path + ". Check sign-in and wait for processing.",
    );
    return response.body;
  }
  const detail = await get(who, "/submissions/" + id);
  requireState(detail.id === id && detail.labId === lab, "Submission or lab mismatch.");
  if (action === "q1") {
    if (detail.state === "queued" && !detail.judge) {
      worker.verifyJob(id, true);
      receipt.queued = true;
      return [
        "QUEUED · Submission " + id,
        "202 · worker stopped · one pending job · attempt 0 · no verdict. Start the worker and repeat q1.",
      ];
    }
    requireState(receipt.queued, "Observe q1 for this receipt while the worker is stopped first.");
    worker.verifyJob(id, false);
  }
  requireState(
    detail.state === "judged" &&
      detail.judge?.verdict === "AC" &&
      detail.judge.tests?.length === 3 &&
      detail.judge.tests.every((t) => t.verdict === "AC") &&
      new Set(detail.judge.tests.map((t) => t.id)).size === 3,
    "Wait for AC on the three sorting tests.",
  );
  const trace = await get("observer", "/operations/submissions/" + id);
  const { rows, models, traceId } = inspectTrace(id, trace);
  if (action === "q1")
    return [
      ...rows,
      "PASS Q1 · Same queued receipt · one judge attempt · one AC verdict · three tests",
    ];
  const metrics = await get("observer", "/operations/metrics?labId=" + lab);
  const alerts = await get("observer", "/operations/alerts");
  rows.push(...checkDashboard(lab, metrics, alerts));
  if (action !== "trace") {
    const first = who === "first";
    const page = await get("ta", "/labs/" + lab + "/reviews?limit=100", fixture(action, first));
    requireState(
      page.nextCursor === null && page.processingPending === false,
      "Wait for a complete single demo review page.",
    );
    const items = page.items.filter((f) => f.submissionId === id && f.labId === lab);
    rows.push(...checkFindings(action, items, models, first, metrics));
    if (action === "d1" && worker) {
      worker.verifyHardRules(id, traceId);
      rows.push("Offline worker log · Bare, Header, Qualified · no model events");
    }
  }
  return rows;
}
