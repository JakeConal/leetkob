import { count, studentCount } from "./api.mjs";

function spread(values) {
  return values.length ? Math.round(Math.max(...values) - Math.min(...values)) : null;
}

export function summarize(run, finishedAt, elapsedMs) {
  const attemptsByStatus = {};
  const failedByStatus = {};
  const verdicts = {};
  const latencies = [];
  const receivedTimes = [];
  let accepted = 0;
  let acknowledged = 0;
  let audited = 0;
  let unresolvedAdmissions = 0;
  let unfinished = 0;
  let confirmedDuplicates = 0;
  let accountsWithDuplicates = 0;
  const students = run.accounts.map((account) => {
    for (const attempt of account.attempts) count(attemptsByStatus, attempt.status);
    const ids = account.ownedIds;
    if (ids) {
      audited++;
      if (ids.length > 1) {
        accountsWithDuplicates++;
        confirmedDuplicates += ids.length - 1;
      }
    }
    const id = account.acknowledgedId ?? ids?.[0] ?? null;
    const row = run.observations.get(id);
    let status;
    let latencyMs = null;
    if (account.acknowledgedId) acknowledged++;
    if (id) {
      accepted++;
      if (row?.receivedAt) receivedTimes.push(Date.parse(row.receivedAt));
      if (row?.state === "judged") {
        status = row.verdict;
        latencyMs = Math.round(row.observedMs - account.firstSentMs);
        latencies.push(latencyMs);
        count(verdicts, row.verdict);
      } else if (row?.state === "infrastructure-failed") {
        status = row.state;
        count(failedByStatus, status);
      } else {
        status = row?.state ?? "result-unobserved";
        unfinished++;
      }
    } else if (!account.firstSentAt || ids) {
      status = account.attempts.at(-1)?.status ?? "not-sent";
      count(failedByStatus, status);
    } else {
      status = "admission-unverified";
      unresolvedAdmissions++;
    }
    return {
      student: account.number,
      firstSentAt: account.firstSentAt,
      attempts: account.attempts,
      acknowledgedId: account.acknowledgedId,
      storedIds: ids,
      historyStatus: account.auditStatus ?? null,
      submissionId: id,
      receivedAt: row?.receivedAt ?? null,
      status,
      verdictObservedAt: row?.state === "judged" ? row.observedAt : null,
      latencyMs,
    };
  });
  const initialSendSpreadMs = spread(
    run.accounts.map((account) => account.firstSentMs).filter(Number.isFinite),
  );
  const initialSent = run.accounts.filter((account) => account.firstSentAt).length;
  latencies.sort((a, b) => a - b);
  const percentile = (fraction) => latencies[Math.ceil(latencies.length * fraction) - 1] ?? null;
  const firstReceived = receivedTimes.length ? Math.min(...receivedTimes) : null;
  const queue =
    run.metrics &&
    Object.fromEntries(
      Object.entries(run.metrics.queue).map(([name, data]) => {
        const end = data.drainedAt && Date.parse(data.drainedAt);
        return [
          name,
          {
            ...data,
            drainMsFromFirstReceipt:
              Number.isFinite(end) && firstReceived !== null && end >= firstReceived
                ? end - firstReceived
                : null,
          },
        ];
      }),
    );
  const failed = Object.values(failedByStatus).reduce((sum, total) => sum + total, 0);
  let http5xx = 0;
  for (const attempts of Object.values(run.requestStatuses)) {
    for (const [status, total] of Object.entries(attempts)) {
      if (Number(status) >= 500 && Number(status) < 600) http5xx += total;
    }
  }
  const versionChanged = Boolean(
    run.startCommit && run.endCommit && run.startCommit !== run.endCommit,
  );
  const passed =
    run.complete &&
    !run.error &&
    initialSent === studentCount &&
    initialSendSpreadMs <= 10_000 &&
    latencies.length === studentCount &&
    confirmedDuplicates === 0 &&
    http5xx === 0 &&
    !versionChanged;
  return {
    event: "load_result",
    status: passed ? "passed" : "failed",
    startedAt: run.startedAt,
    finishedAt,
    elapsedMs,
    baseUrl: run.origin,
    startCommit: run.startCommit,
    endCommit: run.endCommit,
    versionChanged,
    labId: run.labId,
    expectedStudents: studentCount,
    initialSent,
    initialSendSpreadMs,
    storageReceiptSpreadMs: spread(receivedTimes),
    acknowledged,
    accepted,
    finalJudgeResults: latencies.length,
    judgeVerdicts: verdicts,
    failed,
    failedByStatus,
    unfinished,
    unresolvedAdmissions,
    auditedStudents: audited,
    historiesReconciled: run.historiesReconciled,
    duplicateSubmissions: run.historiesReconciled ? confirmedDuplicates : null,
    confirmedDuplicateSubmissions: confirmedDuplicates,
    accountsWithDuplicates,
    labSubmissionsObserved: run.labRows?.size ?? null,
    latencyMs: { samples: latencies.length, p50: percentile(0.5), p95: percentile(0.95) },
    model: run.metrics?.model ?? null,
    queue,
    metricsObservedAt: run.metrics?.observedAt ?? null,
    metricsAfterSubmissions: run.metricsAfterPosts,
    queueAndOpenModelReservationsDrained: run.drained,
    attemptsByStatus,
    requestStatuses: run.requestStatuses,
    http5xx,
    stoppedAt: run.stage,
    error: run.error,
    students,
  };
}
