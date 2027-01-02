import { ApiConnectionError, ApiProblem } from "./api";
import type { StudentStatus } from "./view-rules";

export function submissionStatusKey(submissionId: string, scope: number) {
  return ["live", "submission", scope, submissionId] as const;
}

export function submissionPollInterval(
  status: StudentStatus | undefined,
  error: unknown,
): number | false {
  if (status?.state === "judged" || status?.state === "infrastructure-failed") return false;
  if (error === null || error instanceof ApiConnectionError) return 2000;
  if (error instanceof ApiProblem) {
    if (error.status === 429) return (error.problem.retryAfter ?? 2) * 1000;
    if (error.status === 408 || (error.status >= 500 && error.status < 600)) return 2000;
  }
  return false;
}
