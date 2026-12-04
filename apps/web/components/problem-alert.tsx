import type { ApiErrorSummary } from "../lib/api-client";

/**
 * Consistent RFC 9457 problem surface. The student-facing message stays
 * readable; the HTTP status, problem type and retry hint are available under
 * a disclosure for debugging and support.
 */
export function ProblemAlert({
  problem,
  className,
}: Readonly<{ problem: ApiErrorSummary; className?: string }>) {
  const hasTechnical =
    problem.status !== null || problem.type !== null || problem.retryAfterSeconds !== null;
  return (
    <div
      className={className === undefined ? "problem-alert" : `problem-alert ${className}`}
      role="alert"
    >
      <p className="problem-alert-title">{problem.title}</p>
      <p>{problem.detail}</p>
      {hasTechnical ? (
        <details className="problem-technical">
          <summary>Technical details</summary>
          <p className="problem-meta">
            {problem.status === null ? null : <span>HTTP {problem.status}</span>}
            {problem.type === null ? null : <span>{problem.type}</span>}
            {problem.retryAfterSeconds === null ? null : (
              <span>Retry after {problem.retryAfterSeconds} s</span>
            )}
          </p>
        </details>
      ) : null}
    </div>
  );
}
