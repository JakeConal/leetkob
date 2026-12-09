import React from "react";
import type { ReactNode } from "react";

import { formatDateTime } from "../../lib/live/format";
import { projectStudentStatus } from "../../lib/live/view-rules";
import type { JudgeVerdict, SubmissionState } from "../../lib/live/view-rules";

const STEPS: readonly SubmissionState[] = ["queued", "judging", "judged"];
const STEP_LABELS: Record<SubmissionState, string> = {
  queued: "Queued",
  judging: "Judging",
  judged: "Judged",
};

const VERDICT_LABELS: Record<JudgeVerdict, string> = {
  AC: "Accepted",
  WA: "Wrong answer",
  TLE: "Time limit exceeded",
  CE: "Compilation error",
  RE: "Runtime error",
  MLE: "Memory limit exceeded",
};

void React;

export function StudentSubmissionStatus({
  payload,
  embedded = false,
  administrator = false,
  refresh,
}: {
  readonly payload: unknown;
  readonly embedded?: boolean;
  readonly administrator?: boolean;
  readonly refresh?: ReactNode;
}) {
  try {
    const status = projectStudentStatus(payload);
    const current = STEPS.indexOf(status.state);
    const verdict = status.judge?.verdict;
    return (
      <article
        className={embedded ? "embedded-submission-status" : "live-page"}
        aria-labelledby={embedded ? "lab-result-heading" : "submission-status-heading"}
      >
        <header className={embedded ? "embedded-status-head" : "live-page-head"}>
          <div className="live-heading-group">
            {administrator ? (
              <p className="live-role-badge">Read-only administrator view.</p>
            ) : null}
            {embedded ? null : <h1 id="submission-status-heading">Submission status</h1>}
            <p className="live-muted">
              Received <time dateTime={status.receivedAt}>{formatDateTime(status.receivedAt)}</time>
            </p>
          </div>
          {refresh}
        </header>
        <ol className="live-steps" aria-label="Judge progress" data-state={status.state}>
          {STEPS.map((step, index) => (
            <li
              key={step}
              aria-current={index === current ? "step" : undefined}
              data-step={
                index < current || status.state === "judged"
                  ? "done"
                  : index === current
                    ? "current"
                    : "todo"
              }
            >
              {STEP_LABELS[step]}
            </li>
          ))}
        </ol>
        <div
          className="judge-summary"
          data-verdict={verdict}
          data-state={status.state}
          aria-live={embedded ? undefined : "polite"}
        >
          {verdict ? (
            <>
              <span className="judge-label">Overall verdict</span>
              <p>
                <strong>{VERDICT_LABELS[verdict]}</strong>
                <span
                  className={`live-status ${verdict === "AC" ? "live-status--ok" : "live-status--bad"}`}
                >
                  {verdict}
                </span>
              </p>
            </>
          ) : (
            <p>
              {status.state === "queued"
                ? "Waiting for a judge."
                : "The judge is checking your submission."}
            </p>
          )}
        </div>
        {status.judge ? (
          <div className="live-panel live-table-wrap">
            <table className="live-table live-table--stack">
              <caption>Test timing</caption>
              <thead>
                <tr>
                  <th scope="col">Test</th>
                  <th scope="col">Judge result</th>
                  <th scope="col" className="live-num">
                    Time (ms)
                  </th>
                </tr>
              </thead>
              <tbody>
                {status.judge.tests.length === 0 ? (
                  <tr>
                    <td colSpan={3}>No test timings were reported.</td>
                  </tr>
                ) : null}
                {status.judge.tests.map((test) => (
                  <tr key={test.id}>
                    <td data-label="Test">
                      <code>{test.id}</code>
                    </td>
                    <td data-label="Judge result">
                      <span className="test-verdict">
                        <span
                          className={`live-status ${test.verdict === "AC" ? "live-status--ok" : "live-status--bad"}`}
                        >
                          {test.verdict}
                        </span>
                        <span>{VERDICT_LABELS[test.verdict]}</span>
                      </span>
                    </td>
                    <td className="live-num" data-label="Time (ms)">
                      {test.timeMs}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </article>
    );
  } catch {
    return (
      <>
        <p className="live-alert" role="alert">
          This result cannot be shown.
        </p>
        {refresh}
      </>
    );
  }
}
