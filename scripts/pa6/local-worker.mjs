// Only run.mjs supplies this capability, bound to its disposable offline Compose project.
import { CheckError } from "./api-checks.mjs";

export function localWorker(compose, changeWorker) {
  const sql = (query) =>
    compose(
      "exec",
      "-T",
      "postgres",
      "psql",
      "-XAt",
      "-U",
      "leetkob_local",
      "-d",
      "leetkob_local",
      "-c",
      query,
    );
  function status() {
    const state = compose("ps", "--all", "--format", "{{.State}}", "worker");
    if (!["running", "exited"].includes(state)) throw new CheckError("Expected one local worker.");
    return state;
  }
  function control(command) {
    const current = status();
    if (command === "worker") return ["Offline Compose worker · " + current];
    if (command === "worker stop" && current === "running") {
      if (sql("SELECT count(*) FROM jobs WHERE state IN ('pending', 'leased')") !== "0")
        throw new CheckError("Wait for the local queues to drain before stopping the worker.");
      changeWorker("stop");
    } else if (command === "worker start" && current === "exited") {
      changeWorker("start");
    } else throw new CheckError("Check the local worker state with worker.");
    const expected = command === "worker stop" ? "exited" : "running";
    if (status() !== expected)
      throw new CheckError("Local worker did not reach the expected state.");
    return ["Offline Compose worker · " + expected];
  }
  function verifyJob(id, queued) {
    // No interpolation into SQL. Read only counts and job metadata in the temporary DB.
    const records = sql(`SELECT j.submission_id, j.state, j.attempt,
      (SELECT count(*) FROM judge_verdicts v WHERE v.submission_id = j.submission_id),
      (SELECT count(*) FROM judge_result_tests t WHERE t.submission_id = j.submission_id)
      FROM jobs j WHERE j.kind = 'judge'`)
      .split("\n")
      .filter((row) => row.startsWith(id + "|"));
    const expected = queued ? "pending|0|0|0" : "done|1|1|3";
    if (
      records.length !== 1 ||
      records[0] !== id + "|" + expected ||
      status() !== (queued ? "exited" : "running")
    )
      throw new CheckError(
        "Q1 requires one queued job while stopped, then one verdict and three tests after restart.",
      );
  }
  function verifyHardRules(id, traceId) {
    const output = compose("logs", "--no-color", "--no-log-prefix", "--tail", "2000", "worker");
    const events = [];
    for (const line of output.split("\n")) {
      if (!line.includes(id)) continue;
      const event = JSON.parse(line);
      if (event.submissionId === id) events.push(event);
    }
    const hard = events.filter((e) => e.operation === "check.hard_rules");
    if (
      hard.length !== 1 ||
      hard[0].traceId !== traceId ||
      hard[0].status !== "ok" ||
      hard[0].constraintIds?.slice().sort().join(",") !== "Bare,Header,Qualified" ||
      events.some((e) => e.operation?.startsWith("model."))
    )
      throw new CheckError(
        "Missing D1 worker log, incorrect constraint IDs or unexpected model event.",
      );
  }
  return { control, verifyJob, verifyHardRules };
}
